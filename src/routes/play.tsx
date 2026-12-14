import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, RotateCw, ShieldCheck } from "lucide-react";
import { proxyHref } from "@/lib/browser/slug";

const TARGET = "https://cork7.com/";

export const Route = createFileRoute("/play")({
  head: () => ({ meta: [{ title: "Play Cork7 in the hub" }] }),
  component: Play,
});

function Play() {
  const [ready, setReady] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        setReady(true);
      }
    };
    const timer = setTimeout(finish, 2500);
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/s/sw.js", { scope: "/s/" });
        if (reg.active) return finish();
        const w = reg.installing ?? reg.waiting;
        w?.addEventListener("statechange", () => {
          if (w.state === "activated") finish();
        });
      } catch {
        finish();
      }
    })();
    return () => clearTimeout(timer);
  }, []);

  const src = ready
    ? proxyHref({
        u: TARGET,
        b: 0,
        l: "en-US",
        r: `https://cork7.com/?v=${nonce}`,
        e: "edge",
      })
    : "";

  return (
    <div className="cork7-player flex h-screen flex-col">
      <div className="flex items-center gap-3 border-b border-white/10 px-3 py-2">
        <a
          href="/"
          className="grid size-8 place-items-center rounded-md border border-white/10 text-muted-foreground hover:text-foreground"
          aria-label="Back"
        >
          <ArrowLeft className="size-4" />
        </a>
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-md bg-white/5 text-[10px] font-semibold">
            C7
          </span>
          <span className="text-sm font-medium">Cork7</span>
          <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
            local tools active
          </span>
        </div>
        <button
          onClick={() => setNonce((n) => n + 1)}
          className="grid size-8 place-items-center rounded-md border border-white/10 text-muted-foreground hover:text-foreground"
          aria-label="Reload"
        >
          <RotateCw className="size-4" />
        </button>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground sm:flex">
            <ShieldCheck className="size-3.5" /> visual tools only · no score writes
          </span>
          <a
            href="https://cork7.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-muted-foreground hover:text-foreground"
          >
            Open direct <ExternalLink className="size-3" />
          </a>
        </div>
      </div>
      <main className="flex-1 bg-background">
        {src && (
          <iframe
            key={nonce}
            src={src}
            title="Cork7"
            className="h-full w-full border-0"
            allow="fullscreen; autoplay; gamepad; clipboard-write; encrypted-media"
            allowFullScreen
            sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-pointer-lock allow-modals"
          />
        )}
      </main>
    </div>
  );
}
