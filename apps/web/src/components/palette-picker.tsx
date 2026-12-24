"use client";

import { Check, Palette } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

/** Dashboard themes. Swatches are the light-mode colours: route, sidebar ink, pin, ground. */
export const PALETTES = [
  {
    id: "indigo",
    name: "Indigo contours",
    note: "Waypoint's own",
    primary: "#4a44d6",
    ink: "#15183f",
    pin: "#f5a524",
    canvas: "#f4f5fb",
  },
  {
    id: "lagoon",
    name: "Lagoon",
    note: "Teal and coral, calm swells",
    primary: "#0e7c86",
    ink: "#0b2a33",
    pin: "#ff8a5b",
    canvas: "#f2f8f8",
  },
  {
    id: "aurora",
    name: "Aurora",
    note: "Violet and cyan ribbons",
    primary: "#9b3fd6",
    ink: "#24103a",
    pin: "#22c3e6",
    canvas: "#f8f4fc",
  },
  {
    id: "fern",
    name: "Fern",
    note: "Leaf green and gold",
    primary: "#2f7a3e",
    ink: "#10261a",
    pin: "#e8b931",
    canvas: "#f4f8f2",
  },
  {
    id: "mocha",
    name: "Mocha",
    note: "Warm mocha and sage",
    primary: "#8a5a44",
    ink: "#2b1d17",
    pin: "#3f8f8a",
    canvas: "#faf6f2",
  },
  {
    id: "graphite",
    name: "Graphite",
    note: "Neutral grey, cobalt, a drafting grid",
    primary: "#2b59c3",
    ink: "#16181d",
    pin: "#f97316",
    canvas: "#f5f6f8",
  },
] as const;
export type PaletteId = (typeof PALETTES)[number]["id"];
const KEY = "wp-palette";

export function currentPalette(): PaletteId {
  if (typeof document === "undefined") return "indigo";
  const v = document.documentElement.getAttribute("data-palette");
  return PALETTES.some((p) => p.id === v) ? (v as PaletteId) : "indigo";
}

/** Switches the theme for this browser (saved, applied before paint by /theme-init.js). */
export function setPalette(id: PaletteId) {
  if (id === "indigo") document.documentElement.removeAttribute("data-palette");
  else document.documentElement.setAttribute("data-palette", id);
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* storage blocked: applies for this page only */
  }
  window.dispatchEvent(new CustomEvent("wp-palette", { detail: id }));
}

export function usePalette(): PaletteId {
  const [id, setId] = React.useState<PaletteId>("indigo");
  React.useEffect(() => {
    setId(currentPalette());
    const on = () => setId(currentPalette());
    window.addEventListener("wp-palette", on);
    return () => window.removeEventListener("wp-palette", on);
  }, []);
  return id;
}

export function PaletteSwatch({
  p,
  className,
}: {
  p: (typeof PALETTES)[number];
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex size-8 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10",
        className,
      )}
      style={{ background: p.canvas }}
    >
      <span className="absolute inset-y-0 left-0 w-2.5" style={{ background: p.ink }} />
      <span
        className="absolute bottom-1.5 left-4 h-1.5 w-3 rounded-full"
        style={{ background: p.primary }}
      />
      <span
        className="absolute right-1.5 top-1.5 size-1.5 rounded-full"
        style={{ background: p.pin }}
      />
    </span>
  );
}

/** Theme picker for the sidebar footer: a palette button opening the list of themes. */
export function PalettePicker({ className }: { className?: string }) {
  const current = usePalette();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Change theme"
        title="Change theme"
        className="flex size-7 items-center justify-center rounded-md text-ink-muted ring-1 ring-white/10 hover:bg-white/10 hover:text-white focus-visible:outline-2 [&_svg]:size-4"
      >
        <Palette aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Themes"
          className="absolute bottom-10 -left-24 z-50 w-72 rounded-xl border border-border bg-card p-2 text-card-foreground shadow-raised"
          style={{ animation: "wp-pop 140ms ease-out" }}
        >
          <p className="px-2 pb-1.5 pt-1 text-xs font-medium text-muted-foreground">Theme</p>
          {PALETTES.map((p) => {
            const on = p.id === current;
            return (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  setPalette(p.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-muted",
                  on && "bg-primary-soft",
                )}
              >
                <PaletteSwatch p={p} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{p.note}</span>
                </span>
                {on && <Check className="size-4 text-primary" aria-hidden />}
              </button>
            );
          })}
          <p className="px-2 pb-1 pt-2 text-xs text-muted-foreground">
            Saved in this browser. Light and dark follow the switch next to it.
          </p>
        </div>
      )}
    </div>
  );
}
