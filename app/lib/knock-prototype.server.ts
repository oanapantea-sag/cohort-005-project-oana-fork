// PROTOTYPE, throwaway. Wayfinder ticket "Does Knock hold up in a Cadence
// prototype?". Lives on the prototype/knock-integration branch only.

import { Knock, signUserToken } from "@knocklabs/node";

// The app doesn't load .env into process.env; Node can (it never overrides
// variables that are already set).
try {
  process.loadEnvFile(".env");
} catch {}

// Reads KNOCK_API_KEY and KNOCK_BASE_URL (EU host) from the environment.
export const knock = new Knock();

export const WORKFLOW = process.env.KNOCK_PROTOTYPE_WORKFLOW ?? "prototype-feed";

export type FeedConfig = {
  publicKey: string;
  host: string;
  channelId: string;
  userId: string;
  userToken: string;
};

export async function feedConfigFor(cadenceUserId: number): Promise<FeedConfig> {
  const userId = String(cadenceUserId);
  return {
    publicKey: process.env.KNOCK_PUBLIC_API_KEY!,
    host: process.env.KNOCK_BASE_URL ?? "https://api.knock.app",
    channelId: process.env.KNOCK_FEED_CHANNEL_ID!,
    userId,
    // Reads KNOCK_SIGNING_KEY. One hour, the SDK default.
    userToken: await signUserToken(userId, { expiresInSeconds: 3600 }),
  };
}

// The v1 catalogue, with the category each Notification would carry in
// production (one workflow per Notification). In this prototype they all go
// through the single prototype-feed workflow, whose only category is
// "comments", so muting "comments" mutes every kind here.
export const CATALOGUE = {
  refund_requested: { category: "refunds", label: "Refund Request raised", to: "Every Platform Admin" },
  refund_approved: { category: "refunds", label: "Refund Request approved", to: "The buyer" },
  refund_declined: { category: "refunds", label: "Refund Request declined", to: "The buyer" },
  enrollment: { category: "enrollments", label: "Enrollment gained", to: "The course's Instructor" },
  seat_claimed: { category: "enrollments", label: "Seat claimed", to: "The Team Admin" },
  comment_reply: { category: "comments", label: "Reply to a comment", to: "The parent comment's author" },
  lesson_comment: { category: "comments", label: "New top-level comment on a lesson", to: "The course's Instructor" },
  first_rating: { category: "ratings", label: "First rating of a course", to: "The course's Instructor" },
} as const;

export type Kind = keyof typeof CATALOGUE;

export function sampleData(kind: Kind, actorName: string) {
  const samples: Record<Kind, { body: string; url: string }> = {
    refund_requested: { body: `**${actorName}** asked for a refund on Introduction to TypeScript ($49): "The pace was too fast for me."`, url: "/admin/refunds" },
    refund_approved: { body: "Your Refund Request for Introduction to TypeScript was approved. A full refund is on its way.", url: "/dashboard" },
    refund_declined: { body: "Your Refund Request for Introduction to TypeScript was declined: \"You've completed most of the course.\"", url: "/dashboard" },
    enrollment: { body: `**${actorName}** enrolled in Introduction to TypeScript.`, url: "/instructor" },
    seat_claimed: { body: `**${actorName}** claimed a seat for Introduction to TypeScript. 4 Unclaimed Seats left.`, url: "/team" },
    comment_reply: { body: `**${actorName}** replied to your comment on "Your First TypeScript Program": "That usually means TypeScript is installed locally…"`, url: "/courses/introduction-to-typescript/lessons/3" },
    lesson_comment: { body: `**${actorName}** commented on "Function Types": "Why does this fail to infer?…"`, url: "/courses/introduction-to-typescript/lessons/8" },
    first_rating: { body: `**${actorName}** gave Design Systems with Tailwind its first rating: ★★★★☆`, url: "/instructor" },
  };
  return { kind, category: CATALOGUE[kind].category, ...samples[kind] };
}
