import { decodeSlug, isBlockedHost, WS_PATH } from "@/lib/browser/slug";

type WorkerSocket = WebSocket & { accept: () => void };
declare const WebSocketPair: new () => [WorkerSocket, WorkerSocket];
type WSResponseInit = ResponseInit & { webSocket?: WorkerSocket };

/** WebSocketPair relay for the proxied game's live channel. */
export function relayWebSocket(request: Request, pathname: string): Response | null {
  if (!pathname.startsWith(WS_PATH + "/")) return null;
  if ((request.headers.get("upgrade") ?? "").toLowerCase() !== "websocket")
    return new Response("WebSocket upgrade required", { status: 426 });

  const spec = decodeSlug(pathname.slice(WS_PATH.length + 1));
  if (!spec) return new Response("Invalid edge token", { status: 400 });
  let target: URL;
  try {
    target = new URL(spec.u);
  } catch {
    return new Response("Invalid address", { status: 400 });
  }
  if (target.protocol === "http:") target.protocol = "ws:";
  else if (target.protocol === "https:") target.protocol = "wss:";
  if (!/^wss?:$/.test(target.protocol) || isBlockedHost(target.hostname))
    return new Response("This address is not allowed", { status: 403 });

  const pair = new WebSocketPair();
  const client = pair[0];
  const server = pair[1];
  server.accept();
  let upstream: WebSocket;
  try {
    upstream = new WebSocket(target.href);
  } catch {
    server.close(1011, "Upstream handshake failed");
    return new Response(null, { status: 101, webSocket: client } as WSResponseInit);
  }

  const queue: string[] = [];
  upstream.addEventListener("open", () => {
    while (queue.length) upstream.send(queue.shift()!);
  });
  server.addEventListener("message", (event: MessageEvent) => {
    const data = String(event.data);
    if (upstream.readyState === 1) upstream.send(data);
    else if (queue.length < 256) queue.push(data);
  });
  upstream.addEventListener("message", (event: MessageEvent) => {
    try { server.send(event.data); } catch { /* browser left */ }
  });
  const close = () => { try { upstream.close(); } catch { /* already closed */ } };
  server.addEventListener("close", close);
  upstream.addEventListener("close", close);
  return new Response(null, { status: 101, webSocket: client } as WSResponseInit);
}
