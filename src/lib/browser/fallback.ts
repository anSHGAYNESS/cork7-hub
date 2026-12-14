/**
 * Dual-engine fallback for sites that answer a plain edge fetch with a bot
 * challenge. Both alternatives are generic proxies/rendering services the
 * operator configures themselves — no captcha solving or credential bypass.
 */

import { encodeSlug, type Engine, type ProxySpec } from "./slug";
import { isCloudflareBlock, structuredLog } from "../server/diagnostics";

function runtimeEnv(): Record<string, string | undefined> {
  const fromProcess =
    typeof process !== "undefined" ? (process.env as Record<string, string | undefined>) : {};
  const fromVite = (import.meta.env ?? {}) as Record<string, string | undefined>;
  return { ...fromProcess, ...fromVite };
}

function challenged(res: Response): boolean {
  // Any error response is a failed fetch for fallback purposes: challenges,
  // rate limits, and edge/TLS errors from a backup service all count.
  return res.status >= 400;
}

async function looksLikeChallenge(res: Response): Promise<boolean> {
  if (challenged(res)) return true;
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("text/html")) return false;
  try {
    const body = await res.clone().text();
    return /cf-browser-verification|cf_chl_|Attention Required!|Just a moment\.\.\.|enable JavaScript and cookies to continue/i.test(
      body.slice(0, 20000),
    );
  } catch {
    return false;
  }
}

async function viaWorker(
  target: string,
  init: RequestInit,
  spec: ProxySpec,
): Promise<Response | null> {
  const env = runtimeEnv();
  const base = env["EDGE_WORKER_URL"] ?? env["VITE_EDGE_WORKER_URL"];
  if (!base) return null;
  const url = base.replace(/\/$/, "") + "/s/" + encodeSlug({ ...spec, u: target, e: "edge" });
  return fetch(url, init);
}

async function viaRender(target: string): Promise<Response | null> {
  const env = runtimeEnv();
  const base = env["RENDER_SERVICE_URL"] ?? env["VITE_RENDER_SERVICE_URL"];
  if (!base) return null;
  const res = await fetch(base, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: target }),
  });
  if (!res.ok) return null;
  return new Response(res.body, {
    status: res.status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/**
 * Optional residential/mobile proxy. When configured, outbound traffic never
 * leaves from the hosting machine's own IP — it exits from the proxy network.
 * Node-only: Workers have no process environment and cannot load undici.
 */
async function viaResidential(target: string, init: RequestInit): Promise<Response | null> {
  const env = runtimeEnv();
  const proxy = env["RESIDENTIAL_PROXY_URL"] ?? env["VITE_RESIDENTIAL_PROXY_URL"];
  if (!proxy || typeof process === "undefined") return null;
  try {
    const { ProxyAgent, fetch: proxyFetch } = await import("undici");
    const dispatcher = new ProxyAgent(proxy);
    const options = { ...init, dispatcher } as unknown as Parameters<typeof proxyFetch>[1];
    return (await proxyFetch(target, options)) as unknown as Response;
  } catch {
    return null;
  }
}

export function fallbackEngine(spec: ProxySpec): Engine {
  return spec.e ?? "edge";
}

/** Fetch the target, escalating to the configured backup engine if blocked. */
export async function fetchWithFallback(
  target: string,
  init: RequestInit,
  spec: ProxySpec,
): Promise<Response | null> {
  let best: Response | null = null;
  const residential = await viaResidential(target, init);
  if (residential) {
    // A residential proxy was explicitly configured: never use the host's IP.
    if (!(await looksLikeChallenge(residential))) return residential;
    best = residential;
  } else {
    try {
      const direct = await fetch(target, init);
      if (!(await looksLikeChallenge(direct))) return direct;
      best = direct;
    } catch {
      // Try the configured backups below.
    }
  }

  // A Cloudflare-generated block page is an explicit upstream access decision.
  // Do not retry it through another datacenter engine, and never launch a
  // browser in an attempt to get around it.
  if (best && (await isCloudflareBlock(best))) {
    structuredLog({
      worker: "main",
      kind: "upstream_rejection",
      host: new URL(target).hostname,
      status: best.status,
      fallback: "skipped",
    });
    return best;
  }

  const engine = fallbackEngine(spec);
  if (engine === "worker" || engine === "edge") {
    const backup = await viaWorker(target, init, spec).catch(() => null);
    if (backup) {
      if (!(await looksLikeChallenge(backup))) return backup;
      best ??= backup;
    }
  }
  if (engine === "render" || engine === "edge") {
    const rendered = await viaRender(target).catch(() => null);
    if (rendered) {
      if (!(await looksLikeChallenge(rendered))) return rendered;
      best ??= rendered;
    }
  }
  return best;
}
