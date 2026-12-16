import { NotificationKind } from "~/db/schema";

// ─── Notification kinds and categories ───
// The one source for which category each kind of Notification belongs to.
// Shared by the server (queueing) and the browser (drawer sections), so no
// secrets and nothing server-only here.

export type NotificationCategory =
  "refunds" | "enrollments" | "comments" | "ratings";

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

/** The drawer's sections, in order: one per category. */
export const FEED_CATEGORIES: readonly {
  category: NotificationCategory;
  label: string;
}[] = [
  { category: "refunds", label: "Refunds" },
  { category: "enrollments", label: "Enrollments and seats" },
  { category: "comments", label: "Comments" },
  { category: "ratings", label: "Ratings" },
];

const KINDS: readonly string[] = Object.values(NotificationKind);

/** Narrows loosely typed data (e.g. from Knock) to a known kind. */
export function isNotificationKind(value: unknown): value is NotificationKind {
  return typeof value === "string" && KINDS.includes(value);
}
