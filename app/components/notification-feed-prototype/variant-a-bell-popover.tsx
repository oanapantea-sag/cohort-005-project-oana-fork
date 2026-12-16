// PROTOTYPE, Variant A: "Bell popover". A bell beside the Cadence logo with an
// UNSEEN badge. Opening the popover marks everything seen (the badge clears);
// rows stay bold until read. Clicking a row marks it read and navigates.

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Popover } from "radix-ui";
import { Bell, CheckCheck } from "lucide-react";
import { cn } from "~/lib/utils";
import { KindIcon, Sentence, timeAgo, useNotificationFeed } from "./feed";

export function BellPopover({ seeAllLink = false }: { seeAllLink?: boolean }) {
  const feed = useNotificationFeed();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && feed.unseen > 0) feed.markAllSeen();
      }}
    >
      <Popover.Trigger asChild>
        <button
          className="relative rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          title="Notifications"
        >
          <Bell className="size-4" />
          {feed.unseen > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {feed.unseen > 9 ? "9+" : feed.unseen}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          sideOffset={12}
          className="z-50 w-96 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl"
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="text-sm font-semibold">Notifications</div>
            <button
              onClick={feed.markAllRead}
              disabled={feed.unread === 0}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              <CheckCheck className="size-3.5" /> Mark all as read
            </button>
          </div>
          <ul className="max-h-[28rem] divide-y overflow-y-auto">
            {feed.items.length === 0 && (
              <li className="px-4 py-10 text-center text-sm text-muted-foreground">
                You're all caught up.
              </li>
            )}
            {feed.items.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => {
                    feed.markRead(item);
                    setOpen(false);
                    if (item.data?.url) navigate(item.data.url);
                  }}
                  className={cn(
                    "flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-muted",
                    !item.read_at && "bg-primary/5"
                  )}
                >
                  <KindIcon kind={item.data?.kind ?? ""} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className={cn("leading-snug", item.read_at ? "text-muted-foreground" : "")}>
                      <Sentence data={item.data} />
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {item.data?.course_title} · {timeAgo(item.inserted_at)}
                    </div>
                  </div>
                  {!item.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
                </button>
              </li>
            ))}
          </ul>
          {seeAllLink && (
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="block border-t px-4 py-2.5 text-center text-sm font-medium text-primary hover:bg-muted"
            >
              See all notifications
            </Link>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
