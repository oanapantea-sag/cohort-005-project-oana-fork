// PROTOTYPE, throwaway. Wayfinder ticket "Does Knock hold up in a Cadence
// prototype?" (#15). Judges Knock against four fail criteria, one panel each.
// Lives on the prototype/knock-integration branch only.

import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import KnockClient, { type Feed, type FeedItem } from "@knocklabs/client";
import { Knock } from "@knocklabs/node";
import type { Route } from "./+types/prototype.knock";
import { getCurrentUserId } from "~/lib/session";
import { db } from "~/db";
import { users } from "~/db/schema";
import {
  CATALOGUE,
  WORKFLOW,
  feedConfigFor,
  knock,
  sampleData,
  type FeedConfig,
  type Kind,
} from "~/lib/knock-prototype.server";
import { Button } from "~/components/ui/button";

export async function loader({ request }: Route.LoaderArgs) {
  const userId = await getCurrentUserId(request);
  if (!userId) {
    throw new Response("Select a user from the DevUI panel", { status: 401 });
  }
  const all = db.select().from(users).all();
  const me = all.find((u) => u.id === userId)!;

  // Identify (upsert) the user so Knock can deliver to them. Timed, because
  // in production this has to happen somewhere (User sync).
  const t0 = performance.now();
  await knock.users.update(String(me.id), { name: me.name, email: me.email });
  const identifyMs = Math.round(performance.now() - t0);

  const preferences = await knock.users.getPreferences(String(me.id), "default");

  return {
    me: { id: me.id, name: me.name, role: me.role },
    others: all
      .filter((u) => u.id !== me.id)
      .slice(0, 12)
      .map((u) => ({ id: u.id, name: u.name, role: u.role })),
    feed: await feedConfigFor(me.id),
    identifyMs,
    preferences,
    workflow: WORKFLOW,
    catalogue: CATALOGUE,
  };
}

type LogEntry = { at: string; what: string; ok: boolean; detail: string };

function entry(what: string, ok: boolean, detail: string): LogEntry {
  return { at: new Date().toLocaleTimeString(), what, ok, detail };
}

export async function action({ request }: Route.ActionArgs) {
  const userId = await getCurrentUserId(request);
  if (!userId) throw new Response("Select a user", { status: 401 });
  const form = await request.formData();
  const intent = String(form.get("intent"));
  const me = db.select().from(users).all().find((u) => u.id === userId)!;
  const actor = { id: String(me.id), name: me.name };

  if (intent === "trigger" || intent === "trigger-twice") {
    const kind = String(form.get("kind")) as Kind;
    const toId = Number(form.get("to"));
    const to = db.select().from(users).all().find((u) => u.id === toId)!;
    const body = {
      recipients: [{ id: String(to.id), name: to.name, email: to.email }],
      actor,
      data: sampleData(kind, me.name),
    };
    // The idempotency key a real action would derive from the domain event,
    // e.g. "comment_reply:<commentId>". Here: one per click.
    const idempotencyKey = `${kind}:${to.id}:${Date.now()}`;
    const runs: string[] = [];
    const t0 = performance.now();
    try {
      const times = intent === "trigger-twice" ? 2 : 1;
      for (let i = 0; i < times; i++) {
        const res = await knock.workflows.trigger(WORKFLOW, body, { idempotencyKey });
        runs.push(res.workflow_run_id);
      }
      const ms = Math.round(performance.now() - t0);
      return entry(
        `${intent === "trigger-twice" ? "Triggered twice with one idempotency key" : "Triggered"}: ${CATALOGUE[kind].label} → ${to.name}`,
        true,
        `${ms} ms · run ids: ${runs.join(", ")}${runs.length === 2 ? (runs[0] === runs[1] ? " · SAME run: deduplicated" : " · DIFFERENT runs: not deduplicated") : ""}`
      );
    } catch (e) {
      return entry(`Trigger failed: ${CATALOGUE[kind].label}`, false, String(e));
    }
  }

  if (intent === "trigger-down") {
    // Same call, but Knock is unreachable: what does the action experience?
    const down = new Knock({ baseURL: "http://127.0.0.1:9", maxRetries: 2, timeout: 2000 });
    const t0 = performance.now();
    try {
      await down.workflows.trigger(WORKFLOW, {
        recipients: [actor],
        data: sampleData("comment_reply", me.name),
      });
      return entry("Trigger with Knock down", true, "unexpectedly succeeded");
    } catch (e) {
      const ms = Math.round(performance.now() - t0);
      return entry(
        "Trigger with Knock down (2 retries, 2 s timeout)",
        false,
        `threw after ${ms} ms: ${(e as Error).name}: ${(e as Error).message}`
      );
    }
  }

  if (intent === "prefs") {
    const category = String(form.get("category"));
    const channel = String(form.get("channel"));
    const on = form.get("on") === "true";
    const set = await knock.users.setPreferences(String(me.id), "default", {
      __persistence_strategy__: "merge",
      categories: { [category]: { channel_types: { [channel]: on } } },
    });
    return entry(
      `${on ? "Unmuted" : "Muted"} ${category} × ${channel}`,
      true,
      JSON.stringify(set.categories)
    );
  }

  return entry(`Unknown intent ${intent}`, false, "");
}

