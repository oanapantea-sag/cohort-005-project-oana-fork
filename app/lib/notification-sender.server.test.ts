import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { NotificationKind, NotificationStatus } from "~/db/schema";
import { queueNotifications } from "./notifications.server";
import {
  createNotificationLoop,
  sendPendingNotifications,
  type NotificationTransport,
  type OutgoingNotification,
} from "./notification-sender.server";

type TestDb = ReturnType<typeof createTestDb>;

const QUEUED_AT = new Date("2026-10-06T12:00:00.000Z");
const LATER = new Date("2026-10-06T12:00:05.000Z");

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function queueApproval(refundId = 1) {
  db.transaction((tx) =>
    queueNotifications(
      tx,
      [
        {
          kind: NotificationKind.RefundApproved,
          eventKey: `refund_decided:${refundId}`,
          recipientId: base.user.id,
          actorId: base.instructor.id,
          actorName: "Test Instructor",
          text: "approved your Refund Request. $79.00 is on its way back to you",
          courseTitle: "Test Course",
          url: "/settings",
        },
      ],
      QUEUED_AT
    )
  );
}

function outbox() {
  return db.select().from(schema.notificationOutbox).all();
}

/** Records what it is asked to send, and fails while `failing` is set. */
function fakeTransport() {
  const sent: OutgoingNotification[] = [];
  const transport: NotificationTransport & {
    sent: OutgoingNotification[];
    failing: string | null;
  } = {
    sent,
    failing: null,
    async send(notification) {
      if (transport.failing) throw new Error(transport.failing);
      sent.push(notification);
    },
  };
  return transport;
}

describe("sending pending Notifications", () => {
  it("sends each pending row and marks it sent", async () => {
    queueApproval();
    const transport = fakeTransport();

    await sendPendingNotifications(db, transport, LATER);

    const [row] = outbox();
    expect(transport.sent).toEqual([
      {
        id: row.id,
        kind: NotificationKind.RefundApproved,
        recipient: { id: base.user.id, name: "Test User" },
        actor: { id: base.instructor.id, name: "Test Instructor" },
        data: {
          kind: "refund_approved",
          category: "refunds",
          actor_name: "Test Instructor",
          text: "approved your Refund Request. $79.00 is on its way back to you",
          excerpt: null,
          course_title: "Test Course",
          url: "/settings",
        },
      },
    ]);
    expect(row).toMatchObject({
      status: NotificationStatus.Sent,
      attempts: 1,
      sentAt: LATER.toISOString(),
      lastError: null,
    });
  });

  it("does not send a row twice", async () => {
    queueApproval();
    const transport = fakeTransport();

    await sendPendingNotifications(db, transport, LATER);
    await sendPendingNotifications(db, transport, LATER);

    expect(transport.sent).toHaveLength(1);
  });

  it("names people as they are when it sends", async () => {
    queueApproval();
    db.update(schema.users)
      .set({ name: "Renamed User" })
      .where(eq(schema.users.id, base.user.id))
      .run();
    const transport = fakeTransport();

    await sendPendingNotifications(db, transport, LATER);

    expect(transport.sent[0].recipient).toEqual({
      id: base.user.id,
      name: "Renamed User",
    });
  });

  it("keeps a failed row pending with its error, and retries it 30 s later", async () => {
    queueApproval();
    const transport = fakeTransport();
    transport.failing = "Knock is down";

    await sendPendingNotifications(db, transport, LATER);

    expect(outbox()[0]).toMatchObject({
      status: NotificationStatus.Pending,
      attempts: 1,
      lastError: "Knock is down",
      sentAt: null,
    });

    transport.failing = null;
    await sendPendingNotifications(
      db,
      transport,
      new Date(LATER.getTime() + 29_999)
    );
    expect(transport.sent).toHaveLength(0);

    await sendPendingNotifications(
      db,
      transport,
      new Date(LATER.getTime() + 30_000)
    );

    const [row] = outbox();
    expect(transport.sent.map((sent) => sent.id)).toEqual([row.id]);
    expect(row).toMatchObject({ status: NotificationStatus.Sent, attempts: 2 });
  });

  it("one failure does not stop the others being sent", async () => {
    queueApproval(1);
    queueApproval(2);
    const transport = fakeTransport();
    const realSend = transport.send;
    let calls = 0;
    transport.send = async (notification) => {
      calls += 1;
      if (calls === 1) throw new Error("Timed out");
      return realSend(notification);
    };

    await sendPendingNotifications(db, transport, LATER);

    expect(
      outbox()
        .map((row) => row.status)
        .sort()
    ).toEqual([NotificationStatus.Pending, NotificationStatus.Sent]);
  });
});

