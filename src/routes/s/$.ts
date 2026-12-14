import { createFileRoute } from "@tanstack/react-router";
import { decodeSlug, S_PATH, WS_PATH } from "@/lib/browser/slug";
import { handleProxy, serviceWorkerResponse } from "@/lib/server/proxy";

async function handle({ request }: { request: Request }) {
  const path = new URL(request.url).pathname;
  if (path === S_PATH + "/sw.js") return serviceWorkerResponse();
  if (path.startsWith(WS_PATH + "/"))
    return new Response("WebSocket upgrade required", { status: 426 });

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
