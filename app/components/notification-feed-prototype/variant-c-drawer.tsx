// PROTOTYPE, Variant C: "Side drawer". A bell in the sidebar footer (next to
// the user) with an UNSEEN dot. It slides a drawer over the current page,
// grouped by category with counts. New Notifications also pop a toast.

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Bell, X } from "lucide-react";
import { cn } from "~/lib/utils";
import {
  CATEGORY_LABELS,
  KindIcon,
  Sentence,
  timeAgo,
  useNotificationFeed,
} from "./feed";

const BURST_LIMIT = 3;
const BURST_WINDOW_MS = 5000;

// Variant E reuses this drawer with A's bell at the top and no toasts.
export function FeedDrawer({ placement = "footer", toasts = true }: { placement?: "footer" | "header"; toasts?: boolean }) {
  const feed = useNotificationFeed();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const burst = useRef<{ count: number; timer: ReturnType<typeof setTimeout> | null }>({ count: 0, timer: null });

  useEffect(
    () =>
      feed.onRealtime((items) => {
        if (!toasts) return;
        // Bursts: up to 3 individual toasts within the window, then a single
        // summary toast that counts the rest of the burst.
        const b = burst.current;
        for (const item of items) {
          b.count += 1;
          if (b.count <= BURST_LIMIT) {
            toast(
              <span>
                <Sentence data={item.data} />
              </span>,
              {
                description: item.data?.course_title,
                action: { label: "View", onClick: () => setOpen(true) },
              }
            );
          } else {
            toast(`${b.count - BURST_LIMIT} more new notifications`, {
              id: "notification-burst",
              action: { label: "View", onClick: () => setOpen(true) },
            });
          }
        }
        if (b.timer) clearTimeout(b.timer);
        b.timer = setTimeout(() => (burst.current = { count: 0, timer: null }), BURST_WINDOW_MS);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [feed.onRealtime, toasts]
  );

  function openDrawer() {
    setOpen(true);
    if (feed.unseen > 0) feed.markAllSeen();
  }

  // Each group is its own paged Feed (newest 5, then "Show more"), so groups
  // never reshuffle and their unread counts are exact.
  const categories = feed.groups;

  return (
    <>
      {placement === "header" ? (
        <button
          onClick={openDrawer}
          title="Notifications"
          className="relative rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <Bell className="size-4" />
          {feed.unseen > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {feed.unseen > 9 ? "9+" : feed.unseen}
            </span>
          )}
        </button>
      ) : (
        <button
          onClick={openDrawer}
          title="Notifications"
          className="relative rounded-md p-1 text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <Bell className="size-4" />
          {feed.unseen > 0 && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-red-600" />}
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 right-0 flex w-[26rem] flex-col border-l bg-background shadow-2xl">
            <header className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <div className="font-semibold">Notifications</div>
                <div className="text-xs text-muted-foreground">{feed.unread} unread</div>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={feed.markAllRead} disabled={feed.unread === 0} className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40">
                  Mark all as read
                </button>
                <button onClick={() => setOpen(false)} className="rounded p-1 hover:bg-muted" title="Close">
                  <X className="size-4" />
                </button>
              </div>
            </header>
            <div className="flex-1 overflow-y-auto">
              {categories.length === 0 && (
                <div className="px-5 py-16 text-center text-sm text-muted-foreground">You're all caught up.</div>
              )}
              {categories.map(({ category, items, unread, total, hasMore, loadMore }) => {
                return (
                  <section key={category} className="border-b">
                    <h3 className="sticky top-0 flex items-center justify-between bg-muted/80 px-5 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur">
                      {CATEGORY_LABELS[category]}
                      {unread > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{unread}</span>}
                    </h3>
                    <ul>
                      {items.map((item) => (
                        <li key={item.id} className="group relative">
                          <button
                            onClick={() => {
                              feed.markRead(item);
                              setOpen(false);
                              if (item.data?.url) navigate(item.data.url);
                            }}
                            className="flex w-full gap-3 px-5 py-3 text-left hover:bg-muted"
                          >
                            <KindIcon kind={item.data?.kind ?? ""} className={cn("mt-0.5 size-4 shrink-0", item.read_at ? "text-muted-foreground" : "text-primary")} />
                            <div className="min-w-0 flex-1 pr-6">
                              <div className={cn("text-sm", item.read_at ? "text-muted-foreground" : "font-medium")}>
                                <Sentence data={item.data} />
                              </div>
                              {item.data?.excerpt && !item.read_at && (
                                <div className="mt-1 truncate text-xs text-muted-foreground">"{item.data.excerpt}"</div>
                              )}
                              <div className="mt-1 text-xs text-muted-foreground">{timeAgo(item.inserted_at)}</div>
                            </div>
                          </button>
                          <button
                            title="Dismiss"
                            onClick={() => feed.archive(item)}
                            className="absolute right-4 top-3 rounded p-1 text-muted-foreground opacity-0 hover:bg-background group-hover:opacity-100"
                          >
                            <X className="size-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    {hasMore && (
                      <button
                        onClick={loadMore}
                        className="w-full px-5 py-2 text-left text-xs font-medium text-primary hover:bg-muted"
                      >
                        Show {Math.min(5, total - items.length)} more ({total - items.length} older)
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
