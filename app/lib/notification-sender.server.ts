import { and, asc, eq, lte } from "drizzle-orm";
import type { Db } from "~/db";
import {
  notificationOutbox,
  users,
  NotificationKind,
  NotificationStatus,
} from "~/db/schema";
import type { NotificationCategory } from "~/lib/notification-kinds";

// ─── Sending Notifications ───
// Delivers the outbox (docs/adr/0014). Only the transport knows which vendor
// receives a Notification; everything here speaks Cadence.

type OutboxRow = typeof notificationOutbox.$inferSelect;

export type Person = { id: number; name: string };

/** The Feed data every Notification carries, in the vendor's field names. */
export type NotificationData = {
  kind: NotificationKind;
  category: NotificationCategory;
  actor_name: string;
  text: string;
  excerpt: string | null;
  course_title: string;
  url: string;
};

/** A Notification on its way out, with people named as they are now. */
export type OutgoingNotification = {
  /** The outbox row's UUID. The same on every retry, so a vendor can de-duplicate. */
  id: string;
  kind: NotificationKind;
  recipient: Person;
  actor: Person;
  data: NotificationData;
};

export interface NotificationTransport {
  /** Resolves once delivered. Throws to have the Notification retried. */
  send(notification: OutgoingNotification): Promise<void>;
}

// ─── One pass over the outbox ───

function nameOf(db: Db, userId: number): string {
  const user = db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  return user?.name ?? "Someone";
}

export function toOutgoingNotification(
  db: Db,
  row: OutboxRow
): OutgoingNotification {
  return {
    id: row.id,
    kind: row.kind,
    recipient: { id: row.recipientId, name: nameOf(db, row.recipientId) },
    actor: { id: row.actorId, name: nameOf(db, row.actorId) },
    data: {
      kind: row.kind,
      category: row.category,
      actor_name: row.actorName,
      text: row.text,
      excerpt: row.excerpt,
      course_title: row.courseTitle,
      url: row.url,
    },
  };
}

function markSent(db: Db, row: OutboxRow, now: Date) {
  db.update(notificationOutbox)
    .set({
      status: NotificationStatus.Sent,
      attempts: row.attempts + 1,
      sentAt: now.toISOString(),
      lastError: null,
    })
    .where(eq(notificationOutbox.id, row.id))
    .run();
}

// ─── Retrying ───

/** After this many failed attempts a row is marked failed and kept. */
export const MAX_ATTEMPTS = 10;

const FIRST_RETRY_MS = 30_000;
const LONGEST_RETRY_MS = 60 * 60 * 1000;

/** 30 s after the first failure, doubling each time, capped at 1 h. */
function retryDelayMs(failedAttempts: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** (failedAttempts - 1), LONGEST_RETRY_MS);
}

/**
 * A failed attempt. The row stays pending until the backoff has passed, then
 * the next pass retries it. After the last attempt it is marked failed, logged
 * and kept.
 */
function recordFailure(db: Db, row: OutboxRow, error: unknown, now: Date) {
  const attempts = row.attempts + 1;
  const lastError = error instanceof Error ? error.message : String(error);
  const givingUp = attempts >= MAX_ATTEMPTS;

  db.update(notificationOutbox)
    .set({
      attempts,
      lastError,
      ...(givingUp
        ? { status: NotificationStatus.Failed }
        : {
            nextAttemptAt: new Date(
              now.getTime() + retryDelayMs(attempts)
            ).toISOString(),
          }),
    })
    .where(eq(notificationOutbox.id, row.id))
    .run();

  if (givingUp) {
    console.error(
      `[notifications] gave up sending after ${attempts} attempts`,
      { kind: row.kind, recipientId: row.recipientId, lastError }
    );
  }
}

/**
 * Sends every pending Notification that is due, oldest first, one at a time.
 * A failure is recorded on its row and does not stop the rest.
 */
export async function sendPendingNotifications(
  db: Db,
  transport: NotificationTransport,
  now: Date
): Promise<void> {
  const due = db
    .select()
    .from(notificationOutbox)
    .where(
      and(
        eq(notificationOutbox.status, NotificationStatus.Pending),
        lte(notificationOutbox.nextAttemptAt, now.toISOString())
      )
    )
    .orderBy(asc(notificationOutbox.createdAt))
    .all();

  for (const row of due) {
    try {
      await transport.send(toOutgoingNotification(db, row));
      markSent(db, row, now);
    } catch (error) {
      recordFailure(db, row, error, now);
    }
  }
}

// ─── The loop ───

export const SWEEP_INTERVAL_MS = 30_000;

export type NotificationLoop = {
  /** Sends once now, then sweeps every 30 s. */
  start(): void;
  stop(): void;
  /**
   * Asks for a pass soon. Never runs two passes at once: a nudge during a
   * pass queues one more pass after it. Resolves when the pass that covers
   * this nudge has finished. Callers in actions should not await it.
   */
  nudge(): Promise<void>;
};

export function createNotificationLoop(
  db: Db,
  transport: NotificationTransport
): NotificationLoop {
  let running: Promise<void> | null = null;
  let followUp: Promise<void> | null = null;
  let sweep: ReturnType<typeof setInterval> | undefined;

  async function pass() {
    try {
      await sendPendingNotifications(db, transport, new Date());
    } catch (error) {
      console.error("[notifications] sending pass failed", error);
    }
  }

  function nudge(): Promise<void> {
    if (!running) {
      running = pass().finally(() => {
        running = null;
      });
      return running;
    }
    // A pass is under way and may have missed rows queued since it began.
    followUp ??= running.then(() => {
      followUp = null;
      return nudge();
    });
    return followUp;
  }

  return {
    start() {
      if (sweep) return;
      void nudge();
      sweep = setInterval(() => void nudge(), SWEEP_INTERVAL_MS);
    },
    stop() {
      clearInterval(sweep);
      sweep = undefined;
    },
    nudge,
  };
}
