import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Knock } from "@knocklabs/node";
import type {
  NotificationTransport,
  OutgoingNotification,
} from "~/lib/notification-sender.server";

// ─── Notification transports ───
// Knock delivers every Notification when KNOCK_API_KEY is set. Without one
// (a fresh clone, tests) each is written to .outbox/notifications/ as JSON.

/** Cadence's keys only work on Knock's EU region; the SDK defaults to the US. */
export const KNOCK_EU_HOST = "https://api.eu.knock.app";

/** Knock's API host: KNOCK_BASE_URL when set, else the EU region. */
export function knockHost(env: { KNOCK_BASE_URL?: string } = process.env) {
  return env.KNOCK_BASE_URL || KNOCK_EU_HOST;
}

/** How long one send may take. The outbox does the retrying, not the SDK. */
export const SEND_TIMEOUT_MS = 5_000;

export type KnockTrigger = {
  workflowKey: string;
  body: Parameters<Knock["workflows"]["trigger"]>[1];
  options: { idempotencyKey: string };
};

/**
 * The Knock trigger for a Notification: its kind's workflow, the recipient
 * and actor by Cadence user id and display name (which also creates or
 * updates them in Knock), and the row's id as the Idempotency-Key, so a
 * retried send never reaches the Feed twice.
 */
export function toKnockTrigger(
  notification: OutgoingNotification
): KnockTrigger {
  return {
    workflowKey: notification.kind,
    body: {
      recipients: [
        {
          id: String(notification.recipient.id),
          name: notification.recipient.name,
        },
      ],
      actor: {
        id: String(notification.actor.id),
        name: notification.actor.name,
      },
      data: { ...notification.data },
    },
    options: { idempotencyKey: notification.id },
  };
}

export function knockNotificationTransport(
  knock: Knock
): NotificationTransport {
  return {
    async send(notification) {
      const { workflowKey, body, options } = toKnockTrigger(notification);
      await knock.workflows.trigger(workflowKey, body, options);
    },
  };
}

export function fileNotificationTransport(
  directory: string
): NotificationTransport {
  return {
    async send(notification) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, `${notification.id}.json`),
        JSON.stringify(notification, null, 2)
      );
    },
  };
}

/**
 * A Knock client that makes each call once and gives up after 5 s, so a slow
 * or down Knock can't hold up a sending pass. The outbox does the retrying.
 */
export function createKnockClient(apiKey: string, baseURL: string): Knock {
  return new Knock({
    apiKey,
    baseURL,
    timeout: SEND_TIMEOUT_MS,
    maxRetries: 0,
  });
}

export function defaultNotificationTransport(): NotificationTransport {
  const apiKey = process.env.KNOCK_API_KEY;
  if (!apiKey) return fileNotificationTransport(".outbox/notifications");

  return knockNotificationTransport(createKnockClient(apiKey, knockHost()));
}
