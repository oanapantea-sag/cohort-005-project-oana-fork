import { db } from "~/db";
import {
  createNotificationLoop,
  type NotificationLoop,
} from "~/lib/notification-sender.server";
import { defaultNotificationTransport } from "~/lib/notification-transports.server";

// ─── The server's sending loop ───
// One per server process (docs/adr/0006). Kept on globalThis so a dev
// hot-reload that re-evaluates this module reuses the running loop instead of
// starting a second one.

const processGlobal = globalThis as typeof globalThis & {
  __cadenceNotificationLoop?: NotificationLoop;
};

/** Starts the loop if it isn't running yet. Called from entry.server. */
export function startNotificationLoop(): NotificationLoop {
  if (!processGlobal.__cadenceNotificationLoop) {
    const loop = createNotificationLoop(db, defaultNotificationTransport());
    loop.start();
    processGlobal.__cadenceNotificationLoop = loop;
  }
  return processGlobal.__cadenceNotificationLoop;
}

/**
 * Call after an action that queued Notifications has committed, so they
 * reach the Feed within a second instead of at the next sweep. Never waits
 * for the send.
 */
export function nudgeNotificationLoop(): void {
  void startNotificationLoop().nudge();
}
