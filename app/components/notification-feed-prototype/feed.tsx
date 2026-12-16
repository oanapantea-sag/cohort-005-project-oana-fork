// PROTOTYPE, throwaway: shared plumbing for the Notification Feed variants
// (wayfinder ticket "What does the Notification Feed look like in Cadence?").
// One Knock client for the whole app; the variants only differ in rendering.

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import KnockClient, { type Feed, type FeedItem } from "@knocklabs/client";
import {
  CheckCircle2,
  MessageSquare,
  Receipt,
  Reply,
  Star,
  Ticket,
  UserPlus,
  XCircle,
} from "lucide-react";

export type FeedConfig = {
  publicKey: string;
  host: string;
  channelId: string;
  userId: string;
  userToken: string;
};

export type NotificationData = {
  kind: string;
  category: string;
  actor_name?: string;
  text?: string;
  excerpt?: string | null;
  course_title?: string;
  url?: string;
  body?: string;
};

export type FeedGroup = {
  category: string;
  items: FeedItem<NotificationData>[];
  unread: number;
  total: number;
  hasMore: boolean;
  loadMore: () => void;
};

export type FeedState = {
  items: FeedItem<NotificationData>[];
  unread: number;
  unseen: number;
  ready: boolean;
  // One independently paged Feed per category (Variant E's drawer).
  groups: FeedGroup[];
  markRead: (item: FeedItem) => void;
  markUnread: (item: FeedItem) => void;
  archive: (item: FeedItem) => void;
  markAllSeen: () => void;
  markAllRead: () => void;
  onRealtime: (cb: (items: FeedItem<NotificationData>[]) => void) => () => void;
};

const noop = () => {};
const empty: FeedState = {
  items: [],
  unread: 0,
  unseen: 0,
  ready: false,
  groups: [],
  markRead: noop,
  markUnread: noop,
  archive: noop,
  markAllSeen: noop,
  markAllRead: noop,
  onRealtime: () => noop,
};

const FeedContext = createContext<FeedState>(empty);
export const useNotificationFeed = () => useContext(FeedContext);

const GROUP_PAGE_SIZE = 5;

type MainState = Pick<FeedState, "items" | "unread" | "unseen" | "ready">;
type GroupState = Omit<FeedGroup, "loadMore">;

