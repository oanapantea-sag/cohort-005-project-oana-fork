import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NotificationKind } from "~/db/schema";
import type { OutgoingNotification } from "./notification-sender.server";
import {
  createKnockClient,
  fileNotificationTransport,
  knockNotificationTransport,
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

describe("the Knock transport", () => {
  type Received = { path: string; idempotencyKey: string | undefined };
  let server: Server;
  let received: Received[];
  let baseURL: string;

  beforeEach(async () => {
    received = [];
    server = createServer((request, response) => {
      received.push({
        path: request.url ?? "",
        idempotencyKey: request.headers["idempotency-key"]?.toString(),
      });
      response.writeHead(503, { "content-type": "application/json" });
      response.end(JSON.stringify({ message: "Service Unavailable" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No port");
    baseURL = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("tries Knock once per send, keyed by the row's id, and leaves retrying to the outbox", async () => {
    const transport = knockNotificationTransport(
      createKnockClient("sk_test", baseURL)
    );

    await expect(transport.send(declined)).rejects.toThrow();

    expect(received).toEqual([
      {
        path: "/v1/workflows/refund_declined/trigger",
        idempotencyKey: declined.id,
      },
    ]);
  });

  it("gives up on a call to Knock after 5 seconds", () => {
    expect(createKnockClient("sk_test", baseURL).timeout).toBe(5_000);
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
