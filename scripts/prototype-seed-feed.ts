// PROTOTYPE, throwaway: seeds Knock (Development) with v1 catalogue
// Notifications for a handful of DevUI users, so the Notification Feed
// prototype has realistic Feeds. Re-runnable: archives what it seeded before.
//
//   npx tsx scripts/prototype-seed-feed.ts

import { Knock } from "@knocklabs/node";

process.loadEnvFile(".env");
const knock = new Knock();
const WORKFLOW = process.env.KNOCK_PROTOTYPE_WORKFLOW ?? "prototype-feed";
const CHANNEL = process.env.KNOCK_FEED_CHANNEL_ID!;

type Seed = {
  to: [number, string];
  kind: string;
  category: string;
  actor: string;
  text: string; // follows the actor's name
  excerpt?: string;
  course: string;
  url: string;
};

const TS = "Introduction to TypeScript";
const REST = "Building REST APIs with Node.js";
const DS = "Design Systems with Tailwind";

// Oldest first: Knock orders the Feed newest first.
const seeds: Seed[] = [
  // Platform Admin
  { to: [1, "Alex Rivera"], kind: "refund_requested", category: "refunds", actor: "Liam Thompson", text: "asked for a refund of $49.00", excerpt: "The pace was too fast for me, I couldn't keep up after module 2.", course: REST, url: "/admin/refunds" },
  { to: [1, "Alex Rivera"], kind: "refund_requested", category: "refunds", actor: "Bossy McBossface", text: "asked for a refund of a Team Licence (5 seats, $245.00)", excerpt: "Our team moved to a different stack.", course: DS, url: "/admin/refunds" },
  // Instructor: Sarah Chen
  { to: [2, "Sarah Chen"], kind: "enrollment", category: "enrollments", actor: "Marta Novak", text: "enrolled", course: TS, url: "/instructor/1/students" },
  { to: [2, "Sarah Chen"], kind: "lesson_comment", category: "comments", actor: "Olivia Martinez", text: "commented on Function Types", excerpt: "Why does this fail to infer? I expected `T` to come out as `string`…", course: TS, url: "/courses/introduction-to-typescript/lessons/8" },
  { to: [2, "Sarah Chen"], kind: "enrollment", category: "enrollments", actor: "Anika Bose", text: "enrolled", course: DS, url: "/instructor/3/students" },
  { to: [2, "Sarah Chen"], kind: "first_rating", category: "ratings", actor: "Lucas Moreau", text: "gave your course its first rating: ★★★★☆", course: DS, url: "/instructor/3" },
  { to: [2, "Sarah Chen"], kind: "lesson_comment", category: "comments", actor: "Sophia Davis", text: "commented on Arrays and Tuples", excerpt: "Is there a reason to prefer `interface` over `type` here, or is it taste?", course: TS, url: "/courses/introduction-to-typescript/lessons/5" },
  { to: [2, "Sarah Chen"], kind: "enrollment", category: "enrollments", actor: "Caleb Ncube", text: "enrolled", course: DS, url: "/instructor/3/students" },
  // Instructor: Marcus Johnson
  { to: [3, "Marcus Johnson"], kind: "enrollment", category: "enrollments", actor: "Liam Thompson", text: "enrolled", course: REST, url: "/instructor/2/students" },
  { to: [3, "Marcus Johnson"], kind: "lesson_comment", category: "comments", actor: "Olivia Martinez", text: "commented on What is a REST API?", excerpt: "Do the exercises hit a real API, or is everything mocked?", course: REST, url: "/courses/building-rest-apis-with-nodejs/lessons/20" },
  // Students
  { to: [5, "Emma Wilson"], kind: "refund_declined", category: "refunds", actor: "Alex Rivera", text: "declined your Refund Request", excerpt: "You've completed most of the course. You can raise a new request if something changes.", course: REST, url: "/courses/building-rest-apis-with-nodejs" },
  { to: [5, "Emma Wilson"], kind: "comment_reply", category: "comments", actor: "Sarah Chen", text: "replied to your comment on Your First TypeScript Program", excerpt: "That usually means TypeScript is installed locally but not on your PATH. Try `npx tsc`.", course: TS, url: "/courses/introduction-to-typescript/lessons/3" },
  { to: [6, "James Park"], kind: "refund_approved", category: "refunds", actor: "Alex Rivera", text: "approved your Refund Request. $39.00 is on its way back to you", course: DS, url: "/dashboard" },
  { to: [6, "James Park"], kind: "comment_reply", category: "comments", actor: "Emma Wilson", text: "replied to your comment on Primitive Types", excerpt: "I think it only affects the null checks, but I'd like a second opinion.", course: TS, url: "/courses/introduction-to-typescript/lessons/4" },
  { to: [6, "James Park"], kind: "comment_reply", category: "comments", actor: "Sarah Chen", text: "replied to your comment on What is TypeScript?", excerpt: "Most of it. If you've written JSDoc types you already understand the core idea.", course: TS, url: "/courses/introduction-to-typescript/lessons/1" },
  // Team Admin (pretend: Bossy McBossface)
  { to: [10, "Bossy McBossface"], kind: "seat_claimed", category: "enrollments", actor: "Ava Nakamura", text: "claimed a seat. 4 Unclaimed Seats left", course: DS, url: "/team" },
  { to: [10, "Bossy McBossface"], kind: "seat_claimed", category: "enrollments", actor: "Noah Blackwood", text: "claimed a seat. 3 Unclaimed Seats left", course: DS, url: "/team" },

  // ── Second batch: fuller Feeds ──
  { to: [1, "Alex Rivera"], kind: "refund_requested", category: "refunds", actor: "Ethan Okafor", text: "asked for a refund of $59.00", excerpt: "I bought the wrong course by mistake.", course: TS, url: "/admin/refunds" },
  { to: [1, "Alex Rivera"], kind: "refund_requested", category: "refunds", actor: "Mia Lindqvist", text: "asked for a refund of $39.00", excerpt: "The videos don't play on my work laptop.", course: DS, url: "/admin/refunds" },
  { to: [1, "Alex Rivera"], kind: "refund_requested", category: "refunds", actor: "Omar Rahman", text: "asked for a refund of $49.00", excerpt: "Too basic for me, I already knew most of it.", course: REST, url: "/admin/refunds" },
  { to: [2, "Sarah Chen"], kind: "enrollment", category: "enrollments", actor: "Zara Haddad", text: "enrolled", course: TS, url: "/instructor/1/students" },
  { to: [2, "Sarah Chen"], kind: "enrollment", category: "enrollments", actor: "Felix Andersen", text: "enrolled", course: TS, url: "/instructor/1/students" },
  { to: [2, "Sarah Chen"], kind: "lesson_comment", category: "comments", actor: "James Park", text: "commented on Primitive Types", excerpt: "Does strict mode change anything about how this example behaves?", course: TS, url: "/courses/introduction-to-typescript/lessons/4" },
  { to: [2, "Sarah Chen"], kind: "enrollment", category: "enrollments", actor: "Nina Kowalski", text: "enrolled", course: DS, url: "/instructor/3/students" },
  { to: [2, "Sarah Chen"], kind: "lesson_comment", category: "comments", actor: "Emma Wilson", text: "commented on Your First TypeScript Program", excerpt: "I'm getting `tsc: command not found` when I run the compile step.", course: TS, url: "/courses/introduction-to-typescript/lessons/3" },
  { to: [3, "Marcus Johnson"], kind: "enrollment", category: "enrollments", actor: "Dmitri Volkov", text: "enrolled", course: REST, url: "/instructor/2/students" },
  { to: [3, "Marcus Johnson"], kind: "first_rating", category: "ratings", actor: "Liam Thompson", text: "gave your course its first rating: ★★★★★", course: REST, url: "/instructor/2" },
  { to: [3, "Marcus Johnson"], kind: "enrollment", category: "enrollments", actor: "Priya Raghavan", text: "enrolled", course: REST, url: "/instructor/2/students" },
  { to: [3, "Marcus Johnson"], kind: "lesson_comment", category: "comments", actor: "Tomas Silva", text: "commented on Routing and Handlers", excerpt: "Should validation live in the handler or in a middleware?", course: REST, url: "/courses/building-rest-apis-with-nodejs/lessons/21" },
  { to: [3, "Marcus Johnson"], kind: "enrollment", category: "enrollments", actor: "Hana Kim", text: "enrolled", course: REST, url: "/instructor/2/students" },
  { to: [5, "Emma Wilson"], kind: "comment_reply", category: "comments", actor: "James Park", text: "replied to your comment on Your First TypeScript Program", excerpt: "Same thing happened to me, `npx tsc` fixed it.", course: TS, url: "/courses/introduction-to-typescript/lessons/3" },
  { to: [5, "Emma Wilson"], kind: "refund_approved", category: "refunds", actor: "Alex Rivera", text: "approved your Refund Request. $39.00 is on its way back to you", course: DS, url: "/dashboard" },
  { to: [6, "James Park"], kind: "comment_reply", category: "comments", actor: "Sophia Davis", text: "replied to your comment on Primitive Types", excerpt: "Strict mode mainly adds null checks, Sarah covers it in module 2.", course: TS, url: "/courses/introduction-to-typescript/lessons/4" },
  { to: [10, "Bossy McBossface"], kind: "seat_claimed", category: "enrollments", actor: "Isla Fernandes", text: "claimed a seat. 2 Unclaimed Seats left", course: DS, url: "/team" },
  { to: [10, "Bossy McBossface"], kind: "seat_claimed", category: "enrollments", actor: "Ethan Okafor", text: "claimed a seat. 1 Unclaimed Seat left", course: DS, url: "/team" },
  { to: [10, "Bossy McBossface"], kind: "refund_declined", category: "refunds", actor: "Alex Rivera", text: "declined your Refund Request for a Team Licence", excerpt: "Seats have already been claimed, so the licence can't be refunded in full.", course: DS, url: "/team" },
];

