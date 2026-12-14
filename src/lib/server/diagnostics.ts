/**
 * Structured failure classification for the edge proxy.
 * No credentials, cookies or message contents are ever included.
 */

export type DiagnosticKind =
  | "ok"
  | "dns_failure"
  | "connection_failure"
  | "tls_failure"
  | "timeout"
  | "http_403"
  | "http_429"
  | "http_5xx"
  | "cloudflare_block"
  | "upstream_rejection"
  | "render_failure"
  | "websocket_failure"
  | "internal_error";

export type Diagnostic = {
  kind: DiagnosticKind;
  status?: number | undefined;
  ray?: string | undefined;
  host?: string | undefined;
  message: string;
  at: number;
};

export function rayId(res: Response): string | undefined {
  return res.headers.get("cf-ray") ?? undefined;
}

export async function isCloudflareBlock(res: Response): Promise<boolean> {
  if (!res.headers.get("cf-ray")) return false;
  if (!res.headers.get("content-type")?.includes("text/html")) return false;
  try {
    const body = await res.clone().text();
    return /<title>Unable to load site<\/title>|Unable to load site|Attention Required!|Just a moment\.\.\./i.test(
      body.slice(0, 20000),
    );
  } catch {
    return false;
  }
}

export function classifyError(error: unknown, host?: string): Diagnostic {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const lower = raw.toLowerCase();
  let kind: DiagnosticKind = "connection_failure";
  if (/timeout|timed out|abort/.test(lower)) kind = "timeout";
  else if (/enotfound|getaddrinfo|eai_again|dns/.test(lower)) kind = "dns_failure";
  else if (/tls|ssl|certificate|handshake/.test(lower)) kind = "tls_failure";
  else if (/websocket|upgrade/.test(lower)) kind = "websocket_failure";
  const message =
    kind === "dns_failure"
      ? "The destination hostname could not be resolved."
      : kind === "tls_failure"
        ? "The TLS connection to the destination failed."
        : kind === "timeout"
          ? "The destination did not respond in time."
          : "The connection to the destination failed.";
  return { kind, host, message, at: Date.now() };
}

export async function classifyResponse(res: Response, host?: string): Promise<Diagnostic> {
  const ray = rayId(res);
  const blocked = await isCloudflareBlock(res);
  let kind: DiagnosticKind;
  if (blocked) kind = "cloudflare_block";
  else if (res.status === 403) kind = "http_403";
  else if (res.status === 429) kind = "http_429";
  else if (res.status >= 500) kind = "http_5xx";
  else if (res.status >= 400) kind = "upstream_rejection";
  else kind = "ok";
  const messages: Record<DiagnosticKind, string> = {
    ok: "Response received.",
    dns_failure: "The destination hostname could not be resolved.",
    connection_failure: "The connection to the destination failed.",
    tls_failure: "The TLS connection to the destination failed.",
    timeout: "The destination did not respond in time.",
    http_403: "The destination rejected the request with HTTP 403.",
    http_429: "The destination rate-limited the request with HTTP 429.",
    http_5xx: "The destination returned a server error.",
    cloudflare_block:
      "The destination's Cloud firewall rejected this connection before the page was delivered. A supported direct connection may be required.",
    upstream_rejection: "The destination rejected the request.",
    render_failure: "The headless rendering service failed.",
    websocket_failure: "The WebSocket connection failed.",
    internal_error: "An internal proxy error occurred.",
  };
  return { kind, status: res.status, ray, host, message: messages[kind], at: Date.now() };
}

export function diagnosticHeaders(d: Diagnostic): Headers {
  const h = new Headers();
  h.set("x-cv-diagnostic", d.kind);
  h.set("x-cv-diagnostic-message", encodeURIComponent(d.message));
  h.set("x-cv-diagnostic-at", String(d.at));
  if (d.status) h.set("x-cv-diagnostic-status", String(d.status));
  if (d.ray) h.set("x-cv-ray", d.ray);
  return h;
}

export function diagnosticPage(d: Diagnostic, target: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const detail = [d.kind, d.status ? `HTTP ${d.status}` : "", d.ray ? `Ray ${d.ray}` : ""]
    .filter(Boolean)
    .join(" · ");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Clearview — ${esc(d.kind)}</title>
<style>body{font-family:Inter,system-ui,sans-serif;background:#0b0d10;color:#e7e9ee;display:grid;place-items:center;min-height:100vh;margin:0}
.box{max-width:32rem;padding:2rem;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(255,255,255,.03)}
h1{font-size:1rem;font-weight:600;margin:0 0 .75rem}p{font-size:.875rem;line-height:1.6;color:#9aa0ab;margin:0 0 1rem}
code{font-family:ui-monospace,SFMono-Regular,monospace;font-size:.75rem;color:#8ea2ff;word-break:break-all}</style></head>
<body><div class="box"><h1>Clearview could not load this site</h1><p>${esc(d.message)}</p>
<code>${esc(detail)}</code><p style="margin-top:1rem">${esc(target)}</p></div></body></html>`;
}

export function structuredLog(fields: Record<string, string | number | boolean | undefined>) {
  console.log(JSON.stringify({ ts: Date.now(), ...fields }));
}
