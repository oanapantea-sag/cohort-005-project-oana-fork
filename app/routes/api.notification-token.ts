import { data } from "react-router";
import type { Route } from "./+types/api.notification-token";
import { feedConfigFor } from "~/lib/notification-feed.server";
import { getCurrentUserId } from "~/lib/session";

// A freshly signed Knock user token for the signed-in user. The Feed provider
// asks for one shortly before its current token expires, so an idle tab keeps
// its Notification Feed (see fetchFreshUserToken in notification-feed.ts).
export async function loader({ request }: Route.LoaderArgs) {
  const currentUserId = await getCurrentUserId(request);
  if (!currentUserId) {
    throw data("Select a user from the DevUI panel", { status: 401 });
  }

  const config = await feedConfigFor(currentUserId);
  if (!config) {
    throw data("Notifications are not configured", { status: 404 });
  }

  return { userId: config.userId, userToken: config.userToken };
}
