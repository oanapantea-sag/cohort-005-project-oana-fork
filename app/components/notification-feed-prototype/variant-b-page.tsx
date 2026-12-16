// PROTOTYPE, Variant B: "Notifications page". A sidebar nav item with an
// UNREAD count (no "seen" at all: the number only drops as you read), opening
// a full inbox page with Unread / All tabs, excerpts and per-row actions.

import { useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { Archive, Bell, CheckCheck, Mail, MailOpen } from "lucide-react";
import { cn } from "~/lib/utils";
import {
  CATEGORY_LABELS,
  KindIcon,
  Sentence,
  timeAgo,
  useNotificationFeed,
  usePrototypeVariant,
} from "./feed";

export function NotificationsNavItem() {
  const feed = useNotificationFeed();
  return (
    <NavLink
      to="/notifications"
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )
      }
    >
      <Bell className="size-4" />
      Notifications
      {feed.unread > 0 && (
        <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
          {feed.unread}
        </span>
      )}
    </NavLink>
  );
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return "Earlier";
}

export function NotificationsPage() {
  const feed = useNotificationFeed();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"unread" | "all">("unread");
  const items = tab === "unread" ? feed.items.filter((i) => !i.read_at) : feed.items;
  // Variant D groups by category (C's idea); Variant B groups by day.
  const byCategory = usePrototypeVariant() === "D";

  const groups: [string, typeof items][] = [];
  if (byCategory) {
    for (const [key, label] of Object.entries(CATEGORY_LABELS)) {
      const inCategory = items.filter((i) => i.data?.category === key);
      if (inCategory.length) groups.push([label, inCategory]);
    }
  } else {
    for (const item of items) {
      const label = dayLabel(item.inserted_at);
      const group = groups.find((g) => g[0] === label);
      group ? group[1].push(item) : groups.push([label, [item]]);
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {feed.unread === 0 ? "Nothing unread." : `${feed.unread} unread`}
          </p>
        </div>
        <button
          onClick={feed.markAllRead}
          disabled={feed.unread === 0}
          className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-40"
        >
          <CheckCheck className="size-4" /> Mark all as read
        </button>
      </div>

      <div className="mb-4 flex gap-1 border-b">
        {(["unread", "all"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium capitalize",
              tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {items.length === 0 && (
        <div className="rounded-lg border border-dashed py-16 text-center text-muted-foreground">
          {tab === "unread" ? "You're all caught up." : "No Notifications yet."}
        </div>
      )}

      {groups.map(([label, group]) => (
        <section key={label} className="mb-6">
          <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
            {byCategory && group.some((i) => !i.read_at) && (
              <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                {group.filter((i) => !i.read_at).length}
              </span>
            )}
          </h2>
          <ul className="divide-y rounded-lg border">
            {group.map((item) => (
              <li key={item.id} className={cn("group flex gap-4 p-4", !item.read_at && "bg-primary/5")}>
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                  <KindIcon kind={item.data?.kind ?? ""} className="size-4" />
                </div>
                <button
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    feed.markRead(item);
                    if (item.data?.url) navigate(item.data.url);
                  }}
                >
                  <div className={cn("text-sm", !item.read_at && "font-medium")}>
                    <Sentence data={item.data} />
                  </div>
                  {item.data?.excerpt && (
                    <blockquote className="mt-1.5 border-l-2 pl-3 text-sm text-muted-foreground line-clamp-2">
                      {item.data.excerpt}
                    </blockquote>
                  )}
                  <div className="mt-1.5 text-xs text-muted-foreground">
                    {item.data?.course_title} · {timeAgo(item.inserted_at)}
                  </div>
                </button>
                <div className="flex shrink-0 items-start gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                  <button
                    title={item.read_at ? "Mark as unread" : "Mark as read"}
                    onClick={() => (item.read_at ? feed.markUnread(item) : feed.markRead(item))}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {item.read_at ? <Mail className="size-4" /> : <MailOpen className="size-4" />}
                  </button>
                  <button
                    title="Archive"
                    onClick={() => feed.archive(item)}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Archive className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
