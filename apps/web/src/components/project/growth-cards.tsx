"use client";

import { BellRing, Flag, ListChecks, Loader2, Plus, Sparkles, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { FormError } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ApiClientError, apiFetch } from "@/lib/api-client";

/** PATCHes the project and refreshes the page; returns an error message or null. */
function useSave(projectId: string) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);
  const save = async (body: Record<string, unknown>, message: string) => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await apiFetch(`/api/admin/v1/projects/${projectId}`, { method: "PATCH", body });
      setSaved(message);
      router.refresh();
      return true;
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, saved, save, setError, setSaved };
}

function Status({ saved, error }: { saved: string | null; error: string | null }) {
  return (
    <>
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {saved}
      </p>
      <FormError message={error} />
    </>
  );
}

/* ---------------------------------------------------------------- Alerts */

export function AlertsCard({
  projectId,
  webhookUrl,
}: {
  projectId: string;
  webhookUrl: string | null;
}) {
  const s = useSave(projectId);
  const [url, setUrl] = React.useState(webhookUrl ?? "");
  const [testing, setTesting] = React.useState(false);
  async function test() {
    setTesting(true);
    s.setError(null);
    s.setSaved(null);
    try {
      await apiFetch(`/api/admin/v1/projects/${projectId}/alerts/test`, { method: "POST" });
      s.setSaved("Test message sent. Check the channel.");
    } catch (err) {
      s.setError(err instanceof ApiClientError ? err.message : "Couldn't send the test.");
    } finally {
      setTesting(false);
    }
  }
  return (
    <Card id="alerts">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="size-4" aria-hidden /> Alerts
        </CardTitle>
        <CardDescription>
          When a tour step can&apos;t find its element {3}+ times (usually because the page
          changed), Waypoint shows it on the project Overview and tells this channel once.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label htmlFor="alert-webhook" className="text-sm font-medium">
          Slack or Microsoft Teams webhook
        </label>
        <Input
          id="alert-webhook"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://hooks.slack.com/services/…"
          className="font-mono"
          aria-describedby="alert-webhook-hint"
        />
        <p id="alert-webhook-hint" className="text-xs text-muted-foreground">
          In Slack: Apps → Incoming Webhooks → add to a channel. In Teams: the channel&apos;s
          Workflows → &ldquo;Post to a channel when a webhook request is received&rdquo;. Leave
          empty to only show alerts in Waypoint.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={s.busy || url === (webhookUrl ?? "")}
            onClick={() =>
              void s.save(
                { alertWebhookUrl: url || null },
                url ? "Webhook saved." : "Webhook removed.",
              )
            }
          >
            {s.busy && <Loader2 className="animate-spin" aria-hidden />} Save
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={testing || !webhookUrl || url !== webhookUrl}
            onClick={() => void test()}
          >
            {testing && <Loader2 className="animate-spin" aria-hidden />} Send a test message
          </Button>
        </div>
        <Status saved={s.saved} error={s.error} />
      </CardContent>
    </Card>
  );
}

/* ---------------------------------------------------------------- On the website */

export function SiteExtrasCard({
  projectId,
  helpButton,
  ga4Forward,
}: {
  projectId: string;
  helpButton: boolean;
  ga4Forward: boolean;
}) {
  const s = useSave(projectId);
  return (
    <Card id="site-extras">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" aria-hidden /> On the website
        </CardTitle>
        <CardDescription>Extras the Waypoint script adds to your pages.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Switch
          id="help-button"
          checked={helpButton}
          disabled={s.busy}
          onCheckedChange={(v) =>
            void s.save(
              { helpButton: v },
              v ? "Help button switched on." : "Help button switched off.",
            )
          }
          label="Help button"
          hint="A small “? Help” button (bottom left) lists the tours for the current page, so visitors can replay one any time."
        />
        <Switch
          id="ga4-forward"
          checked={ga4Forward}
          disabled={s.busy}
          onCheckedChange={(v) =>
            void s.save(
              { ga4Forward: v },
              v ? "GA4 events switched on." : "GA4 events switched off.",
            )
          }
          label="Send tour events to Google Analytics 4"
          hint="When the site has GA4 (gtag), tour starts, steps, finishes and skips are also sent as waypoint_* events. Leave off if your Tag Manager already sends them, to avoid counting twice."
        />
        <Status saved={s.saved} error={s.error} />
      </CardContent>
    </Card>
  );
}

