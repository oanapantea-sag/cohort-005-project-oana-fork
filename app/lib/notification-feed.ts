// ─── Notification Feed (shared with the browser) ───
// Shapes and small rules the Feed provider and drawer use. No Knock client
// and no secrets here, so it is safe in the client bundle.

import type { FeedItem } from "@knocklabs/client";
import { z } from "zod";
import type { NotificationCategory } from "~/lib/notifications.server";

/** Returned by the app layout's loader; see notification-feed.server.ts. */
export type FeedConfig = {
  publicKey: string;
  host: string;
  channelId: string;
  /** The Cadence user id, as Knock knows it. */
  userId: string;
  /** RS256 token signed for `userId`, valid for one hour. */
  userToken: string;
};

/** Answers with a freshly signed user token for the signed-in user. */
export const USER_TOKEN_PATH = "/api/notification-token";

const freshTokenSchema = z.object({
  userId: z.string(),
  userToken: z.string(),
});

/**
 * Fetches a newly signed user token, for Knock to swap in before the current
 * one expires. Undefined when the server refuses or the session has moved to
 * another user, so Knock keeps the old token rather than reading someone
 * else's Feed.
 */
export async function fetchFreshUserToken(
  userId: string,
  fetchToken: (url: string) => Promise<Response> = fetch
): Promise<string | undefined> {
  const response = await fetchToken(USER_TOKEN_PATH);
  if (!response.ok) return undefined;
  const parsed = freshTokenSchema.safeParse(await response.json());
  if (!parsed.success || parsed.data.userId !== userId) return undefined;
  return parsed.data.userToken;
}

/** One Notification as the drawer shows it. */
export type FeedRow = {
  id: string;
  kind: string;
  actorName: string;
  /** Follows the actor's name: "<actor> <text>". */
  text: string;
  excerpt: string | null;
  courseTitle: string | null;
  /** Where clicking the Notification goes; null if it has none. */
  url: string | null;
  read: boolean;
  insertedAt: string;
};

function textOf(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" ? value : null;
}

/**
 * Reads a Knock Feed item into a drawer row. Knock types its data loosely,
 * so each field is checked rather than trusted. Field names match the data
 * the sender triggers with (notification-sender.server.ts).
 */
export function toFeedRow(item: FeedItem): FeedRow {
  const data: Record<string, unknown> = item.data ?? {};
  return {
    id: item.id,
    kind: textOf(data, "kind") ?? "",
    actorName: textOf(data, "actor_name") ?? "",
    text: textOf(data, "text") ?? "",
    excerpt: textOf(data, "excerpt"),
    courseTitle: textOf(data, "course_title"),
    url: textOf(data, "url"),
    read: item.read_at !== null,
    insertedAt: item.inserted_at,
  };
}

/**
 * The drawer's sections, in order. Each is one Knock workflow category
 * (see NOTIFICATION_CATEGORIES in notifications.server.ts).
 */
export const FEED_CATEGORIES: readonly {
  category: NotificationCategory;
  label: string;
}[] = [
  { category: "refunds", label: "Refunds" },
  { category: "enrollments", label: "Enrollments and seats" },
  { category: "comments", label: "Comments" },
  { category: "ratings", label: "Ratings" },
];

/** Each section shows this many Notifications, then "Show N more". */
export const SECTION_PAGE_SIZE = 5;

/** The drawer sections a Feed item belongs to, from its workflow. */
export function feedCategoriesOf(item: FeedItem): NotificationCategory[] {
  const categories: readonly string[] = item.source.categories;
  return FEED_CATEGORIES.map(({ category }) => category).filter((category) =>
    categories.includes(category)
  );
}

/** How many a section's "Show N more" offers: the next page, or what's left. */
export function showMoreCount({
  total,
  shown,
}: {
  total: number;
  shown: number;
}): number {
  return Math.max(0, Math.min(SECTION_PAGE_SIZE, total - shown));
}

/** The bell's badge for an unseen count: none at 0, capped at "9+". */
export function badgeLabel(unseen: number): string | null {
  if (unseen <= 0) return null;
  return unseen > 9 ? "9+" : String(unseen);
}

/**
 * How long ago a Notification arrived, in the largest whole unit. A
 * timestamp a little ahead of the browser's clock reads as "just now".
 */
export function timeAgo(iso: string, now: Date): string {
  const seconds = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 60 * 60) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 24 * 60 * 60) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

/** What to show for one Notification that arrives live. */
export type BurstToast = { kind: "single" } | { kind: "summary"; more: number };

const BURST_LIMIT = 3;
const BURST_WINDOW_MS = 5_000;

/**
 * Keeps a burst of live Notifications from flooding the screen: the first 3
 * get a toast each, the rest collapse into one summary toast counting them.
 * A burst lasts a fixed 5 s from its first Notification; the next one after
 * that starts a new burst.
 */
export function toastBurst() {
  let count = 0;
  let startedAt = -Infinity;
  return {
    next(): BurstToast {
      const now = Date.now();
      if (now - startedAt >= BURST_WINDOW_MS) {
        count = 0;
        startedAt = now;
      }
      count += 1;
      return count <= BURST_LIMIT
        ? { kind: "single" }
        : { kind: "summary", more: count - BURST_LIMIT };
    },
  };
}