export function NotificationFeedProvider({
  config,
  children,
}: {
  config: FeedConfig | null;
  children: React.ReactNode;
}) {
  const [main, setMain] = useState<MainState>(empty);
  const [groups, setGroups] = useState<Record<string, GroupState>>({});
  const mainRef = useRef<Feed | null>(null);
  const groupRefs = useRef<Record<string, Feed>>({});
  const listeners = useRef(new Set<(items: FeedItem<NotificationData>[]) => void>());
  const tokenRef = useRef(config?.userToken);
  tokenRef.current = config?.userToken;

  useEffect(() => {
    if (!config) return;
    const client = new KnockClient(config.publicKey, { host: config.host });
    client.authenticate({ id: config.userId }, tokenRef.current);

    // The main Feed: badge (unseen), total unread, realtime, other variants.
    const feed = client.feeds.initialize(config.channelId, { archived: "exclude", page_size: 30 });
    mainRef.current = feed;
    const unsubs = [
      feed.store.subscribe((s) =>
        setMain({
          items: s.items as FeedItem<NotificationData>[],
          unread: s.metadata.unread_count,
          unseen: s.metadata.unseen_count,
          ready: true,
        })
      ),
    ];

    // One small Feed per category. Production would filter on
    // workflow_categories; the single prototype workflow can't, so this
    // filters on the category in the trigger data instead.
    for (const category of Object.keys(CATEGORY_LABELS)) {
      const g = client.feeds.initialize(config.channelId, {
        archived: "exclude",
        page_size: GROUP_PAGE_SIZE,
        trigger_data: { category },
      });
      groupRefs.current[category] = g;
      unsubs.push(
        g.store.subscribe((s) =>
          setGroups((prev) => ({
            ...prev,
            [category]: {
              category,
              items: s.items as FeedItem<NotificationData>[],
              unread: s.metadata.unread_count,
              total: s.metadata.total_count,
              hasMore: !!s.pageInfo.after,
            },
          }))
        )
      );
      g.fetch();
    }

    feed.on("items.received.realtime", ((payload: { items: FeedItem<NotificationData>[] }) => {
      for (const c of new Set(payload.items.map((i) => i.data?.category))) {
        if (c && groupRefs.current[c]) groupRefs.current[c].fetch();
      }
      listeners.current.forEach((cb) => cb(payload.items));
    }) as never);
    feed.listenForUpdates();
    feed.fetch();

    return () => {
      unsubs.forEach((u) => u());
      Object.values(groupRefs.current).forEach((g) => g.teardown());
      groupRefs.current = {};
      feed.teardown();
      client.teardown();
      mainRef.current = null;
      setMain(empty);
      setGroups({});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config?.userId]);

  // Do a mutation through the Feed that holds the item (so its store updates
  // in place), then refresh the main Feed's counts.
  function onItem(item: FeedItem, op: (f: Feed, i: FeedItem) => Promise<unknown>) {
    const c = (item.data as NotificationData | null)?.category;
    const owner = (c && groupRefs.current[c]) || mainRef.current;
    if (!owner) return;
    void op(owner, item).then(() => mainRef.current?.fetch());
  }
  function onAll(op: (f: Feed) => Promise<unknown>) {
    const m = mainRef.current;
    if (!m) return;
    void op(m).then(() => Object.values(groupRefs.current).forEach((g) => g.fetch()));
  }

  const value: FeedState = {
    ...main,
    groups: Object.keys(CATEGORY_LABELS)
      .filter((c) => groups[c] && groups[c].total > 0)
      .map((c) => ({ ...groups[c], loadMore: () => void groupRefs.current[c]?.fetchNextPage() })),
    markRead: (item) => onItem(item, (f, i) => f.markAsRead(i)),
    markUnread: (item) => onItem(item, (f, i) => f.markAsUnread(i)),
    archive: (item) => onItem(item, (f, i) => f.markAsArchived(i)),
    markAllSeen: () => onAll((f) => f.markAllAsSeen()),
    markAllRead: () => onAll((f) => f.markAllAsRead()),
    onRealtime: (cb) => {
      listeners.current.add(cb);
      return () => listeners.current.delete(cb);
    },
  };
  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>;
}

// ─── Variant selection: ?variant= in the URL, remembered across navigation ───

export const VARIANTS = [
  { key: "A", name: "Bell popover" },
  { key: "B", name: "Notifications page" },
  { key: "C", name: "Side drawer" },
  { key: "D", name: "Bell + page" },
  { key: "E", name: "Bell + drawer" },
] as const;
export type VariantKey = (typeof VARIANTS)[number]["key"];

export function usePrototypeVariant(): VariantKey | null {
  const [params] = useSearchParams();
  const [variant, setVariant] = useState<VariantKey | null>(null);
  useEffect(() => {
    const fromUrl = params.get("variant") as VariantKey | null;
    const valid = VARIANTS.some((v) => v.key === fromUrl);
    const next = valid ? fromUrl! : ((localStorage.getItem("prototype-variant") as VariantKey | null) ?? "A");
    localStorage.setItem("prototype-variant", next);
    setVariant(next);
  }, [params]);
  return variant; // null until mounted: the feed is client-only anyway
}

// ─── Small shared bits (content, not layout) ───

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  refund_requested: Receipt,
  refund_approved: CheckCircle2,
  refund_declined: XCircle,
  enrollment: UserPlus,
  seat_claimed: Ticket,
  comment_reply: Reply,
  lesson_comment: MessageSquare,
  first_rating: Star,
};

export function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const Icon = icons[kind] ?? MessageSquare;
  return <Icon className={className} />;
}

export const CATEGORY_LABELS: Record<string, string> = {
  refunds: "Refunds",
  enrollments: "Enrollments and seats",
  comments: "Comments",
  ratings: "Ratings",
};

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function Sentence({ data }: { data: NotificationData | null }) {
  if (!data) return null;
  return (
    <>
      <span className="font-semibold">{data.actor_name}</span> {data.text}
    </>
  );
}
