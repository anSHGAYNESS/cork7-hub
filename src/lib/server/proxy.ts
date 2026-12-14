/**
 * Shared edge proxy handler used by /s/<token> and the legacy /api/public/proxy
 * endpoint. Server-only: it is imported exclusively from route server handlers.
 */

import { fetchWithFallback } from "@/lib/browser/fallback";
import { hackInject } from "./hacks";
import { pageInject, SERVICE_WORKER, AD_HOSTS } from "@/lib/browser/inject";
import { createHtmlTransform } from "@/lib/browser/rewrite";
import { isBlockedHost, isUnsafeTarget, proxyHref, type ProxySpec } from "@/lib/browser/slug";
import {
  classifyError,
  classifyResponse,
  diagnosticHeaders,
  diagnosticPage,
  structuredLog,
  type Diagnostic,
} from "./diagnostics";

const DROP =
  /^(host|cookie|origin|referer|connection|content-length|accept-encoding|sec-|cf-|cdn-|x-forwarded|x-real-ip|forwarded|via|x-cv-|x-lovable)/i;
const NO_BODY = [204, 205, 304];
const PASS = [
  "cache-control",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "content-disposition",
];

type Jar = [domain: string, name: string, value: string][];
const matches = (hostName: string, domain: string) =>
  hostName === domain || hostName.endsWith("." + domain);

function readJar(header: string | null): Jar {
  const jar: Jar = [];
  for (const part of (header ?? "").split(/;\s*/)) {
    if (!part.startsWith("cv~")) continue;
    const eq = part.indexOf("=");
    const [, domain, name] = part.slice(0, eq).split("~");
    if (eq > 0 && domain && name) jar.push([domain, name, part.slice(eq + 1)]);
  }
  return jar;
}

/** Stores a site's cookies in the visitor's browser under a per-site name. */
function relayCookies(list: string[], hostName: string, jar: Jar, out: Headers, secure: boolean) {
  for (const sc of list) {
    const parts = sc.split(";");
    const first = parts.shift() ?? "";
    const eq = first.indexOf("=");
    if (eq < 1) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (value.length > 3500 || /[~\s;,]/.test(name)) continue;
    let domain = hostName;
    let extra = "";
    let httpOnly = false;
    for (const p of parts) {
      const i = p.indexOf("=");
      const k = (i < 0 ? p : p.slice(0, i)).trim().toLowerCase();
      const v = i < 0 ? "" : p.slice(i + 1).trim();
      if (k === "domain" && v) domain = v.replace(/^\./, "").toLowerCase();
      else if ((k === "max-age" || k === "expires") && v) extra += `; ${k}=${v}`;
      else if (k === "httponly") httpOnly = true;
    }
    if (!matches(hostName, domain)) continue;
    const at = jar.findIndex((c) => c[0] === domain && c[1] === name);
    if (at >= 0) jar.splice(at, 1);
    jar.push([domain, name, value]);
    out.append(
      "set-cookie",
      `cv~${domain}~${name}=${value}; Path=/${extra}${httpOnly ? "; HttpOnly" : ""}; ${secure ? "SameSite=None; Secure" : "SameSite=Lax"}`,
    );
  }
}

export function serviceWorkerResponse(): Response {
  return new Response(SERVICE_WORKER, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" },
  });
}

export function errorPage(u: string): string {
  return `<body style="font-family:system-ui;background:#101216;color:#d7dbe3;display:grid;place-items:center;height:100vh;margin:0"><div><h2>Could not reach the site</h2><p>${u.replace(/</g, "&lt;")}</p></div></body>`;
}

function applyDiagnostic(out: Headers, d: Diagnostic) {
  diagnosticHeaders(d).forEach((value, key) => out.set(key, value));
}

function errorResponse(target: string, d: Diagnostic): Response {
  const out = diagnosticHeaders(d);
  out.set("content-type", "text/html; charset=utf-8");
  const status = d.kind === "timeout" ? 504 : 502;
  return new Response(diagnosticPage(d, target), { status, headers: out });
}

