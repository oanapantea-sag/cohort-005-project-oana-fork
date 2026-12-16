// PROTOTYPE, throwaway: floods Emma Wilson's Feed with 100 Notifications to
// see how the side drawer copes. Adds to whatever she already has.
//
//   npx tsx scripts/prototype-seed-emma-100.ts

import { Knock } from "@knocklabs/node";

process.loadEnvFile(".env");
const knock = new Knock();
const WORKFLOW = process.env.KNOCK_PROTOTYPE_WORKFLOW ?? "prototype-feed";

const repliers = ["Sarah Chen", "James Park", "Olivia Martinez", "Sophia Davis", "Liam Thompson", "Ava Nakamura", "Noah Blackwood", "Isla Fernandes", "Ethan Okafor", "Mia Lindqvist"];
const lessons: [string, string, number][] = [
  ["What is TypeScript?", "introduction-to-typescript", 1],
  ["Installing and Configuring TypeScript", "introduction-to-typescript", 2],
  ["Your First TypeScript Program", "introduction-to-typescript", 3],
  ["Primitive Types", "introduction-to-typescript", 4],
  ["Arrays and Tuples", "introduction-to-typescript", 5],
  ["Function Types", "introduction-to-typescript", 8],
];
const excerpts = [
  "Good question, I had the same issue.",
  "Try restarting the TS server in your editor.",
  "This is covered again in module 3.",
  "I think the answer is in the docs for `strict`.",
  "Thanks, that cleared it up for me too!",
  "You can also use a type guard here.",
  "Not sure, but `unknown` might be safer than `any`.",
  "Same, the video skips that step.",
];

const seeds = Array.from({ length: 100 }, (_, i) => {
  if (i % 12 === 11) {
    const approved = i % 24 === 23;
    return {
      kind: approved ? "refund_approved" : "refund_declined",
      category: "refunds",
      actor: "Alex Rivera",
      text: approved ? "approved your Refund Request. $39.00 is on its way back to you" : "declined your Refund Request",
      excerpt: approved ? null : "You've completed most of the course.",
      course: "Design Systems with Tailwind",
      url: "/dashboard",
    };
  }
  const [lesson, slug, id] = lessons[i % lessons.length];
  return {
    kind: "comment_reply",
    category: "comments",
    actor: repliers[i % repliers.length],
    text: `replied to your comment on ${lesson}`,
    excerpt: excerpts[i % excerpts.length],
    course: "Introduction to TypeScript",
    url: `/courses/${slug}/lessons/${id}`,
  };
});

let done = 0;
for (const s of seeds) {
  await knock.workflows.trigger(WORKFLOW, {
    recipients: [{ id: "5", name: "Emma Wilson" }],
    data: {
      kind: s.kind,
      category: s.category,
      actor_name: s.actor,
      text: s.text,
      excerpt: s.excerpt,
      course_title: s.course,
      url: s.url,
      body: `**${s.actor}** ${s.text} (${s.course})`,
    },
  });
  done += 1;
  if (done % 25 === 0) console.log(`${done}/100`);
  await new Promise((r) => setTimeout(r, 120));
}
