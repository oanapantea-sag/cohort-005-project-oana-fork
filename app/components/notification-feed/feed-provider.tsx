import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import KnockClient, {
  type Feed,
  type FeedEventPayload,
  type FeedItem,
} from "@knocklabs/client";
import {
  feedCategoriesOf,
  fetchFreshUserToken,
  SECTION_PAGE_SIZE,
  toFeedRow,
  type FeedConfig,
  type FeedRow,
} from "~/lib/notification-feed";
import {
  FEED_CATEGORIES,
  type NotificationCategory,
} from "~/lib/notification-kinds";

// ─── Notification Feed provider ───
// Owns one Knock browser client for the signed-in user and exposes their
// Notification Feed to the bell, the drawer and the toasts. When the user
// changes (the DevUI switcher), the client is torn down and a new one built,
// and the state is reset, so nothing from the previous user carries over.
//
// The client holds one main Feed and one Feed per category:
// - The main Feed gives the badge and the overall unread count, and is the
//   only one listening for new Notifications (one socket).
// - Each category Feed is filtered by workflow category and paged by 5, so
//   each drawer section has exact counts and loads more on its own.
// Knock's bulk updates ignore the category filter, so "Mark all as read"
// goes through the main Feed; and category Feeds don't hear the socket, so
// a new Notification makes its category Feed fetch what's new.

// Only for counts and the realtime cursor; a burst between two socket
// events arrives in one fetch of up to this many.
const MAIN_PAGE_SIZE = 50;

export type FeedSection = {
  category: NotificationCategory;
  label: string;
  /** Newest first, archived Notifications excluded. */
  notifications: FeedRow[];
  unread: number;
  total: number;
  hasMore: boolean;
};

type ArrivalListener = (notifications: FeedRow[]) => void;

export type FeedState = {
  /** False until Knock has answered the first fetch of every Feed. */
  ready: boolean;
  unread: number;
  unseen: number;
  /** One per category, in drawer order. */
  sections: FeedSection[];
  markRead: (id: string) => void;
  archive: (id: string) => void;
  markAllSeen: () => void;
  markAllRead: () => void;
  loadMore: (category: NotificationCategory) => void;
  /** Hears each batch of Notifications that arrives live. Returns unsubscribe. */
  onArrival: (listener: ArrivalListener) => () => void;
};

type MainCounts = { unread: number; unseen: number };

type Snapshot = {
  main: MainCounts | null;
  sections: Partial<Record<NotificationCategory, FeedSection>>;
};

const nothingYet: Snapshot = { main: null, sections: {} };

const FeedContext = createContext<FeedState | null>(null);

/** The signed-in user's Feed, or null when Knock isn't configured. */
export function useNotificationFeed(): FeedState | null {
  return useContext(FeedContext);
}

type Feeds = {
  main: Feed;
  byCategory: Map<NotificationCategory, Feed>;
};

