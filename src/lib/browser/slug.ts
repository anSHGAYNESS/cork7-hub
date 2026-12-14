/**
 * Opaque path tokens for the edge engine.
 *
 * The target URL and its flags are XOR-obfuscated and base64url encoded into a
 * path segment: /s/<token>. This is obfuscation, not encryption — the key is
 * necessarily present in the client. Its job is to stop DPI/firewall filters
 * from reading a target URL out of a query string, not to protect secrets.
 */

export type Engine = "edge" | "worker" | "render";

export type ProxySpec = {
  /** Target URL (absolute http/https, or ws/wss for WebSocket relays). */
  u: string;
  /** 1 when this is a subresource request. */
  s?: 0 | 1;
  /** 1 when ad/tracker blocking is enabled. */
  b?: 0 | 1;
  /** Accept-Language value from the browser. */
  l?: string;
  /** Referrer URL of the current page. */
  r?: string;
  /** Fallback engine used when the edge fetch is challenged. */
  e?: Engine;
};

export const S_PATH = "/s";
export const WS_PATH = "/s/ws";
export const LEGACY_PROXY_PATH = "/api/public/proxy";

const KEY = [0x43, 0x6c, 0x65, 0x61, 0x72, 0x76, 0x69, 0x65, 0x77]; // "Clearview"

/** Local/host addresses must never be reachable through the proxy. */
export function isBlockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|::1|::ffff:|fc|fd|fe80:)/i.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./i.test(h) ||
    /\.local$|\.internal$|^metadata/i.test(h)
  )
    return true;
  // Decimal/hex IPv4 encodings (e.g. 2130706433 or 0x7f000001).
  if (/^(0x[0-9a-f]+|\d{1,10})$/i.test(h)) return true;
  const parts = h.split(".");
  if (parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p))) {
    const a = Number(parts[0] ?? 0);
    const b = Number(parts[1] ?? 0);
    if (a === 127 || a === 10 || a === 0 || (a === 192 && b === 168) || (a === 169 && b === 254))
      return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

/** Reject URLs that carry credentials or non-web protocols. */
export function isUnsafeTarget(url: URL, allowWs = false): boolean {
  if (url.username || url.password) return true;
  if (allowWs) {
    if (url.protocol === "http:") url.protocol = "ws:";
    else if (url.protocol === "https:") url.protocol = "wss:";
    return !/^wss?:$/.test(url.protocol);
  }
  return !/^https?:$/.test(url.protocol);
}

function xor(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i]! ^ KEY[i % KEY.length]!;
  return out;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unbase64url(token: string): Uint8Array {
  let s = token.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const binary = atob(s);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** Encode a request into a URL-safe, opaque path token. */
export function encodeSlug(spec: ProxySpec): string {
  const payload = [
    spec.u,
    spec.s ? 1 : 0,
    spec.b === 0 ? 0 : 1,
    spec.l ?? "",
    spec.r ?? "",
    spec.e ?? "edge",
  ];
  return base64url(xor(new TextEncoder().encode(JSON.stringify(payload))));
}

/** Decode a path token. Returns null for malformed or unsupported tokens. */
export function decodeSlug(token: string): ProxySpec | null {
  try {
    const text = new TextDecoder().decode(xor(unbase64url(token)));
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data) || typeof data[0] !== "string") return null;
    const engine = data[5] === "worker" || data[5] === "render" ? data[5] : "edge";
    return {
      u: data[0],
      s: data[1] === 1 ? 1 : 0,
      b: data[2] === 0 ? 0 : 1,
      l: typeof data[3] === "string" ? data[3] : "",
      r: typeof data[4] === "string" ? data[4] : "",
      e: engine,
    };
  } catch {
    return null;
  }
}

export function proxyHref(spec: ProxySpec): string {
  return `${S_PATH}/${encodeSlug(spec)}`;
}

export function wsHref(spec: ProxySpec): string {
  return `${WS_PATH}/${encodeSlug(spec)}`;
}

/**
 * The same encoder, as plain JS for injection into proxied documents and the
 * service worker (those scripts are strings, not bundled modules).
 * Keep the payload order and key in sync with encodeSlug() above.
 */
export const SLUG_RUNTIME = `var KEY=[67,108,101,97,114,118,105,101,119];
function cvEnc(o){var a=new TextEncoder().encode(JSON.stringify([o.u,o.s?1:0,o.b===0?0:1,o.l||"",o.r||"",o.e||"edge"])),k=KEY,p=new Uint8Array(a.length);for(var i=0;i<a.length;i++)p[i]=a[i]^k[i%k.length];var s="";for(var j=0;j<p.length;j++)s+=String.fromCharCode(p[j]);return btoa(s).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"")}
function cvDec(t){try{var s=t.replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";var b=atob(s),p=new Uint8Array(b.length);for(var i=0;i<b.length;i++)p[i]=b.charCodeAt(i)^KEY[i%KEY.length];var d=JSON.parse(new TextDecoder().decode(p));if(!Array.isArray(d)||typeof d[0]!=="string")return null;return{u:d[0],s:d[1],b:d[2],l:d[3]||"",r:d[4]||""}}catch(e){return null}}
`;