async function feedIds(userId: string) {
  const ids: string[] = [];
  for await (const item of knock.users.feeds.listItems(userId, CHANNEL, { page_size: 50 })) {
    ids.push(item.id);
  }
  return ids;
}

const recipients = [...new Map(seeds.map((s) => [s.to[0], s.to[1]])).entries()];

for (const [id] of recipients) {
  const ids = await feedIds(String(id));
  if (ids.length) await knock.messages.batch.archive({ message_ids: ids });
  console.log(`archived ${ids.length} old item(s) for user ${id}`);
}

for (const s of seeds) {
  await knock.workflows.trigger(WORKFLOW, {
    recipients: [{ id: String(s.to[0]), name: s.to[1] }],
    data: {
      kind: s.kind,
      category: s.category,
      actor_name: s.actor,
      text: s.text,
      excerpt: s.excerpt ?? null,
      course_title: s.course,
      url: s.url,
      body: `**${s.actor}** ${s.text}${s.excerpt ? `: "${s.excerpt}"` : ""} (${s.course})`,
    },
  });
  await new Promise((r) => setTimeout(r, 400)); // keep the order stable
}
console.log(`triggered ${seeds.length} Notifications`);

// Give some Feeds history: Sarah has seen everything and read the older half.
await new Promise((r) => setTimeout(r, 3000));
const sarah = await feedIds("2");
if (sarah.length) {
  await knock.messages.batch.markAsSeen({ message_ids: sarah });
  await knock.messages.batch.markAsRead({ message_ids: sarah.slice(Math.ceil(sarah.length / 2)) });
}
console.log(`Sarah: ${sarah.length} seen, ${Math.floor(sarah.length / 2)} read`);
