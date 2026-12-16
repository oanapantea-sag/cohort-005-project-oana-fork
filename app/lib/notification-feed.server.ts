import { signUserToken } from "@knocklabs/node";
import { KNOCK_EU_HOST } from "~/lib/notification-transports.server";
import type { FeedConfig } from "~/lib/notification-feed";

// ─── Notification Feed configuration ───
// What the browser needs to read the signed-in user's Notification Feed
// straight from Knock. The user token is what stops one user reading
// another's Feed: Knock only accepts it for the user it was signed for.

/** How long a user token lasts. The app layout re-signs it on every load. */
export const USER_TOKEN_TTL_SECONDS = 60 * 60;

type FeedEnv = {
  KNOCK_PUBLIC_API_KEY?: string;
  KNOCK_FEED_CHANNEL_ID?: string;
  KNOCK_SIGNING_KEY?: string;
  KNOCK_BASE_URL?: string;
};

/**
 * The Feed configuration for a Cadence user, or null when Knock isn't
 * configured (then the bell isn't rendered).
 */
export async function feedConfigFor(
  userId: number,
  env: FeedEnv = process.env
): Promise<FeedConfig | null> {
  const publicKey = env.KNOCK_PUBLIC_API_KEY;
  const channelId = env.KNOCK_FEED_CHANNEL_ID;
  const signingKey = env.KNOCK_SIGNING_KEY;
  if (!publicKey || !channelId || !signingKey) return null;

  const knockUserId = String(userId);
  return {
    publicKey,
    host: env.KNOCK_BASE_URL || KNOCK_EU_HOST,
    channelId,
    userId: knockUserId,
    userToken: await signUserToken(knockUserId, {
      signingKey,
      expiresInSeconds: USER_TOKEN_TTL_SECONDS,
    }),
  };
}
