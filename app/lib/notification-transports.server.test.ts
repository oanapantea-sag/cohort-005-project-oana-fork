import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NotificationKind } from "~/db/schema";
import type { OutgoingNotification } from "./notification-sender.server";
import {
  fileNotificationTransport,
  toKnockTrigger,
} from "./notification-transports.server";

const declined: OutgoingNotification = {
  id: "0b6b7e2e-4f8c-4c1e-9a55-1d2f3e4a5b6c",
  kind: NotificationKind.RefundDeclined,
  recipient: { id: 5, name: "Emma Wilson" },
  actor: { id: 1, name: "Alex Rivera" },
  data: {
    kind: NotificationKind.RefundDeclined,
    category: "refunds",
    actor_name: "Alex Rivera",
    text: "declined your Refund Request",
    excerpt: "You've completed most of the course.",
    course_title: "Building REST APIs with Node.js",
    url: "/settings",
  },
};

describe("the Knock trigger for a Notification", () => {
  it("triggers the kind's workflow for the recipient, keyed by the row's id", () => {
    expect(toKnockTrigger(declined)).toEqual({
      workflowKey: "refund_declined",
      body: {
        recipients: [{ id: "5", name: "Emma Wilson" }],
        actor: { id: "1", name: "Alex Rivera" },
        data: {
          kind: "refund_declined",
          category: "refunds",
          actor_name: "Alex Rivera",
          text: "declined your Refund Request",
          excerpt: "You've completed most of the course.",
          course_title: "Building REST APIs with Node.js",
          url: "/settings",
        },
      },
      options: { idempotencyKey: "0b6b7e2e-4f8c-4c1e-9a55-1d2f3e4a5b6c" },
    });
  });
});

describe("the file transport", () => {
  it("writes the Notification as JSON, one file per row", async () => {
    const directory = mkdtempSync(join(tmpdir(), "notifications-"));
    const transport = fileNotificationTransport(directory);

    await transport.send(declined);
    await transport.send(declined);

    const files = readdirSync(directory);
    expect(files).toEqual([`${declined.id}.json`]);
    expect(
      JSON.parse(readFileSync(join(directory, files[0]), "utf8"))
    ).toEqual(declined);
  });
});
