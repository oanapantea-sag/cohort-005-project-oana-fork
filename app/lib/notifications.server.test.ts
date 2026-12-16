import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { NotificationKind, NotificationStatus } from "~/db/schema";
import {
  queueNotifications,
  type NotificationToQueue,
} from "./notifications.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date("2026-10-06T12:00:00.000Z");

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function approval(
  overrides: Partial<NotificationToQueue> = {}
): NotificationToQueue {
  return {
    kind: NotificationKind.RefundApproved,
    eventKey: "refund_decided:1",
    recipientId: base.user.id,
    actorId: base.instructor.id,
    actorName: "Test Instructor",
    text: "approved your Refund Request. $79.00 is on its way back to you",
    courseTitle: "Test Course",
    url: "/settings",
    ...overrides,
  };
}

function outbox() {
  return db.select().from(schema.notificationOutbox).all();
}

describe("queueing Notifications", () => {
  it("writes a pending row with the Feed data and its kind's category", () => {
    db.transaction((tx) => queueNotifications(tx, [approval()], NOW));

    const [row] = outbox();
    expect(row).toMatchObject({
      kind: "refund_approved",
      eventKey: "refund_decided:1",
      recipientId: base.user.id,
      actorId: base.instructor.id,
      category: "refunds",
      actorName: "Test Instructor",
      text: "approved your Refund Request. $79.00 is on its way back to you",
      excerpt: null,
      courseTitle: "Test Course",
      url: "/settings",
      status: NotificationStatus.Pending,
      attempts: 0,
      nextAttemptAt: NOW.toISOString(),
      createdAt: NOW.toISOString(),
      sentAt: null,
    });
    expect(row.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
  });

  it("skips a recipient who is also the actor", () => {
    db.transaction((tx) =>
      queueNotifications(tx, [approval({ actorId: base.user.id })], NOW)
    );

    expect(outbox()).toEqual([]);
  });

  it("leaves no row when the event's transaction rolls back", () => {
    expect(() =>
      db.transaction((tx) => {
        queueNotifications(tx, [approval()], NOW);
        tx.rollback();
      })
    ).toThrow();

    expect(outbox()).toEqual([]);
  });

  it("queues the same event only once", () => {
    db.transaction((tx) => queueNotifications(tx, [approval()], NOW));
    db.transaction((tx) =>
      queueNotifications(
        tx,
        [approval({ kind: NotificationKind.RefundDeclined, text: "declined" })],
        NOW
      )
    );

    const rows = outbox();
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("refund_approved");
  });
});
