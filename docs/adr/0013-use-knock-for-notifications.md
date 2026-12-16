# Use Knock for Notifications

Cadence delivers Notifications through Knock, a hosted vendor, in its EU region. We build the Notification Feed UI ourselves on Knock's headless feed API. Knock was the only vendor that met every requirement on its free tier: 10K messages a month, mandatory signed user tokens (RS256, signed by our server for whoever is in the session), per-category × per-channel preferences, and a headless feed with unread/unseen counts and real-time updates. A prototype against the real EU API confirmed all four of the criteria we had set for dropping it.

## Considered Options

- **Courier.** The runner-up and the fallback: scoped JWTs, topic × channel preferences, and pay-as-you-go pricing at $0.005 per send, which is cheaper than Knock at moderate volume. Like Knock, it needs FCM or OneSignal for web push.
- **MagicBell.** Native web push, but its free tier is only 1K deliveries a month, and the next tier is $249/mo.
- **Novu Cloud.** The cheapest paid tier, but its feed auth is a static HMAC with no expiry, and its preferences have no categories.
- **SuprSend.** Native web push, but vendor-stored and category preferences are only on paid plans.
- **Self-hosting, or building our own delivery.** Ruled out: we only want a hosted vendor.

## Consequences

- **EU region, fixed for good.** Knock's region is chosen at sign-up and can't be changed. Every SDK and client must be pointed at `https://api.eu.knock.app` (`KNOCK_BASE_URL` on the server, the `host` option in the browser), because the SDKs default to the US host.
- **Every recipient must exist in Knock** before a trigger can reach them. Cadence users have to be synced (identified) with Knock.
- **Triggers must not break the user's action.** The Node SDK throws when Knock is unreachable, and with its default 60 s timeout and 2 retries, a hung call could block a request for minutes. Triggers need a short timeout or need to run after the response, and every trigger needs an idempotency key derived from its domain event.
- **Preferences hang off workflow categories,** so each Notification is its own Knock workflow, carrying its category.
- **Web push would need Firebase Cloud Messaging,** because Knock has no first-party web push.
- **Paid tier.** Past 10K messages a month, the next plan is $250/mo.
