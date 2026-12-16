// ─── Notification Feed (shared with the browser) ───
// Shapes and small rules the Feed provider and drawer use. No Knock client
// and no secrets here, so it is safe in the client bundle.

import type { FeedItem } from "@knocklabs/client";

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

/** One Notification as the drawer shows it. */
export type FeedRow = {
  id: string;
  kind: string;
  actorName: string;
  /** Follows the actor's name: "<actor> <text>". */
  text: string;
  excerpt: string | null;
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
    url: textOf(data, "url"),
    read: item.read_at !== null,
    insertedAt: item.inserted_at,
  };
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
