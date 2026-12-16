import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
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
import { NotificationKind } from "~/db/schema";
import { cn } from "~/lib/utils";
import {
  badgeLabel,
  showMoreCount,
  timeAgo,
  toastBurst,
  type FeedRow,
} from "~/lib/notification-feed";
import {
  useNotificationFeed,
  type FeedSection,
  type FeedState,
} from "./feed-provider";

// ─── Notification bell, drawer and toasts ───
// The bell sits next to the Cadence logo and shows the unseen count. It
// opens a drawer over the current page with one section per category, each
// paged on its own. Notifications that arrive live get a toast whose "View"
// opens the drawer; a burst collapses into one summary toast after 3.

const KIND_ICONS: Record<
  NotificationKind,
  React.ComponentType<{ className?: string }>
> = {
  [NotificationKind.RefundRequested]: Receipt,
  [NotificationKind.RefundApproved]: CheckCircle2,
  [NotificationKind.RefundDeclined]: XCircle,
  [NotificationKind.Enrollment]: UserPlus,
  [NotificationKind.SeatClaimed]: Ticket,
  [NotificationKind.CommentReply]: Reply,
  [NotificationKind.LessonComment]: MessageSquare,
  [NotificationKind.FirstRating]: Star,
};

/** Sonner updates the toast with this id instead of stacking new ones. */
const BURST_TOAST_ID = "notification-burst";

function KindIcon({
  kind,
  className,
}: {
  kind: NotificationKind | null;
  className?: string;
}) {
  const Icon = kind ? KIND_ICONS[kind] : MessageSquare;
  return <Icon className={className} />;
}

function Sentence({ notification }: { notification: FeedRow }) {
  return (
    <>
      <span className="font-semibold">{notification.actorName}</span>{" "}
      {notification.text}
    </>
  );
}

/** The bell and its drawer. Renders nothing when Knock isn't configured. */
export function NotificationBell() {
  const feed = useNotificationFeed();
  const [open, setOpen] = useState(false);

  // Read inside the toast's "View", which outlives the render it came from.
  const feedRef = useRef(feed);
  feedRef.current = feed;

  const onArrival = feed?.onArrival;
  useEffect(() => {
    if (!onArrival) return;
    const burst = toastBurst();
    const view = { label: "View", onClick: () => openDrawer() };
    return onArrival((notifications) => {
      for (const notification of notifications) {
        const next = burst.next();
        if (next.kind === "single") {
          toast(<Sentence notification={notification} />, {
            description: notification.courseTitle ?? undefined,
            action: view,
          });
        } else {
          toast(
            `${next.more} more new notification${next.more === 1 ? "" : "s"}`,
            { id: BURST_TOAST_ID, action: view }
          );
        }
      }
    });
  }, [onArrival]);

  function openDrawer() {
    setOpen(true);
    const current = feedRef.current;
    if (current && current.unseen > 0) current.markAllSeen();
  }

  if (!feed) return null;

  const badge = badgeLabel(feed.unseen);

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
          <FeedSections feed={feed} onFollow={follow} />
        </div>
      </aside>
    </div>
  );
}

function FeedSections({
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

  const nonEmpty = feed.sections.filter((section) => section.total > 0);
  if (nonEmpty.length === 0) {
    return (
      <div className="px-5 py-16 text-center text-sm text-muted-foreground">
        You're all caught up
      </div>
    );
  }

  const now = new Date();
  return (
    <>
      {nonEmpty.map((section) => (
        <CategorySection
          key={section.category}
          section={section}
          now={now}
          onFollow={onFollow}
          onArchive={feed.archive}
          onLoadMore={() => feed.loadMore(section.category)}
        />
      ))}
    </>
  );
}

function CategorySection({
  section,
  now,
  onFollow,
  onArchive,
  onLoadMore,
}: {
  section: FeedSection;
  now: Date;
  onFollow: (notification: FeedRow) => void;
  onArchive: (id: string) => void;
  onLoadMore: () => void;
}) {
  const more = showMoreCount({
    total: section.total,
    shown: section.notifications.length,
  });

  return (
    <section aria-label={section.label} className="border-b">
      <h3 className="sticky top-0 flex items-center justify-between bg-muted/80 px-5 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur">
        {section.label}
        {section.unread > 0 && (
          <span
            title={`${section.unread} unread`}
            className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground"
          >
            {section.unread}
          </span>
        )}
      </h3>
      <ul>
        {section.notifications.map((notification) => (
          <li key={notification.id} className="group relative">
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
                    notification.read ? "text-muted-foreground" : "font-medium"
                  )}
                >
                  <Sentence notification={notification} />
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
              onClick={() => onArchive(notification.id)}
              className="absolute right-4 top-3 rounded p-1 text-muted-foreground opacity-0 hover:bg-background focus:opacity-100 group-hover:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {section.hasMore && more > 0 && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full px-5 py-2 text-left text-xs font-medium text-primary hover:bg-muted"
        >
          Show {more} more
        </button>
      )}
    </section>
  );
}
