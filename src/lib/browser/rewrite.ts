/**
 * Server-side HTML rewriting for the fast edge path.
 *
 * No AST is built: tags are rewritten with bounded string replacement while
 * the document streams through a TransformStream. Everything that is not HTML
 * (images, video, wasm, Unity data, fonts) is never touched and is relayed as
 * a byte stream by the proxy handler.
 */

const SKIP_SCHEMES = /^(javascript|data|blob|mailto|tel|about|chrome|file):/i;
const CSP_META = /<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi;
const TAG = /<[a-z][^>]*>/gi;
// With the page helper active, resources keep their real addresses (so relative imports and
// stylesheet urls resolve natively) and only nested frames are pointed at the engine.
const FRAME_TAG = /<i?frame\b[^>]*>/gi;
const ATTR = /\b(src|href|action|formaction|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

export type Rewriter = (url: string) => string;

function rewriteOne(value: string, base: string, toProxy: Rewriter): string {
  const v = value.trim();
  if (!v || v.startsWith("#") || SKIP_SCHEMES.test(v)) return value;
  if (/^\/?s\//.test(v) || /^\/?api\/public\/s\//.test(v)) return value;
  try {
    const u = new URL(v, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return value;
    return toProxy(u.href);
  } catch {
    return value;
  }
}

function rewriteSourceSet(value: string, base: string, toProxy: Rewriter): string {
  return value
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const space = trimmed.search(/\s/);
      const raw = space < 0 ? trimmed : trimmed.slice(0, space);
      const descriptor = space < 0 ? "" : trimmed.slice(space);
      return rewriteOne(raw, base, toProxy) + descriptor;
    })
    .join(",");
}

/** Rewrite proxyable attributes inside complete tags. */
export function rewriteTags(
  html: string,
  base: string,
  toProxy: Rewriter,
  framesOnly = false,
): string {
  return html.replace(CSP_META, "").replace(framesOnly ? FRAME_TAG : TAG, (tag) =>
    tag.replace(
      ATTR,
      (
        match,
        name: string,
        dq: string | undefined,
        sq: string | undefined,
        bare: string | undefined,
      ) => {
        const value = dq ?? sq ?? bare ?? "";
        const next =
          name.toLowerCase() === "srcset"
            ? rewriteSourceSet(value, base, toProxy)
            : rewriteOne(value, base, toProxy);
        if (next === value) return match;
        const quote = dq !== undefined ? '"' : sq !== undefined ? "'" : '"';
        return `${name}=${quote}${next}${quote}`;
      },
    ),
  );
}

/** Inject the head shim and base tag immediately after <head>. */
export function injectHead(html: string, shim: string): string {
  const m = /<head[^>]*>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + shim + html.slice(m.index + m[0].length);
  return shim + html;
}

/**
 * Streaming HTML transform. Complete tags are rewritten as they arrive; a
 * bounded tail is carried over so attributes split across chunks still work.
 */
export function createHtmlTransform(
  base: string,
  toProxy: Rewriter,
  shim: string,
  framesOnly = false,
): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let tail = "";
  let injected = false;

  const emit = (text: string) => {
    let out = rewriteTags(text, base, toProxy, framesOnly);
    if (!injected) {
      const m = /<head[^>]*>/i.exec(out);
      if (m) {
        out = out.slice(0, m.index + m[0].length) + shim + out.slice(m.index + m[0].length);
        injected = true;
      }
    }
    return out;
  };

  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const text = tail + decoder.decode(chunk, { stream: true });
      const cut = text.lastIndexOf(">");
      let process: string;
      if (cut >= 0) {
        process = text.slice(0, cut + 1);
        tail = text.slice(cut + 1);
      } else if (text.length > 65536) {
        process = text.slice(0, text.length - 8192);
        tail = text.slice(text.length - 8192);
      } else {
        process = "";
        tail = text;
      }
      if (process) controller.enqueue(encoder.encode(emit(process)));
    },
    flush(controller) {
      const last = tail + decoder.decode();
      if (!last) return;
      let out = rewriteTags(last, base, toProxy, framesOnly);
      if (!injected) {
        const m = /<head[^>]*>/i.exec(out);
        out = m ? injectHead(out, shim) : shim + out;
      }
      controller.enqueue(encoder.encode(out));
    },
  });
}