describe("the sending loop", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(LATER);
  });
  afterEach(() => vi.useRealTimers());

  it("sends rows left pending at start", async () => {
    queueApproval();
    const transport = fakeTransport();
    const loop = createNotificationLoop(db, transport);

    loop.start();
    await vi.advanceTimersByTimeAsync(0);
    loop.stop();

    expect(transport.sent).toHaveLength(1);
  });

  it("sends when nudged", async () => {
    const transport = fakeTransport();
    const loop = createNotificationLoop(db, transport);
    loop.start();
    await vi.advanceTimersByTimeAsync(0);

    queueApproval();
    await loop.nudge();
    loop.stop();

    expect(transport.sent).toHaveLength(1);
  });

  it("sweeps every 30 seconds", async () => {
    const transport = fakeTransport();
    transport.failing = "Knock is down";
    queueApproval();
    const loop = createNotificationLoop(db, transport);
    loop.start();
    await vi.advanceTimersByTimeAsync(0);

    transport.failing = null;
    await vi.advanceTimersByTimeAsync(29_999);
    expect(transport.sent).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    loop.stop();
    expect(transport.sent).toHaveLength(1);
  });

  it("runs one send at a time, and catches up on nudges that arrive meanwhile", async () => {
    let inFlight = 0;
    let mostInFlight = 0;
    const sent: string[] = [];
    const slowTransport: NotificationTransport = {
      async send(notification) {
        inFlight += 1;
        mostInFlight = Math.max(mostInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 100));
        sent.push(notification.id);
        inFlight -= 1;
      },
    };
    const loop = createNotificationLoop(db, slowTransport);

    queueApproval(1);
    const first = loop.nudge();
    queueApproval(2);
    const second = loop.nudge();
    await vi.advanceTimersByTimeAsync(1_000);
    await Promise.all([first, second]);

    expect(mostInFlight).toBe(1);
    expect(sent).toHaveLength(2);
  });
});

describe("sending while Knock is down", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(LATER);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Fails every send, noting when each attempt was made and with which id. */
  function downTransport() {
    const attempts: { secondsIn: number; id: string }[] = [];
    const transport: NotificationTransport = {
      async send(notification) {
        attempts.push({
          secondsIn: (Date.now() - LATER.getTime()) / 1000,
          id: notification.id,
        });
        throw new Error("connect ECONNREFUSED");
      },
    };
    return { transport, attempts };
  }

  const HOUR_MS = 60 * 60 * 1000;

  it("retries a failed row after 30 s, 1 min, 2 min, 4 min and so on, capped at 1 h", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    queueApproval();
    const { transport, attempts } = downTransport();
    const loop = createNotificationLoop(db, transport);

    loop.start();
    await vi.advanceTimersByTimeAsync(5 * HOUR_MS);
    loop.stop();

    const minute = 60;
    expect(attempts.map((attempt) => attempt.secondsIn)).toEqual([
      0,
      30,
      30 + 1 * minute,
      30 + 3 * minute,
      30 + 7 * minute,
      30 + 15 * minute,
      30 + 31 * minute,
      30 + 63 * minute,
      30 + 123 * minute,
      30 + 183 * minute,
    ]);
  });

  it("marks a row failed and logs it after 10 failed attempts, then stops retrying", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    queueApproval();
    const { transport, attempts } = downTransport();
    const loop = createNotificationLoop(db, transport);

    loop.start();
    await vi.advanceTimersByTimeAsync(5 * HOUR_MS);

    expect(outbox()[0]).toMatchObject({
      status: NotificationStatus.Failed,
      attempts: 10,
      lastError: "connect ECONNREFUSED",
      sentAt: null,
    });
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]).toContainEqual({
      kind: NotificationKind.RefundApproved,
      recipientId: base.user.id,
      lastError: "connect ECONNREFUSED",
    });

    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);
    loop.stop();
    expect(attempts).toHaveLength(10);
  });

  it("sends the row's UUID on every retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    queueApproval();
    const { transport, attempts } = downTransport();
    const loop = createNotificationLoop(db, transport);

    loop.start();
    await vi.advanceTimersByTimeAsync(5 * HOUR_MS);
    loop.stop();

    const [row] = outbox();
    expect(new Set(attempts.map((attempt) => attempt.id))).toEqual(
      new Set([row.id])
    );
  });

  it("an action's nudge settles quietly while Knock is unreachable", async () => {
    const { transport } = downTransport();
    const loop = createNotificationLoop(db, transport);

    queueApproval();
    await expect(loop.nudge()).resolves.toBeUndefined();

    expect(outbox()[0]).toMatchObject({
      status: NotificationStatus.Pending,
      attempts: 1,
    });
  });

  it("a failing row does not hold up a newer one once Knock is back", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    queueApproval(1);
    const transport = fakeTransport();
    transport.failing = "Knock is down";
    const loop = createNotificationLoop(db, transport);
    loop.start();
    await vi.advanceTimersByTimeAsync(0);

    transport.failing = null;
    queueApproval(2);
    await loop.nudge();
    loop.stop();

    expect(transport.sent).toHaveLength(1);
    expect(outbox().map((row) => row.status).sort()).toEqual([
      NotificationStatus.Pending,
      NotificationStatus.Sent,
    ]);
  });
});