export function NotificationFeedProvider({
  config,
  children,
}: {
  config: FeedConfig | null;
  children: React.ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>(nothingYet);
  const feedsRef = useRef<Feeds | null>(null);
  const listenersRef = useRef(new Set<ArrivalListener>());

  // The client starts with the token the loader signed. Before it expires,
  // Knock asks for a freshly signed one from the server (an idle tab never
  // re-runs the loader), without rebuilding the client, which would drop the
  // live connection.
  const tokenRef = useRef(config?.userToken);
  tokenRef.current = config?.userToken;

  const publicKey = config?.publicKey;
  const host = config?.host;
  const channelId = config?.channelId;
  const userId = config?.userId;

  useEffect(() => {
    if (!publicKey || !host || !channelId || !userId) return;

    const client = new KnockClient(publicKey, { host });
    client.authenticate(userId, tokenRef.current, {
      // Cadence's sender identifies users when it triggers; nothing to add.
      identificationStrategy: "skip",
      onUserTokenExpiring: () =>
        fetchFreshUserToken(userId).catch(() => undefined),
    });

    const main = client.feeds.initialize(channelId, {
      archived: "exclude",
      page_size: MAIN_PAGE_SIZE,
    });
    const byCategory = new Map<NotificationCategory, Feed>();
    for (const { category } of FEED_CATEGORIES) {
      byCategory.set(
        category,
        client.feeds.initialize(channelId, {
          archived: "exclude",
          page_size: SECTION_PAGE_SIZE,
          workflow_categories: [category],
        })
      );
    }
    feedsRef.current = { main, byCategory };

    const unsubscribers: (() => void)[] = [];

    unsubscribers.push(
      main.store.subscribe((state) => {
        // Knock's store starts empty and loading; wait for the first answer.
        if (state.loading && state.items.length === 0) return;
        setSnapshot((previous) => ({
          ...previous,
          main: {
            unread: state.metadata.unread_count,
            unseen: state.metadata.unseen_count,
          },
        }));
      })
    );

    for (const { category, label } of FEED_CATEGORIES) {
      const feed = byCategory.get(category);
      if (!feed) continue;
      unsubscribers.push(
        feed.store.subscribe((state) => {
          if (state.loading && state.items.length === 0) return;
          setSnapshot((previous) => ({
            ...previous,
            sections: {
              ...previous.sections,
              [category]: {
                category,
                label,
                notifications: state.items.map(toFeedRow),
                unread: state.metadata.unread_count,
                total: state.metadata.total_count,
                hasMore: state.pageInfo.after !== null,
              },
            },
          }));
        })
      );
    }

    function onRealtime({ items }: FeedEventPayload) {
      if (items.length === 0) return;
      const arrivedIn = new Set(items.flatMap(feedCategoriesOf));
      for (const category of arrivedIn) {
        const feed = byCategory.get(category);
        if (!feed) continue;
        // Fetch only what's newer than the section's newest, so pages the
        // user already loaded with "Show more" stay where they are.
        const newest = feed.store.getState().items[0];
        void feed.fetch(newest ? { before: newest.__cursor } : {});
      }
      const notifications = items.map(toFeedRow);
      for (const listener of listenersRef.current) listener(notifications);
    }
    main.on("items.received.realtime", onRealtime);
    main.listenForUpdates();

    void main.fetch();
    for (const feed of byCategory.values()) void feed.fetch();

    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
      main.off("items.received.realtime", onRealtime);
      main.teardown();
      for (const feed of byCategory.values()) feed.teardown();
      client.teardown();
      feedsRef.current = null;
      setSnapshot(nothingYet);
    };
  }, [publicKey, host, channelId, userId]);

  const onArrival = useCallback((listener: ArrivalListener) => {
    const listeners = listenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (!config) return <>{children}</>;

  /**
   * Runs a per-Notification change through the category Feed that holds it,
   * so its section updates at once, then refreshes the main Feed's counts.
   */
  function withItem(
    id: string,
    change: (feed: Feed, item: FeedItem) => Promise<unknown>
  ) {
    const feeds = feedsRef.current;
    if (!feeds) return;
    for (const feed of feeds.byCategory.values()) {
      const item = feed.store.getState().items.find((each) => each.id === id);
      if (item) {
        void change(feed, item).then(() => feeds.main.fetch());
        return;
      }
    }
  }

  function markAllRead() {
    const feeds = feedsRef.current;
    if (!feeds) return;
    // Marks the whole channel, whatever Feed it is called on.
    void feeds.main.markAllAsRead();
    // Show it in every section without refetching, so loaded pages stay.
    const readAt = new Date().toISOString();
    for (const feed of feeds.byCategory.values()) {
      const state = feed.store.getState();
      const unreadIds = state.items
        .filter((item) => item.read_at === null)
        .map((item) => item.id);
      state.setItemAttrs(unreadIds, { read_at: readAt });
      state.setMetadata({ ...state.metadata, unread_count: 0 });
    }
  }

  const sections = FEED_CATEGORIES.flatMap(({ category }) => {
    const section = snapshot.sections[category];
    return section ? [section] : [];
  });

  const value: FeedState = {
    ready:
      snapshot.main !== null && sections.length === FEED_CATEGORIES.length,
    unread: snapshot.main?.unread ?? 0,
    unseen: snapshot.main?.unseen ?? 0,
    sections,
    markRead: (id) => withItem(id, (feed, item) => feed.markAsRead(item)),
    archive: (id) => withItem(id, (feed, item) => feed.markAsArchived(item)),
    markAllSeen: () => void feedsRef.current?.main.markAllAsSeen(),
    markAllRead,
    loadMore: (category) =>
      void feedsRef.current?.byCategory.get(category)?.fetchNextPage(),
    onArrival,
  };

  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>;
}
