import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  Bell,
  CheckCircle2,
  MessageSquare,
  Receipt,
  Reply,
  Star,
  Ticket,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { badgeLabel, timeAgo, type FeedRow } from "~/lib/notification-feed";
import { useNotificationFeed, type FeedState } from "./feed-provider";

// ─── Notification bell and drawer ───
// The bell sits next to the Cadence logo and shows the unseen count. It
// opens a drawer over the current page listing the Feed, newest first.

const KIND_ICONS: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  refund_requested: Receipt,
  refund_approved: CheckCircle2,
  refund_declined: XCircle,
  enrollment: UserPlus,
  seat_claimed: Ticket,
  comment_reply: Reply,
  lesson_comment: MessageSquare,
  first_rating: Star,
};

function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = KIND_ICONS[kind] ?? MessageSquare;
  return <Icon className={className} />;
}

/** The bell and its drawer. Renders nothing when Knock isn't configured. */
export function NotificationBell() {
  const feed = useNotificationFeed();
  const [open, setOpen] = useState(false);

  if (!feed) return null;

  const badge = badgeLabel(feed.unseen);

  function openDrawer() {
    if (!feed) return;
    setOpen(true);
    if (feed.unseen > 0) feed.markAllSeen();
  }

  return (
    <>
      <button
        type="button"
        onClick={openDrawer}
        title="Notifications"
        aria-label={
          badge ? `Notifications, ${feed.unseen} unseen` : "Notifications"
        }
        className="relative rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      >
        <Bell className="size-4" />
        {badge && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {badge}
          </span>
        )}
      </button>
      {open && <FeedDrawer feed={feed} onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedDrawer({
  feed,
  onClose,
}: {
  feed: FeedState;
  onClose: () => void;
}) {
  const navigate = useNavigate();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function follow(notification: FeedRow) {
    if (!notification.read) feed.markRead(notification.id);
    onClose();
    if (notification.url) navigate(notification.url);
  }

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside
        role="dialog"
        aria-label="Notifications"
        className="absolute inset-y-0 right-0 flex w-[26rem] max-w-full flex-col border-l bg-background shadow-2xl"
      >
        <header className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <div className="font-semibold">Notifications</div>
            <div className="text-xs text-muted-foreground">
              {feed.unread} unread
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={feed.markAllRead}
              disabled={feed.unread === 0}
              className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              Mark all as read
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="rounded p-1 hover:bg-muted"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">
          <FeedList feed={feed} onFollow={follow} />
        </div>
      </aside>
    </div>
  );
}

function FeedList({
  feed,
  onFollow,
}: {
  feed: FeedState;
  onFollow: (notification: FeedRow) => void;
}) {
  if (!feed.ready) {
    return (
      <div className="px-5 py-16 text-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (feed.notifications.length === 0) {
    return (
      <div className="px-5 py-16 text-center text-sm text-muted-foreground">
        You're all caught up
      </div>
    );
  }

  const now = new Date();
  return (
    <ul>
      {feed.notifications.map((notification) => (
        <li key={notification.id} className="group relative border-b">
          <button
            type="button"
            onClick={() => onFollow(notification)}
            className="flex w-full gap-3 px-5 py-3 text-left hover:bg-muted"
          >
            <KindIcon
              kind={notification.kind}
              className={cn(
                "mt-0.5 size-4 shrink-0",
                notification.read ? "text-muted-foreground" : "text-primary"
              )}
            />
            <div className="min-w-0 flex-1 pr-6">
              <div
                className={cn(
                  "text-sm",
                  notification.read ? "text-muted-foreground" : "font-semibold"
                )}
              >
                <span className="font-semibold">{notification.actorName}</span>{" "}
                {notification.text}
              </div>
              {notification.excerpt && !notification.read && (
                <div className="mt-1 truncate text-xs text-muted-foreground">
                  "{notification.excerpt}"
                </div>
              )}
              <div className="mt-1 text-xs text-muted-foreground">
                {timeAgo(notification.insertedAt, now)}
              </div>
            </div>
          </button>
          <button
            type="button"
            title="Dismiss"
            aria-label="Dismiss"
            onClick={() => feed.archive(notification.id)}
            className="absolute right-4 top-3 rounded p-1 text-muted-foreground opacity-0 hover:bg-background focus:opacity-100 group-hover:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
