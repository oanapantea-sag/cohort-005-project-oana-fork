import type { Db, Tx } from "~/db";
import { notificationOutbox, NotificationKind } from "~/db/schema";

// ─── Notifications ───
// Queueing a Notification: an action writes it to the outbox in the same
// transaction as the event that causes it, and the sending loop
// (notification-sender.server.ts) later delivers it. See docs/adr/0014.

type Queryable = Db | Tx;

export type NotificationCategory =
  | "refunds"
  | "enrollments"
  | "comments"
  | "ratings";

/** Each kind's category. Mirrors the category on its Knock workflow. */
export const NOTIFICATION_CATEGORIES: Record<
  NotificationKind,
  NotificationCategory
> = {
  [NotificationKind.RefundRequested]: "refunds",
  [NotificationKind.RefundApproved]: "refunds",
  [NotificationKind.RefundDeclined]: "refunds",
  [NotificationKind.Enrollment]: "enrollments",
  [NotificationKind.SeatClaimed]: "enrollments",
  [NotificationKind.CommentReply]: "comments",
  [NotificationKind.LessonComment]: "comments",
  [NotificationKind.FirstRating]: "ratings",
};

/** One Notification for one recipient, with its Feed data. */
export type NotificationToQueue = {
  kind: NotificationKind;
  /** Derived from the event, e.g. `refund_decided:<refundId>`. */
  eventKey: string;
  recipientId: number;
  actorId: number;
  actorName: string;
  /** Follows the actor's name in the Feed: "<actor> <text>". */
  text: string;
  excerpt?: string | null;
  courseTitle: string;
  /** Where clicking the Notification takes the recipient. */
  url: string;
};

/**
 * Writes Notifications to the outbox, one row each. Call it inside the
 * transaction that writes the event, so the two commit or roll back together.
 *
 * - A Notification whose recipient is its actor is skipped: nobody is told
 *   about their own action.
 * - An event key already in the outbox is skipped, so an event can't be
 *   queued twice.
 */
export function queueNotifications(
  tx: Queryable,
  notifications: NotificationToQueue[],
  now: Date
): void {
  const rows = notifications
    .filter((notification) => notification.recipientId !== notification.actorId)
    .map((notification) => ({
      kind: notification.kind,
      eventKey: notification.eventKey,
      recipientId: notification.recipientId,
      actorId: notification.actorId,
      category: NOTIFICATION_CATEGORIES[notification.kind],
      actorName: notification.actorName,
      text: notification.text,
      excerpt: notification.excerpt ?? null,
      courseTitle: notification.courseTitle,
      url: notification.url,
      nextAttemptAt: now.toISOString(),
      createdAt: now.toISOString(),
    }));

  if (rows.length === 0) return;

  tx.insert(notificationOutbox)
    .values(rows)
    .onConflictDoNothing({ target: notificationOutbox.eventKey })
    .run();
}
