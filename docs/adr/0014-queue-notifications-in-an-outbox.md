# Queue Notifications in an outbox before sending them to Knock

Knock is the only home for Notifications and their seen, read and archived state, and Cadence keeps no copy of the Notification Feed. But Cadence does not send a Notification to Knock straight from the action that causes it. Instead, the action writes the Notification to an outbox table in SQLite, in the same transaction as the event itself (the refund decision, the Enrollment, the comment), and a loop inside the server process later sends pending rows to Knock and retries them. We chose this because, with no email in v1, a Notification is sometimes the only signal a person gets: a buyer learns about a refund decision only from their Feed, and Platform Admins learn about new Refund Requests the same way. A trigger sent inline is lost if Knock is down or the server restarts at the wrong moment. An outbox row is not.

## Considered Options

- **Send inline, best-effort.** Simpler, with no table and no background loop, but a Knock outage silently loses Notifications.
- **Keep a copy of the Feed in Cadence.** Rejected: it would have to be kept in sync on every read, mark and archive, all to protect history that a Feed-only v1 can afford to lose. If we switch vendors, Feeds start empty.

## Consequences

- **Rows are in Cadence's own shape, not Knock's:** the Notification's kind, recipient and actor as Cadence user ids, the Feed data captured when the event happened, a unique event key derived from the event (e.g. `refund_raised:<refundId>:<adminId>`) so an event can't be queued twice, and a random UUID for the row, sent to Knock as the idempotency key on every attempt so retries don't deliver twice. Only the sender knows about Knock, so switching to the fallback vendor (Courier, ADR 0013) changes the sender and nothing else.
- **One row per recipient,** so "every Platform Admin" fans out into one row per admin, listed when the event happens.
- **Sent rows are kept,** with when they were sent, the number of attempts and the last error. That gives a local record of what Cadence sent. There is no pruning in v1.
- **This is Cadence's first background work.** It runs inside the single server process (ADR 0006), so it stops when the server stops. Pending rows simply wait for the next start.
