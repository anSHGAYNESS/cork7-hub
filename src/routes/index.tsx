import { createFileRoute } from "@tanstack/react-router";
import {
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Gamepad2,
  Palette,
  ShieldCheck,
  Terminal,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Cork7 Tools — local skins and controls" }] }),
  component: Home,
});

const tools = [
  {
    title: "Every Skin",
    tag: "Userscript · v1.5",
    icon: Palette,
    accent: "#7fd7c4",
    description:
      "Every item in the Locker reads OWNED and equips across Yard, park, solo runs and online rooms. Local visual preview only — nothing is bought or written to your account.",
    href: "/tools/userscripts/cork7-every-skin.user.js",
    file: "cork7-every-skin.user.js",
  },
  {
    title: "Visual Try-On",
    tag: "Userscript",
    icon: ShieldCheck,
    accent: "#9ab8ff",
    description:
      "Try any accessory on your rider in a solo run. In-memory only, resets on reload, no account or server writes.",
    href: "/tools/userscripts/cork7-tryon.user.js",
    file: "cork7-tryon.user.js",
  },
  {
    title: "Macro Runner",
    tag: "Userscript + local listener",
    icon: Gamepad2,
    accent: "#ffb27a",
    description:
      "Game-time-synced macro panel for the local PowerShell runner. Works on every cork7.com screen.",
    href: "/tools/userscripts/cork7-macro.user.js",
    file: "cork7-macro.user.js",
  },
  {
    title: "Chrome Extension",
    tag: "Unpacked · v1.5",
    icon: Check,
    accent: "#d4a6ff",
    description:
      "Every Skin + macro in one unpacked extension. Rewind and replay modules removed. Load via chrome://extensions → Developer mode.",
    href: "/tools/extension.zip",
    file: "extension.zip",
  },
  {
    title: "Local Scripts",
    tag: "Python toolkit",
    icon: Terminal,
    accent: "#a8d0ff",
    description:
      "Vision bot, macro builders and analysis scripts from the Cork7 workspace. Replay and frame-decoding tools excluded.",
    href: "/tools/scripts.zip",
    file: "scripts.zip",
  },
  {
    title: "Skin Catalog",
    tag: "CSV + Markdown",
    icon: BookOpen,
    accent: "#ffd479",
    description:
      "The complete extracted Cork7 item catalog — every slot, every skin, ready to search.",
    href: "/tools/skins/every-skin.csv",
    file: "every-skin.csv",
  },
];

function Home() {
  return (
    <div className="cv-shell min-h-screen text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-sm font-semibold">
            C7
          </span>
          <span className="text-sm font-medium tracking-tight">Cork7 Tools</span>
        </div>
        <a
          href="https://cork7.com"
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          Open Cork7 <ExternalLink className="size-3" />
        </a>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16">
        <section className="py-12 text-center">
          <div className="mx-auto mb-5 grid size-12 place-items-center rounded-xl border border-white/10 bg-gradient-to-br from-white/10 to-white/[0.02] text-lg font-semibold">
            C7
          </div>
          <h1 className="text-4xl font-semibold tracking-[-0.04em]">Everything Cork7, locally.</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-muted-foreground">
            Visual skins, try-on and controls for every screen and gamemode. No purchases, no
            inventory writes, no verified score changes, no replay tools.
          </p>
          <div className="mt-6 flex justify-center">
            <a
              href="/play"
              className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:brightness-110"
            >
              Play Cork7 in the hub
            </a>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {["Local only", "All screens", "No score writes", "No replay/rewind"].map((t) => (
              <span
                key={t}
                className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
              >
                {t}
              </span>
            ))}
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <a
                key={tool.title}
                href={tool.href}
                className="group cv-card3d cv-brand-card flex flex-col rounded-xl border border-white/[0.08] p-4"
                style={{ "--cv-accent": tool.accent } as React.CSSProperties}
              >
                <div className="flex items-start justify-between">
                  <span
                    className="grid size-9 place-items-center rounded-lg border border-white/10 bg-white/[0.04]"
                    style={{ color: tool.accent }}
                  >
                    <Icon className="size-4" />
                  </span>
                  <Download className="size-4 text-muted-foreground transition-transform group-hover:translate-y-0.5" />
                </div>
                <h2 className="mt-4 text-sm font-semibold">{tool.title}</h2>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {tool.tag}
                </p>
                <p className="mt-3 flex-1 text-xs leading-relaxed text-muted-foreground">
                  {tool.description}
                </p>
                <p className="mt-4 truncate font-mono text-[10px] text-foreground/60">
                  {tool.file}
                </p>
              </a>
            );
          })}
        </section>

        <section className="mt-14">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            In the game
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              "cork7_ingame.png",
              "cork7_screen.png",
              "cork7_fast.png",
              "ghost_birk_verified.png",
              "cork7_v10_latest.png",
            ].map((f) => (
              <img
                key={f}
                src={`/screens/${f}`}
                alt={f}
                className="aspect-video w-full rounded-xl border border-white/10 object-cover"
              />
            ))}
          </div>
        </section>

        <section className="mt-14 rounded-xl border border-white/10 bg-white/[0.02] p-6">
          <h2 className="text-sm font-semibold">Install in 30 seconds</h2>
          <ol className="mt-4 grid gap-3 text-xs text-muted-foreground sm:grid-cols-3">
            <li>
              <span className="font-semibold text-foreground">1. Pick a tool</span>
              <br />
              Download a userscript or the unpacked extension above.
            </li>
            <li>
              <span className="font-semibold text-foreground">2. Enable on Cork7</span>
              <br />
              Tampermonkey: new script → paste → enable on cork7.com. Extension: load unpacked.
            </li>
            <li>
              <span className="font-semibold text-foreground">3. Ride</span>
              <br />
              Open any Cork7 screen. The local outfit and controls follow you across gamemodes.
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}