// ─── Client ────────────────────────────────────────────────────────────────

function decodeToken(token: string) {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return { sub: p.sub as string, exp: new Date(p.exp * 1000).toLocaleTimeString() };
  } catch {
    return { sub: "?", exp: "?" };
  }
}

type FeedView = {
  items: FeedItem[];
  unread: number;
  unseen: number;
  total: number;
  status: string;
  feedUser: string | null;
};

const emptyView: FeedView = { items: [], unread: 0, unseen: 0, total: 0, status: "idle", feedUser: null };

// Owns the Knock browser client. Re-created only when the Cadence user changes,
// which is exactly the DevUI switch criterion 1 is about.
function useKnockFeed(config: FeedConfig, log: (e: LogEntry) => void) {
  const [view, setView] = useState<FeedView>(emptyView);
  const feedRef = useRef<Feed | null>(null);
  const tokenRef = useRef(config.userToken);
  tokenRef.current = config.userToken;

  useEffect(() => {
    const client = new KnockClient(config.publicKey, { host: config.host });
    client.authenticate({ id: config.userId }, tokenRef.current);
    const feed = client.feeds.initialize(config.channelId, { archived: "exclude", page_size: 25 });
    feedRef.current = feed;
    log(entry(`Feed connected as user ${config.userId}`, true, `host ${config.host}`));

    const unsubscribe = feed.store.subscribe((s) =>
      setView({
        items: s.items,
        unread: s.metadata.unread_count,
        unseen: s.metadata.unseen_count,
        total: s.metadata.total_count,
        status: String(s.networkStatus),
        feedUser: config.userId,
      })
    );
    feed.on("items.received.realtime", ((payload: { items: FeedItem[] }) =>
      log(entry("Real-time: new Notification arrived", true, payload.items.map((i) => String(i.data?.kind)).join(", ")))
    ) as never);
    feed.listenForUpdates();
    feed
      .fetch()
      ?.catch((e: unknown) => log(entry("Feed fetch failed", false, String(e))));

    return () => {
      unsubscribe();
      feed.teardown();
      client.teardown();
      feedRef.current = null;
      setView(emptyView);
      log(entry(`Feed torn down for user ${config.userId}`, true, "socket closed, store cleared"));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.userId, config.publicKey, config.host, config.channelId]);

  return { view, feed: feedRef };
}

export default function KnockPrototype({ loaderData }: Route.ComponentProps) {
  const { me, others, feed: config, identifyMs, preferences, workflow, catalogue } = loaderData;
  const [log, setLog] = useState<LogEntry[]>([]);
  const push = (e: LogEntry) => setLog((l) => [e, ...l].slice(0, 40));
  const { view, feed } = useKnockFeed(config, push);
  const fetcher = useFetcher<typeof action>();
  const [kind, setKind] = useState<Kind>("comment_reply");
  const [to, setTo] = useState<number>(me.id);
  const token = decodeToken(config.userToken);

  useEffect(() => {
    if (fetcher.data) push(fetcher.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.data]);

  async function peekOtherFeed() {
    const other = others[0];
    const res = await fetch(`${config.host}/v1/users/${other.id}/feeds/${config.channelId}`, {
      headers: { Authorization: `Bearer ${config.publicKey}`, "X-Knock-User-Token": config.userToken },
    });
    push(
      entry(
        `Read ${other.name}'s feed with ${me.name}'s token`,
        res.status === 403 || res.status === 401,
        `HTTP ${res.status} (${res.status === 403 || res.status === 401 ? "refused, as it should be" : "NOT refused"})`
      )
    );
  }

  async function mark(action: "read" | "unread" | "seen" | "archive" | "all-read" | "all-seen", item?: FeedItem) {
    const f = feed.current;
    if (!f) return;
    const t0 = performance.now();
    try {
      if (action === "read") await f.markAsRead(item!);
      if (action === "unread") await f.markAsUnread(item!);
      if (action === "seen") await f.markAsSeen(item!);
      if (action === "archive") await f.markAsArchived(item!);
      if (action === "all-read") await f.markAllAsRead();
      if (action === "all-seen") await f.markAllAsSeen();
      push(entry(`Mark ${action}`, true, `${Math.round(performance.now() - t0)} ms`));
    } catch (e) {
      push(entry(`Mark ${action} failed`, false, String(e)));
    }
  }

  const commentsInApp = preferences.categories?.comments;
  const commentsInAppOn =
    typeof commentsInApp === "object" && commentsInApp?.channel_types
      ? commentsInApp.channel_types.in_app_feed !== false
      : commentsInApp !== false;

  const panel = "rounded-lg border p-4 space-y-3";
  const h2 = "text-sm font-semibold uppercase tracking-wide text-muted-foreground";

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="rounded-lg border border-dashed border-amber-500 bg-amber-50 p-4 text-sm dark:bg-amber-950/30">
        <div className="font-semibold">PROTOTYPE: does Knock hold up in Cadence?</div>
        <p className="mt-1 text-muted-foreground">
          Knock fails if any of these is true: (1) signed user tokens don't work cleanly when the DevUI
          switcher changes users, (2) the feed API can't list, count unread and mark read, (3) triggering
          from a React Router action is awkward to make reliable, (4) category × channel preferences can't
          express the 8 v1 Notifications. Everything below hits Knock's real EU API (Development).
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1. Who am I */}
        <section className={panel}>
          <h2 className={h2}>1 · Who am I (tokens and switching users)</h2>
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted-foreground">Cadence user</dt><dd>{me.name} (#{me.id}, {me.role})</dd>
            <dt className="text-muted-foreground">Token subject</dt><dd>{token.sub} {token.sub === String(me.id) ? "✓ matches" : "✗ MISMATCH"}</dd>
            <dt className="text-muted-foreground">Token expires</dt><dd>{token.exp}</dd>
            <dt className="text-muted-foreground">Feed connected as</dt><dd>{view.feedUser ?? "—"} {view.feedUser === String(me.id) ? "✓" : ""}</dd>
            <dt className="text-muted-foreground">Feed status</dt><dd>{view.status}</dd>
            <dt className="text-muted-foreground">Identify on load</dt><dd>{identifyMs} ms</dd>
          </dl>
          <p className="text-xs text-muted-foreground">Switch user in the DevUI panel and watch the log: old feed torn down, new one connected, list replaced.</p>
          <Button size="sm" variant="outline" onClick={peekOtherFeed}>Try to read {others[0]?.name}'s feed with my token</Button>
        </section>

        {/* 3. Trigger */}
        <section className={panel}>
          <h2 className={h2}>3 · Trigger from a React Router action</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <select className="rounded border bg-background px-2 py-1" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {Object.entries(catalogue).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select className="rounded border bg-background px-2 py-1" value={to} onChange={(e) => setTo(Number(e.target.value))}>
              <option value={me.id}>to me ({me.name})</option>
              {others.map((u) => <option key={u.id} value={u.id}>to {u.name} ({u.role})</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["trigger", "trigger-twice", "trigger-down"] as const).map((intent) => (
              <fetcher.Form method="post" key={intent}>
                <input type="hidden" name="intent" value={intent} />
                <input type="hidden" name="kind" value={kind} />
                <input type="hidden" name="to" value={to} />
                <Button size="sm" variant={intent === "trigger" ? "default" : "outline"} disabled={fetcher.state !== "idle"}>
                  {intent === "trigger" ? "Send" : intent === "trigger-twice" ? "Send twice, same idempotency key" : "Send with Knock down"}
                </Button>
              </fetcher.Form>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Workflow <code>{workflow}</code>. Sent by {me.name}; the recipient is identified inline.</p>
        </section>

        {/* 2. Feed */}
        <section className={`${panel} lg:col-span-2`}>
          <div className="flex items-center justify-between">
            <h2 className={h2}>2 · Feed (headless API, live)</h2>
            <div className="flex gap-3 text-sm">
              <span>unread <b>{view.unread}</b></span>
              <span>unseen <b>{view.unseen}</b></span>
              <span>total <b>{view.total}</b></span>
              <Button size="sm" variant="outline" onClick={() => mark("all-seen")}>Mark all seen</Button>
              <Button size="sm" variant="outline" onClick={() => mark("all-read")}>Mark all read</Button>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1">Notification</th><th>Kind</th><th>Seen</th><th>Read</th><th>Link</th><th /></tr>
            </thead>
            <tbody>
              {view.items.length === 0 && (
                <tr><td colSpan={6} className="py-4 text-center text-muted-foreground">No Notifications for {me.name}. Send one above.</td></tr>
              )}
              {view.items.map((item) => {
                const body = item.blocks.find((b) => b.name === "body");
                const link = item.blocks.find((b) => b.name === "action_url");
                return (
                  <tr key={item.id} className={`border-t ${item.read_at ? "" : "font-medium"}`}>
                    <td className="max-w-md py-2 pr-2" dangerouslySetInnerHTML={{ __html: body && "rendered" in body ? body.rendered : "" }} />
                    <td className="text-xs">{String(item.data?.kind ?? "")}<br /><span className="text-muted-foreground">{String(item.data?.category ?? "")}</span></td>
                    <td>{item.seen_at ? "✓" : "—"}</td>
                    <td>{item.read_at ? "✓" : "—"}</td>
                    <td className="text-xs">{link && "rendered" in link ? link.rendered : ""}</td>
                    <td className="space-x-1 whitespace-nowrap text-right">
                      <Button size="sm" variant="ghost" onClick={() => mark("seen", item)}>seen</Button>
                      <Button size="sm" variant="ghost" onClick={() => mark(item.read_at ? "unread" : "read", item)}>{item.read_at ? "unread" : "read"}</Button>
                      <Button size="sm" variant="ghost" onClick={() => mark("archive", item)}>archive</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* 4. Preferences */}
        <section className={panel}>
          <h2 className={h2}>4 · Category × channel preferences</h2>
          <div className="flex items-center gap-2 text-sm">
            <span>{me.name}: <b>comments × in-app feed</b> is {commentsInAppOn ? "ON" : "MUTED"}</span>
            <fetcher.Form method="post">
              <input type="hidden" name="intent" value="prefs" />
              <input type="hidden" name="category" value="comments" />
              <input type="hidden" name="channel" value="in_app_feed" />
              <input type="hidden" name="on" value={String(!commentsInAppOn)} />
              <Button size="sm" variant="outline">{commentsInAppOn ? "Mute" : "Unmute"}</Button>
            </fetcher.Form>
          </div>
          <p className="text-xs text-muted-foreground">
            Mute, then send any Notification to yourself: nothing should arrive (the prototype workflow carries
            the "comments" category). In production each Notification is its own workflow with its own category.
          </p>
          <table className="w-full text-xs">
            <thead className="text-left text-muted-foreground"><tr><th>Notification</th><th>Recipient</th><th>Category</th></tr></thead>
            <tbody>
              {Object.values(catalogue).map((c) => (
                <tr key={c.label} className="border-t"><td className="py-1">{c.label}</td><td>{c.to}</td><td><code>{c.category}</code></td></tr>
              ))}
            </tbody>
          </table>
          <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">Raw preference set</summary>
            <pre className="mt-2 overflow-auto rounded bg-muted p-2">{JSON.stringify(preferences, null, 2)}</pre>
          </details>
        </section>

        {/* Log */}
        <section className={panel}>
          <h2 className={h2}>Log (newest first)</h2>
          <ol className="max-h-96 space-y-1 overflow-auto text-xs">
            {log.map((e, i) => (
              <li key={i} className={e.ok ? "" : "text-red-600"}>
                <span className="text-muted-foreground">{e.at}</span> {e.ok ? "✓" : "✗"} <b>{e.what}</b>
                {e.detail && <div className="ml-4 break-all text-muted-foreground">{e.detail}</div>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
