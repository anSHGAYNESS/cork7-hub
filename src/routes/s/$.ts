import { createFileRoute } from "@tanstack/react-router";
import { decodeSlug, S_PATH } from "@/lib/browser/slug";
import { handleProxy, serviceWorkerResponse } from "@/lib/server/proxy";
import { relayWebSocket } from "@/lib/server/ws";

async function handle({ request }: { request: Request }) {
  const path = new URL(request.url).pathname;
  if (path === S_PATH + "/sw.js") return serviceWorkerResponse();
  const upgraded = relayWebSocket(request, path);
  if (upgraded) return upgraded;

  const token = path.startsWith(S_PATH + "/") ? path.slice(S_PATH.length + 1) : "";
  const spec = decodeSlug(token);
  if (!spec) return new Response("Invalid edge token", { status: 400 });
  return handleProxy(request, spec);
}

export const Route = createFileRoute("/s/$")({
  server: {
    handlers: {
      GET: handle,
      POST: handle,
      PUT: handle,
      PATCH: handle,
      DELETE: handle,
      HEAD: handle,
      OPTIONS: handle,
    },
  },
});