/** Relay one request described by an opaque token. */
export async function handleProxy(request: Request, spec: ProxySpec): Promise<Response> {
  let target: URL;
  try {
    target = new URL(spec.u);
  } catch {
    return new Response("Invalid address", { status: 400 });
  }
  if (isUnsafeTarget(target)) return new Response("This address is not allowed", { status: 403 });
  if (isBlockedHost(target.hostname))
    return new Response("This address is not allowed", { status: 403 });

  const sub = spec.s === 1;
  const block = spec.b !== 0;
  if (sub && block && AD_HOSTS.some((h) => (target.hostname + "/").includes(h)))
    return new Response("", { status: 200 });

  const base = new Headers();
  if (sub)
    request.headers.forEach((v, k) => {
      if (!DROP.test(k)) base.set(k, v);
    });
  base.set(
    "user-agent",
    request.headers.get("user-agent") ??
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  );
  base.set(
    "accept-language",
    spec.l || request.headers.get("accept-language") || "nb-NO,nb;q=0.9,en;q=0.8",
  );
  if (!base.has("accept"))
    base.set("accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");

  let ref = spec.r ?? "";
  try {
    ref = new URL(ref).href;
  } catch {
    ref = sub ? target.origin + "/" : "";
  }
  if (ref) base.set("referer", ref);

  let method = request.method;
  let body: ArrayBuffer | undefined =
    method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  if (body && ref) base.set("origin", new URL(ref).origin);

  const jar = readJar(request.headers.get("cookie"));
  const out = new Headers();
  const secure = (
    request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol
  ).startsWith("https");

  let cur = target;
  let res: Response | null = null;
  let caught: unknown;
  try {
    for (let hop = 0; hop < 8; hop++) {
      if (isUnsafeTarget(cur) || isBlockedHost(cur.hostname))
        return new Response("This address is not allowed", { status: 403 });
      const h = new Headers(base);
      const cookie = jar
        .filter((c) => matches(cur.hostname, c[0]))
        .map((c) => `${c[1]}=${c[2]}`)
        .join("; ");
      if (cookie) h.set("cookie", cookie);
      const init: RequestInit = {
        method,
        headers: h,
        redirect: "manual",
        ...(body ? { body } : {}),
      };
      const next = sub
        ? await fetch(cur.href, init)
        : await fetchWithFallback(cur.href, init, spec);
      if (!next) {
        res = null;
        break;
      }
      res = next;
      relayCookies(res.headers.getSetCookie?.() ?? [], cur.hostname, jar, out, secure);
      const loc = res.headers.get("location");
      if (![301, 302, 303, 307, 308].includes(res.status) || !loc) break;
      cur = new URL(loc, cur);
      if (res.status < 307 && method !== "GET" && method !== "HEAD") {
        method = "GET";
        body = undefined;
        base.delete("content-type");
      }
      res = null;
    }
  } catch (error) {
    caught = error;
    res = null;
  }
  if (!res) {
    const d = caught
      ? classifyError(caught, target.hostname)
      : {
          kind: "connection_failure" as const,
          host: target.hostname,
          message: "The connection to the destination failed.",
          at: Date.now(),
        };
    if (sub) {
      const headers = diagnosticHeaders(d);
      return new Response("", { status: d.kind === "timeout" ? 504 : 502, headers });
    }
    return errorResponse(target.href, d);
  }

  const type = res.headers.get("content-type") ?? "application/octet-stream";
  const isHtml = !sub && type.includes("text/html");
  out.set("content-type", type);
  for (const k of PASS) {
    const v = res.headers.get(k);
    if (v) out.set(k, v);
  }
  if (!sub) out.set("cache-control", "no-store");
  else if (!out.has("cache-control")) out.set("cache-control", "private, max-age=300");

  // A reverse proxy must remove origin headers that forbid framing or dictate
  // a browser policy for the target origin — they would break the app shell.
  for (const h of [
    "content-security-policy",
    "content-security-policy-report-only",
    "x-frame-options",
    "cross-origin-embedder-policy",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
    "frame-ancestors",
  ]) {
    out.delete(h);
  }

  if (!sub && type.includes("text/event-stream")) {
    out.set("cache-control", "no-cache, no-transform");
    out.set("x-accel-buffering", "no");
  }

  const diagnostic = await classifyResponse(res, cur.hostname);
  applyDiagnostic(out, diagnostic);
  if (!sub && diagnostic.kind !== "ok") {
    structuredLog({
      worker: "main",
      kind: diagnostic.kind,
      host: cur.hostname,
      status: diagnostic.status,
      ray: diagnostic.ray,
    });
  }

  out.set("x-cv-target", cur.href);
  out.set("x-cv-adblock", block ? "1" : "0");
  out.set("x-cv-lang", spec.l ?? "");

  const empty = NO_BODY.includes(res.status) || request.method === "HEAD";
  if (!isHtml || empty) {
    const len = res.headers.get("content-length");
    if (len && !res.headers.get("content-encoding")) out.set("content-length", len);
    return new Response(empty ? null : res.body, { status: res.status, headers: out });
  }

  // HTML: stream through the rewriter, never buffer the whole document.
  out.delete("content-length");
  out.delete("content-encoding");
  const toProxy = (u: string) =>
    proxyHref({ u, s: 1, b: spec.b ?? 1, l: spec.l ?? "", r: cur.href, e: spec.e ?? "edge" });
  const shim = pageInject(cur.href, spec.u, block, spec.l ?? "") + hackInject();
  // The page helper marks documents it fetched itself; those keep real resource addresses.
  const helper = request.headers.get("x-cv-sw") === "1";
  const streamBody =
    res.body?.pipeThrough(createHtmlTransform(cur.href, toProxy, shim, helper)) ?? null;
  return new Response(streamBody, { status: res.status, headers: out });
}
