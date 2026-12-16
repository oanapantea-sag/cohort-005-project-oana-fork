import { createContext, useContext, useEffect, useRef, useState } from "react";
import KnockClient, { type Feed, type FeedItem } from "@knocklabs/client";
import {
  toFeedRow,
  type FeedConfig,
  type FeedRow,
} from "~/lib/notification-feed";

// ─── Notification Feed provider ───
// Owns one Knock browser client for the signed-in user and exposes their
// Notification Feed to the bell and the drawer. When the user changes (the
// DevUI switcher), the client is torn down and a new one built, and the
// state is reset, so nothing from the previous user carries over.

const PAGE_SIZE = 50;

export type FeedState = {
  /** False until Knock has answered the first fetch. */
  ready: boolean;
  /** Newest first, archived Notifications excluded. */
  notifications: FeedRow[];
  unread: number;
  unseen: number;
  markRead: (id: string) => void;
  archive: (id: string) => void;
  markAllSeen: () => void;
  markAllRead: () => void;
};

type Counts = Pick<FeedState, "ready" | "notifications" | "unread" | "unseen">;

const nothingYet: Counts = {
  ready: false,
  notifications: [],
  unread: 0,
  unseen: 0,
};

const FeedContext = createContext<FeedState | null>(null);

/** The signed-in user's Feed, or null when Knock isn't configured. */
export function useNotificationFeed(): FeedState | null {
  return useContext(FeedContext);
}

export function NotificationFeedProvider({
  config,
  children,
}: {
  config: FeedConfig | null;
  children: React.ReactNode;
}) {
  const [feedState, setFeedState] = useState<Counts>(nothingYet);
  const feedRef = useRef<Feed | null>(null);

  // The loader re-signs the token on every navigation. Keep the newest one
  // for Knock to pick up before the current one expires, without rebuilding
  // the client (which would drop the live connection).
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
      onUserTokenExpiring: async () => tokenRef.current,
    });

    const feed = client.feeds.initialize(channelId, {
      archived: "exclude",
      page_size: PAGE_SIZE,
    });
    feedRef.current = feed;

    const unsubscribe = feed.store.subscribe((state) => {
      // Knock's store starts empty and loading; wait for the first answer.
      if (state.loading && state.items.length === 0) return;
      setFeedState({
        ready: true,
        notifications: state.items.map(toFeedRow),
        unread: state.metadata.unread_count,
        unseen: state.metadata.unseen_count,
      });
    });
    feed.listenForUpdates();
    void feed.fetch();

    return () => {
      unsubscribe();
      feed.teardown();
      client.teardown();
      feedRef.current = null;
      setFeedState(nothingYet);
    };
  }, [publicKey, host, channelId, userId]);

  if (!config) return <>{children}</>;

  /** Runs a per-Notification change through the Feed that holds it. */
  function withItem(id: string, change: (feed: Feed, item: FeedItem) => void) {
    const feed = feedRef.current;
    const item = feed?.store.getState().items.find((each) => each.id === id);
    if (feed && item) change(feed, item);
  }

  const value: FeedState = {
    ...feedState,
    markRead: (id) => withItem(id, (feed, item) => void feed.markAsRead(item)),
    archive: (id) =>
      withItem(id, (feed, item) => void feed.markAsArchived(item)),
    markAllSeen: () => void feedRef.current?.markAllAsSeen(),
    markAllRead: () => void feedRef.current?.markAllAsRead(),
  };

  return <FeedContext.Provider value={value}>{children}</FeedContext.Provider>;
}