/* ---------------------------------------------------------------- Goals + checklist */

const GOAL_SUGGESTIONS = [
  "add_to_quote",
  "purchase",
  "add_to_cart",
  "login",
  "view_item",
  "sign_up",
];

export function GoalsCard({
  projectId,
  goals,
  checklistTitle,
  checklistItems,
}: {
  projectId: string;
  goals: string[];
  checklistTitle: string | null;
  checklistItems: { label: string; goal: string }[];
}) {
  const s = useSave(projectId);
  const [list, setList] = React.useState(goals);
  const [draft, setDraft] = React.useState("");
  const [title, setTitle] = React.useState(checklistTitle ?? "");
  const [items, setItems] = React.useState(checklistItems);
  React.useEffect(() => setList(goals), [goals]);
  React.useEffect(() => setItems(checklistItems), [checklistItems]);

  const add = (name: string) => {
    const n = name.trim();
    if (n && !list.includes(n)) setList([...list, n]);
    setDraft("");
  };
  const goalsChanged = JSON.stringify(list) !== JSON.stringify(goals);
  const checklistChanged =
    JSON.stringify(items) !== JSON.stringify(checklistItems) || title !== (checklistTitle ?? "");

  return (
    <Card id="goals">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Flag className="size-4" aria-hidden /> Goals and onboarding checklist
        </CardTitle>
        <CardDescription>
          Goals are data layer events that matter to you, such as a quote request. Analytics then
          shows whether visitors who finish a tour reach them more often. Only the event&apos;s name
          is recorded, never its data.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <p className="text-sm font-medium">Goal events</p>
          <div className="flex flex-wrap gap-2">
            {list.map((g) => (
              <span
                key={g}
                className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 font-mono text-xs text-primary"
              >
                {g}
                <button
                  type="button"
                  aria-label={`Remove ${g}`}
                  className="ml-0.5 rounded-full px-1 hover:bg-primary/10"
                  onClick={() => setList(list.filter((x) => x !== g))}
                >
                  ×
                </button>
              </span>
            ))}
            {list.length === 0 && (
              <span className="text-sm text-muted-foreground">No goals yet.</span>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add(draft);
                }
              }}
              placeholder="Event name, e.g. add_to_quote"
              className="font-mono"
              aria-label="Goal event name"
            />
            <Button variant="outline" onClick={() => add(draft)} disabled={!draft.trim()}>
              <Plus aria-hidden /> Add
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Suggestions:{" "}
            {GOAL_SUGGESTIONS.filter((g) => !list.includes(g)).map((g, i, a) => (
              <React.Fragment key={g}>
                <button
                  type="button"
                  className="font-mono text-primary hover:underline"
                  onClick={() => add(g)}
                >
                  {g}
                </button>
                {i < a.length - 1 ? ", " : ""}
              </React.Fragment>
            ))}
          </p>
          <Button
            size="sm"
            disabled={s.busy || !goalsChanged}
            onClick={() => void s.save({ goalEvents: list }, "Goals saved.")}
          >
            Save goals
          </Button>
        </div>

        <div className="space-y-3 border-t border-border pt-5">
          <p className="flex items-center gap-2 text-sm font-medium">
            <ListChecks className="size-4" aria-hidden /> Onboarding checklist
          </p>
          <p className="text-xs text-muted-foreground">
            Logged-in partners see a small checklist on the site (bottom left). Each item ticks off
            when they reach its goal, on any device. It disappears once everything is done.
          </p>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title, e.g. Get started"
            aria-label="Checklist title"
            maxLength={60}
          />
          {items.map((it, i) => (
            <div key={i} className="flex gap-2">
              <Input
                value={it.label}
                onChange={(e) =>
                  setItems(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                }
                placeholder="What to do, e.g. Request your first quote"
                aria-label={`Checklist item ${i + 1}`}
                maxLength={80}
              />
              <Select
                value={it.goal}
                onChange={(e) =>
                  setItems(items.map((x, j) => (j === i ? { ...x, goal: e.target.value } : x)))
                }
                aria-label={`Goal for item ${i + 1}`}
                className="w-48 font-mono"
              >
                {(list.includes(it.goal) || !it.goal ? list : [it.goal, ...list]).map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </Select>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove item ${i + 1}`}
                onClick={() => setItems(items.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!list.length || items.length >= 8}
              onClick={() => setItems([...items, { label: "", goal: list[0] ?? "" }])}
            >
              <Plus aria-hidden /> Add item
            </Button>
            <Button
              size="sm"
              disabled={
                s.busy || !checklistChanged || items.some((x) => !x.label.trim() || !x.goal)
              }
              onClick={() =>
                void s.save(
                  { checklistTitle: title || null, checklistItems: items },
                  items.length ? "Checklist saved." : "Checklist removed.",
                )
              }
            >
              Save checklist
            </Button>
          </div>
          {!list.length && (
            <p className="text-xs text-muted-foreground">Add and save a goal first.</p>
          )}
        </div>
        <Status saved={s.saved} error={s.error} />
      </CardContent>
    </Card>
  );
}

/* ---------------------------------------------------------------- Team */

interface Member {
  id: string;
  email: string;
  role: "EDITOR" | "VIEWER";
  joined: boolean;
}

export function TeamCard({
  projectId,
  isOwner,
  requireApproval,
}: {
  projectId: string;
  isOwner: boolean;
  requireApproval: boolean;
}) {
  const s = useSave(projectId);
  const [data, setData] = React.useState<{
    owner: { email: string; name: string | null };
    members: Member[];
  } | null>(null);
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<"EDITOR" | "VIEWER">("EDITOR");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      setData(await apiFetch(`/api/admin/v1/projects/${projectId}/members`));
    } catch {
      setData(null);
    }
  }, [projectId]);
  React.useEffect(() => void load(), [load]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    s.setError(null);
    s.setSaved(null);
    try {
      await fn();
      s.setSaved(ok);
      await load();
    } catch (err) {
      s.setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="team">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4" aria-hidden /> Team
        </CardTitle>
        <CardDescription>
          Share this project. Editors build and publish tours; viewers see tours and analytics only.
          People get access when they sign in to Waypoint with that email.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {data && (
          <ul className="divide-y divide-border rounded-md border border-border text-sm">
            <li className="flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1 truncate">{data.owner.name ?? data.owner.email}</span>
              <span className="text-muted-foreground">Owner</span>
            </li>
            {data.members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 p-3">
                <span className="min-w-0 flex-1 truncate">
                  {m.email}
                  {!m.joined && <span className="ml-2 text-xs text-muted-foreground">invited</span>}
                </span>
                {isOwner ? (
                  <>
                    <Select
                      value={m.role}
                      aria-label={`Role for ${m.email}`}
                      className="h-8 w-32"
                      disabled={busy}
                      onChange={(e) =>
                        void run(
                          () =>
                            apiFetch(`/api/admin/v1/members/${m.id}`, {
                              method: "PATCH",
                              body: { role: e.target.value },
                            }),
                          `${m.email} is now ${e.target.value === "EDITOR" ? "an editor" : "a viewer"}.`,
                        )
                      }
                    >
                      <option value="EDITOR">Editor</option>
                      <option value="VIEWER">Viewer</option>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${m.email}`}
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => apiFetch(`/api/admin/v1/members/${m.id}`, { method: "DELETE" }),
                          `${m.email} removed.`,
                        )
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {m.role === "EDITOR" ? "Editor" : "Viewer"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {isOwner && (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.trim()) return;
              void run(
                () =>
                  apiFetch(`/api/admin/v1/projects/${projectId}/members`, {
                    method: "POST",
                    body: { email, role },
                  }).then(() => setEmail("")),
                `Shared with ${email}.`,
              );
            }}
          >
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              aria-label="Email to share with"
              className="min-w-[14rem] flex-1"
            />
            <Select
              value={role}
              onChange={(e) => setRole(e.target.value as "EDITOR" | "VIEWER")}
              aria-label="Role"
              className="w-32"
            >
              <option value="EDITOR">Editor</option>
              <option value="VIEWER">Viewer</option>
            </Select>
            <Button type="submit" disabled={busy || !email.trim()}>
              Share
            </Button>
          </form>
        )}
        <Switch
          id="require-approval"
          checked={requireApproval}
          disabled={s.busy || !isOwner}
          onCheckedChange={(v) =>
            void s.save(
              { requireApproval: v },
              v ? "Tours now need approval before publishing." : "Approval switched off.",
            )
          }
          label="Approve tours before they go live"
          hint="An editor asks for a review; someone else in the team approves; then it can be published. Any change after approval needs a new one."
        />
        <Status saved={s.saved} error={s.error} />
      </CardContent>
    </Card>
  );
}
