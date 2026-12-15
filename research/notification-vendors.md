# Research: in-app notification vendors for Cadence

Ticket: #3 "Research notification vendors for Cadence" (part of map #2, "Wayfinder: In-app Notifications").
Researched on 2026-12-15. Prices and package versions are as of that date.

> **This is research, not the decision.** The human picks the vendor in the separate ticket "Choose the notification vendor" (#4). The ranking at the end follows the map's criteria in the map's order. It is a recommendation only.

## Context that shaped the research

- The map's ranking criteria, in order: (1) ready-made React inbox/bell component, (2) free tier, (3) open-source/self-host, (4) server-side Node SDK, (5) room to add email/push later. Other standing preferences: in-app only, the vendor holds the feed, choose from research without a trial sign-up, and live delivery without polling.
- **Cadence is on React Router `8.3.0`, not 7.** See `package.json`: `react-router`, `@react-router/node`, and `@react-router/serve` are all `8.3.0`. React is `^19.2.7`. `react-router.config.ts` has `ssr: true`. No vendor documents React Router 8 framework mode, so "RR7/SSR compatibility" below means "works in an SSR React 19 app". Treat that as unverified until someone tries it.
- Identity: the DevUI panel (`app/components/dev-ui.tsx`) switches between seeded users. Each vendor needs a stable recipient ID per Cadence user, and in production it also needs a server-signed token for that user. Getting both from the session in a loader is straightforward with every vendor below.

## Summary table

| | **Knock** | **Novu** | **Courier** | **SuprSend** | **MagicBell** |
|---|---|---|---|---|---|
| React inbox package | `@knocklabs/react` 0.15.1 (MIT) | `@novu/react` 3.22.0 | `@trycourier/courier-react` 9.3.7 (MIT) | `@suprsend/react` 1.6.0 (MIT) | `@magicbell/react` 1.14.0 |
| Bell + popover out of the box | Yes | Yes | Yes | Yes | Yes |
| React peer range | 17, 18, 19 | 18, 19 | >=18 | >=16.8 | not declared in npm metadata |
| SSR signal | `"use client"` at top of package entry; Next.js App Router example in repo; optional peers for `next` and `@tanstack/react-router` | Official **Remix** inbox quickstart (Remix is React Router framework mode's predecessor) | Next.js quickstart | None found | None found |
| Live delivery in component | WebSocket | Socket (`socket.io-client` / `partysocket` deps of `@novu/js`) | Real-time socket | Real-time socket | WebSocket (`reconnecting-websocket` dep) |
| Feed states | seen, read, archived (+ un-) | read/unread, archived, snooze (snooze is cloud-only) | read/unread, opened, archived | seen, read, interacted, archived, pinned | seen, read, archived |
| Free tier | 10,000 messages/mo, unlimited envs, Knock branding | 10K workflow runs/mo, **5 workflows**, 2 envs, 3 members, branding | 10,000 sends/mo (test env sends count too) | 10,000 notifications/mo, branding | **1,000 deliveries/mo**, 1 project |
| Open-source / self-host | No (client SDKs MIT only) | **Yes**: MIT Community Edition, Docker Compose | No | Enterprise-only self-host / BYOC | No (proprietary license even on SDK) |
| Node SDK | `@knocklabs/node` 1.43.0 | `@novu/api` 3.22.0 | `@trycourier/courier` 10.6.1 | `@suprsend/node-sdk` 1.15.1 | `magicbell-js` 2.0.1 |
| Email/push later | Yes, same workflow | Yes, same workflow | Yes, one send = all channels | Yes | Yes (but billed per channel delivery) |
| Dev/test story | Separate development env with its own keys; enhanced security optional outside prod | Dev + prod envs; "keyless" Inbox mode for local trial | Test env with its own keys; mock keys are paid-plan only | Sandbox/Staging/Production workspaces; Test Mode in Staging | Separate projects (only 1 on free) |

Package versions come from `npm view` on 2026-12-15.

---

## Knock

**(1) React inbox/bell.** `@knocklabs/react` ships `NotificationIconButton` (a bell with an unread/unseen badge), `NotificationFeedPopover`, and a full-page `NotificationFeed`. A required stylesheet is themeable with `--rnf-` CSS variables. [Overview](https://docs.knock.app/in-app-ui/react/overview), [Feed guide](https://docs.knock.app/in-app-ui/react/feed).
- SSR: the package entry (`packages/react/src/index.ts`) starts with `"use client"`. The repo has `nextjs-app-dir-example`, and `next` and `@tanstack/react-router` are *optional* peer dependencies, so the package targets SSR frameworks. [knocklabs/javascript](https://github.com/knocklabs/javascript). The `@knocklabs/client` README says the client stays idle and opens no websocket until a user is set, which suits SSR. **Unverified:** React Router 8 framework mode. No official example exists.
- Peer deps: React 17, 18, or 19 (npm metadata).

**(2) Free tier.** $0 for up to 10,000 messages/month, unlimited stored profiles, unlimited environments, unlimited workflows, pre-built components included. Knock branding is shown, and logs are kept 30 days. The next tier, Starter, is $250/mo. [Pricing](https://knock.app/pricing).

**(3) Open source/self-host.** No. Only the client SDKs (MIT) and the Node SDK (Apache-2.0) are open.

**(4) Node SDK.** `@knocklabs/node`: `client.workflows.trigger('key', { recipients: ['user-id'], data: {...} })`. The same package exports `signUserToken(userId)` for client auth. [knock-node README](https://github.com/knocklabs/knock-node).

**(5) Email/push.** Workflows are multi-channel, and the free tier lists "unlimited delivery channels". [Pricing](https://knock.app/pricing).

**Live delivery.** The feed updates over a WebSocket. Options can disconnect idle tabs and sync across tabs. A CSP may need Knock's socket hosts allowed. [Feed guide](https://docs.knock.app/in-app-ui/react/feed).

**Recipient identity and sync.** `KnockProvider` takes `user={{ id }}`. Recipients are your own IDs, so Cadence's `users.id` works. In production, turn on "enhanced security mode": the server signs an RS256 JWT (`sub` = user ID) with `signUserToken`, and the browser passes it as `userToken`. Without it, the public key "can act as any user". [Security & authentication](https://docs.knock.app/in-app-ui/security-and-authentication). Users can be identified inline when a workflow is triggered (see the Node README). Whether this exact behaviour is documented on a docs page was **not verified**.

**Read/unread/archive.** `markAsSeen` / `markAsRead` / `markAsArchived` and their inverses, with feed filters `all | unread | unseen`. [@knocklabs/client README](https://github.com/knocklabs/javascript/tree/main/packages/client).

**Local dev & tests.** A separate *development* environment has its own API keys and isolated data. Content is committed there and promoted to production. Enhanced security is only needed in production, which makes DevUI user switching easy in dev. [Environments](https://docs.knock.app/concepts/environments). No official fake or in-memory mode was found, so automated tests would stub the Node SDK at the module boundary.

## Novu

**(1) React inbox/bell.** `@novu/react` `<Inbox />` includes a Bell (unread count), a notification list, and a preferences view. It takes `applicationIdentifier`, a `tokenEndpoint` (server route that issues a subscriber token), and `routerPush` to hook into the app's router. [Inbox overview](https://docs.novu.co/platform/inbox/overview), [React quickstart](https://docs.novu.co/platform/quickstart/react).
- SSR: there is an official **Remix** quickstart. It renders `<Inbox />` in `root.tsx` and creates the token in an `action` route (`novu.subscribers.tokens.create({}, user.id)`). [Remix quickstart](https://docs.novu.co/platform/quickstart/remix.md). This is the closest match to Cadence's stack of any vendor. The page says nothing explicit about SSR or hydration (**unverified**). The UI is built with Solid.js inside `@novu/js` and mounted from React.
- Peer deps: React 18 or 19.

**(2) Free tier.** $0 for 10K workflow runs/month, **5 workflows**, 2 environments, 3 team members, a 24h activity feed, 30-day Inbox retention, and unlimited subscribers. No card needed. Pro is $30/mo (30K runs, 20 workflows). [Pricing](https://novu.co/pricing). **Watch out:** Cadence needs Notifications for 4 roles. If each Notification type is its own workflow, the 5-workflow cap could be hit on the free tier. Ticket "Choose the notification vendor" should check this against the Notification list.

**(3) Open source/self-host.** **Yes.** The repo [novuhq/novu](https://github.com/novuhq/novu) is MIT (`LICENSE-MIT`), with separate `LICENSE-ENTERPRISE` / `EE-PACKAGES-LICENSE` for enterprise code. A Community Edition Docker Compose setup is at `docker/community/`. Self-hosting needs API, Worker, WS, Dashboard, MongoDB, Redis, and S3-compatible storage. [Self-hosting overview](https://docs.novu.co/community/self-hosting-novu/overview). In the Community Edition, the Bell/Inbox/Notifications components and the preferences component are available. Snooze, branding removal, custom environments, and more than 2 environments are cloud-only. [Self-hosted vs Cloud](https://docs.novu.co/community/self-hosted-and-novu-cloud). The `<Inbox>` accepts `backendUrl` / `socketUrl` so it can point at a self-hosted instance ([@novu/react README](https://github.com/novuhq/novu/tree/next/packages/react)).

**(4) Node SDK.** `@novu/api`: `novu.trigger({ workflowId, to: 'SUBSCRIBER_ID', payload })`. [novu-ts README](https://github.com/novuhq/novu-ts). The older `@novu/node` (2.6.6) was last published 2025-12, so use `@novu/api`.

**(5) Email/push.** Multi-channel workflows (in-app, email, push, SMS, chat). Covered by the same workflow model.

**Live delivery.** The docs say the Inbox keeps the unread count live and syncs actions. `@novu/js` depends on `socket.io-client` and `partysocket` (npm metadata), and the README describes a `socketUrl`.

**Recipient identity and sync.** "Subscribers" are keyed by your ID. The current flow is a server-issued subscriber token from `tokenEndpoint`, which can also set profile fields (name, email, locale). Older docs used `subscriberId` + HMAC `subscriberHash`. Call `signOut()` / `signIn()` when the user changes without a reload, which matters for the DevUI switcher. [React quickstart](https://docs.novu.co/platform/quickstart/react).

**Read/unread/archive.** Read/unread and archived (the Inbox has an "Archived" status filter, per the README's localization keys) plus snooze (cloud-only). The exact docs page for actions was not found (a 404 at the guessed URL), so this is partly **unverified** against the docs.

**Local dev & tests.** Two environments (Development/Production) on free. "Keyless mode" renders `<Inbox />` with no config for local experimentation ([README](https://github.com/novuhq/novu/tree/next/packages/react)). Self-hosting the Community Edition via Docker is another option for a local/CI instance, though it is a heavy one (Mongo + Redis + workers). No official in-memory fake was found.

## Courier

**(1) React inbox/bell.** `@trycourier/courier-react` v9 (React 18+) ships Inbox, Toasts, and Preferences components. A web-components package (`@trycourier/courier-ui-inbox`) works for any framework. The older `@trycourier/react-inbox` packages are deprecated. [Inbox overview](https://www.courier.com/docs/platform/inbox/inbox-overview). A Next.js quickstart exists. No React Router / Remix guide was found, and SSR specifics are **unverified**.

**(2) Free tier.** The Developer plan is free up to 10,000 sends/month. A send is one template to one recipient, whatever the number of channels. **Test environment sends count toward the limit.** Adding a card moves the workspace to Business ($0.005/send). [Pricing](https://www.courier.com/pricing), [Billing](https://www.courier.com/docs/workspaces/billing). Inbox has no separate fee.

**(3) Open source/self-host.** No.

**(4) Node SDK.** `@trycourier/courier`: `client.send.message({ message: { to: { user_id }, content | template } })`. [courier-node README](https://github.com/trycourier/courier-node).

**(5) Email/push.** Core strength: one send can route to several channels. Reading an email can mark the matching inbox message read (needs open tracking).

**Live delivery.** A real-time socket once signed in. Read/opened/archived state syncs across devices. Messages are kept one year. [How the inbox behaves](https://www.courier.com/docs/in-app/how-the-inbox-behaves.md).

**Recipient identity and sync.** Your backend calls `POST /auth/issue-token` with scopes such as `user_id:<id> inbox:read:messages inbox:write:events` and returns the JWT. The client calls `signIn({ userId, jwt })`. No profile needs to exist first. The SDK doesn't refresh tokens. [Inbox authentication](https://www.courier.com/docs/platform/inbox/authentication).

**Read/unread/archive.** `readMessage` / `unreadMessage` / `archiveMessage` / `unarchiveMessage` via `useCourier`. [Build a custom inbox](https://www.courier.com/docs/in-app/build-a-custom-inbox).

**Local dev & tests.** Production + Test environments, each with its own keys and integrations, up to 20 custom environments. Courier Inbox works in Test with no setup. [Environments](https://www.courier.com/docs/workspaces/environments.md). "Mock" sends (status `SIMULATED`, no provider called) exist, but the docs list mock keys under Enterprise in one place and Business in another, so **not available on free** either way. [Message statuses](https://www.courier.com/docs/send/statuses), [Workspaces](https://www.courier.com/docs/workspaces/overview).

## SuprSend

**(1) React inbox/bell.** `@suprsend/react` has a drop-in `<Inbox />` popover with a bell and badge, plus a headless API. It shows a connection-status dot and banner and an optional "Archive all". [Inbox (React)](https://docs.suprsend.com/docs/inbox-react), [Popover feed](https://docs.suprsend.com/docs/react-in-app-feed). The package depends on `@emotion/react` and `react-markdown` 6. No SSR/Next.js guidance was found (**unverified**).

**(2) Free tier.** $0 for 10,000 notifications/month, after a 30-day all-features trial. SuprSend branding appears in the in-app feed. Requests over the limit still get processed, and sales then contacts you. Essentials is $100/mo. [Pricing](https://www.suprsend.com/pricing).

**(3) Open source/self-host.** Self-hosted and BYOC (beta) are **Enterprise-only**. The client SDKs are MIT.

**(4) Node SDK.** `@suprsend/node-sdk`: `supr_client.workflows.trigger(new WorkflowTriggerRequest({ workflow, recipients, data }))`. No prior user creation is needed. [suprsend-node-sdk README](https://github.com/suprsend/suprsend-node-sdk).

**(5) Email/push.** Multi-channel workflows.

**Live delivery.** A real-time socket. It disconnects after the tab has been hidden for 1 minute (configurable).

**Recipient identity and sync.** Users are keyed by `distinct_id`. The server signs an **ES256** JWT (`entity_type: subscriber`, `entity_id: distinct_id`) with a signing key, and the client passes it as `userToken`, with an optional `refreshUserToken`. The docs disagree on whether the React inbox still uses HMAC, so this is **inconsistent in the docs**. [Inbox quick start](https://docs.suprsend.com/docs/inbox-quick-start).

**Read/unread/archive.** seen, read, interacted, archived, and pinned. [Headless feed](https://docs.suprsend.com/docs/react-sdk-headless-feed).

**Local dev & tests.** Each account gets Sandbox, Staging, and Production workspaces with isolated users and credentials. **Test Mode** (Staging and custom workspaces only) sends only to designated internal testers, with an optional catch-all. [Workspaces](https://docs.suprsend.com/docs/workspaces). This is the most explicit test mode of the five.

## MagicBell

**(1) React inbox/bell.** `@magicbell/react` has `FloatingInbox` (a bell trigger plus a panel), `Inbox`, `ToastContainer`, `WebPushButton`, and `UserPreferences`, wrapped in a `ContextProvider` that takes a user JWT. [React library](https://www.magicbell.com/docs/libraries/react). No SSR guidance was found.

**(2) Free tier.** The Builder plan is $0 for **1,000 deliveries/month** and 1 project. Deliveries are counted per channel. Startup is $249/mo. [Pricing](https://www.magicbell.com/pricing). This is the weakest free tier here.

**(3) Open source/self-host.** No. Even `magicbell-js` ships under a proprietary license agreement (`LICENSE` in [magicbell/magicbell-js](https://github.com/magicbell/magicbell-js)).

**(4) Node SDK.** `magicbell-js` `ProjectClient`: `client.broadcasts.createBroadcast({ ..., recipients })`. [Browser/Node client](https://www.magicbell.com/docs/libraries/magicbell-js).

**(5) Email/push.** Email, web push, mobile push, Slack, SMS, and Teams are all listed.

**Live delivery.** A WebSocket (`reconnecting-websocket` dependency). The exact transport isn't documented on the pages read.

**Recipient identity and sync.** The server signs an HS256 user JWT with the project secret. The payload holds `user_email` and/or `user_external_id`. [User JWT](https://www.magicbell.com/docs/api/authentication/user).

**Read/unread/archive.** read, seen, and archived (v2 API endpoints). [API reference](https://www.magicbell.com/docs/api/reference).

**Local dev & tests.** Isolation is per project, and the free plan allows only 1. No test mode was found.

## Other contenders considered (not ranked)

- **Liveblocks Notifications** ([docs](https://liveblocks.io/docs/products/notifications)). React UI components (`@liveblocks/react-ui` 3.25.2, Apache-2.0) and "any custom notification can be sent" from `@liveblocks/node`. Email goes out through webhooks only, it is built around Liveblocks' collaboration product, and push isn't native. Pricing and real-time details were **not verified**.
- **Engagespot**. `@engagespot/react-component` was last published 2025-05 (npm), and the pricing page returned 404. It is dropped because it looks less actively maintained and couldn't be verified.
- Push-first products such as OneSignal or Pusher Beams were excluded: they don't centre on an in-app feed with a React inbox.

## Not verified / open questions

- None of the vendors documents **React Router 8** (Cadence's actual version) or React Router 7 framework mode. Novu's Remix guide comes closest. The safe default is to render the bell client-only after hydration. A short spike would confirm this, but the map says not to trial before choosing.
- Knock's inline identify on trigger, and the exact Novu Inbox action docs page.
- Whether Novu's 5-workflow free cap is enough depends on the Notification list (map's "Not yet specified").
- SuprSend's React inbox auth (JWT vs HMAC): its docs contradict each other.
- MagicBell's real-time transport details.
- None of the vendors offers an official in-process fake for unit tests. Expect to wrap the vendor's Node SDK in a small Cadence module and fake that module in Vitest.

## Ranked recommendation (for the human to accept or override in "Choose the notification vendor")

1. **Knock.** The strongest pre-built React feed (bell, popover, full page) with explicit SSR care (`"use client"`, optional framework peers, React 17 to 19). It has a generous free tier (10K messages, unlimited environments and workflows), a clean Node SDK (`workflows.trigger` + `signUserToken`), WebSocket live updates, full seen/read/archived state, and a straightforward email/push path. It loses on criterion 3: no self-host.
2. **Novu.** It ties Knock on the component and is the only one with a real open-source, self-hostable Community Edition (MIT). It also has the only framework-mode guide close to React Router (Remix). It ranks second because its free tier caps workflows at 5 and keeps activity logs for 24h. **If the human weighs self-host heavily, or the Notification list fits in 5 workflows, Novu is arguably first.**
3. **Courier.** Good React v9 components, multi-channel strength, 10K free sends. Test-env sends count against the quota, mock sends need a paid plan, and there is no self-host.
4. **SuprSend.** A capable inbox, the best explicit Test Mode, and 10K free. It has no SSR guidance, inconsistent auth docs, branding on free, and self-host only on Enterprise.
5. **MagicBell.** Nice components, but the free tier is only 1,000 deliveries and 1 project, and even its SDK is proprietary.
