"use client";

import {
  BarChart3,
  Code2,
  CornerDownLeft,
  FolderKanban,
  Home,
  Map as MapIcon,
  Plus,
  Route,
  Search,
  Settings,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { cn } from "@/lib/utils";

interface Item {
  id: string;
  label: string;
  hint?: string;
  group: "Go to" | "Tours" | "Create";
  href: string;
  icon: React.ReactNode;
  keywords?: string;
}

interface TourLite {
  id: string;
  name: string;
  status: string;
  startUrl: string;
}

const OPEN_EVENT = "waypoint:open-palette";

/** Opens the palette from anywhere (for example a sidebar button). */
export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function CommandPalette({ projects }: { projects: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState(0);
  const [tours, setTours] = React.useState<Record<string, TourLite[]>>({});
  const [loading, setLoading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const restoreFocus = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  // Load tours the first time the palette opens (and refresh on each open).
  React.useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement as HTMLElement | null;
    setQ("");
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.focus());
    let cancelled = false;
    setLoading(true);
    void Promise.all(
      projects.map(async (p) => {
        try {
          const res = await fetch(`/api/admin/v1/projects/${p.id}/tours`, {
            credentials: "same-origin",
            cache: "no-store",
          });
          if (!res.ok) return [p.id, []] as const;
          const body = (await res.json()) as { tours?: TourLite[] };
          return [p.id, body.tours ?? []] as const;
        } catch {
          return [p.id, []] as const;
        }
      }),
    ).then((pairs) => {
      if (cancelled) return;
      setTours(Object.fromEntries(pairs));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, projects]);

  const close = React.useCallback(() => {
    setOpen(false);
    restoreFocus.current?.focus?.();
  }, []);

  const items = React.useMemo<Item[]>(() => {
    const out: Item[] = [
      { id: "home", label: "Home", group: "Go to", href: "/dashboard", icon: <Home /> },
      {
        id: "projects",
        label: "All projects",
        group: "Go to",
        href: "/dashboard/projects",
        icon: <FolderKanban />,
      },
      {
        id: "new-project",
        label: "New project",
        group: "Create",
        href: "/dashboard/projects/new",
        icon: <Plus />,
      },
    ];
    const many = projects.length > 1;
    for (const p of projects) {
      const base = `/dashboard/projects/${p.id}`;
      const suffix = many ? p.name : undefined;
      out.push(
        {
          id: `${p.id}-o`,
          label: "Overview",
          hint: suffix,
          group: "Go to",
          href: base,
          icon: <MapIcon />,
        },
        {
          id: `${p.id}-t`,
          label: "Tours",
          hint: suffix,
          group: "Go to",
          href: `${base}/tours`,
          icon: <Route />,
        },
        {
          id: `${p.id}-a`,
          label: "Analytics",
          hint: suffix,
          group: "Go to",
          href: `${base}/analytics`,
          icon: <BarChart3 />,
        },
        {
          id: `${p.id}-v`,
          label: "Visitors and journeys",
          hint: suffix,
          group: "Go to",
          href: `${base}/analytics/visitors`,
          icon: <Users />,
        },
        {
          id: `${p.id}-i`,
          label: "Install",
          hint: suffix,
          group: "Go to",
          href: `${base}/install`,
          icon: <Code2 />,
          keywords: "snippet gtm tag manager script",
        },
        {
          id: `${p.id}-s`,
          label: "Settings",
          hint: suffix,
          group: "Go to",
          href: `${base}/settings`,
          icon: <Settings />,
          keywords: "theme colour login identity origins",
        },
        {
          id: `${p.id}-n`,
          label: "New tour",
          hint: suffix,
          group: "Create",
          href: `${base}/tours/new`,
          icon: <Plus />,
        },
      );
      for (const t of tours[p.id] ?? []) {
        if (t.status === "ARCHIVED") continue;
        out.push({
          id: t.id,
          label: t.name,
          hint: `${t.status === "DRAFT" ? "Draft · " : ""}${t.startUrl}`,
          group: "Tours",
          href: `${base}/tours/${t.id}`,
          icon: <Route />,
        });
      }
    }
    return out;
  }, [projects, tours]);

  const shown = React.useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length)
      return items
        .filter((i) => i.group !== "Tours")
        .concat(items.filter((i) => i.group === "Tours").slice(0, 8));
    return items.filter((i) => {
      const hay = `${i.label} ${i.hint ?? ""} ${i.keywords ?? ""} ${i.group}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [items, q]);

  React.useEffect(() => setActive(0), [q]);
  React.useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (i: Item | undefined) => {
    if (!i) return;
    setOpen(false);
    router.push(i.href);
  };

  if (!open) return null;

  const groups = (["Go to", "Tours", "Create"] as const)
    .map((g) => ({ g, list: shown.filter((i) => i.group === g) }))
    .filter((x) => x.list.length);
  let n = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and go"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            close();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            go(flat(groups)[active]);
          } else if (e.key === "Tab") {
            e.preventDefault();
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={shown.length ? `palette-${active}` : undefined}
            aria-autocomplete="list"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tours, pages and actions"
            className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
            Esc
          </kbd>
        </div>
        <ul
          id="palette-list"
          ref={listRef}
          role="listbox"
          className="max-h-[60vh] overflow-y-auto p-2"
        >
          {groups.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-muted-foreground">
              {loading ? "Loading tours…" : `Nothing matches “${q}”.`}
            </li>
          )}
          {groups.map(({ g, list }) => (
            <li key={g} role="presentation">
              <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{g}</p>
              <ul role="presentation">
                {list.map((i) => {
                  n += 1;
                  const idx = n;
                  return (
                    <li
                      key={i.id}
                      id={`palette-${idx}`}
                      data-index={idx}
                      role="option"
                      aria-selected={idx === active}
                      onMouseMove={() => setActive(idx)}
                      onClick={() => go(i)}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm",
                        idx === active ? "bg-primary-soft text-primary" : "text-foreground",
                      )}
                    >
                      <span className="text-muted-foreground [&_svg]:size-4" aria-hidden>
                        {i.icon}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{i.label}</span>
                      {i.hint && (
                        <span className="max-w-[45%] truncate font-mono text-xs text-muted-foreground">
                          {i.hint}
                        </span>
                      )}
                      {idx === active && (
                        <CornerDownLeft className="size-3.5 shrink-0" aria-hidden />
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        <p className="flex gap-4 border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
          {loading && groups.length > 0 && <span aria-live="polite">Loading tours…</span>}
          <span>↑ ↓ to move</span>
          <span>Enter to open</span>
          <span>⌘K or Ctrl K to open from anywhere</span>
        </p>
      </div>
    </div>
  );
}

function flat(groups: { list: Item[] }[]) {
  return groups.flatMap((x) => x.list);
}
