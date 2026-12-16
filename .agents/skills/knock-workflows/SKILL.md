---
name: knock-workflows
description: Create, change, or inspect Knock workflows (the Notification kinds) with the Knock CLI instead of the dashboard. Use when adding or editing a Notification kind, or when a Notification never reaches the Feed.
---

# Knock workflows

Workflows are code: their files live in `knock/workflows/<workflow-key>/` and reach Knock only through the CLI (`npx knock`, from `@knocklabs/cli`). Read `npx knock <topic>:<command> --help` for flags.

## Gotchas

- **Token**: the CLI reads `KNOCK_SERVICE_TOKEN` from the environment (load it from `.env`; never print it). Every command needs it, even `workflow new`. If it is missing, ask the user to create one in the dashboard under Settings > Service tokens.
- **Region**: the account is in the EU. Pass `--region eu` on every command, or the CLI talks to the US region instead.
- **Environment**: push and commit to `--environment development` only. Production is reached by `commit:promote`, and only when the user asks.

## Steps

1. **Pull first**: `workflow:pull --all` to see what is already in Knock. Pushing overwrites it.
2. **Categories exist first**: a workflow push is refused unless each of its categories is in `knock/preference_categories.json` and pushed (`preference-category:push --all --config-dir knock`). Categories are project-wide, so a new one appears in Production at once; ask the user before adding one. `workflow:validate` does not catch a missing category.
3. **Match the app**: the workflow key equals the `NotificationKind` value in `app/db/schema.ts`. Its `categories` must be exactly the kind's category in `app/lib/notification-kinds.ts`, because the drawer sorts its sections by category. The in-app step's `channel_key` is `cadence-feed` (the channel whose id is `KNOCK_FEED_CHANNEL_ID`).
4. **Validate** with `workflow:validate --all` (checks against Knock, changes nothing), then **push** with `npm run knock:push-workflows`, which pushes and commits all of them to Development. For a new workflow, push it alone first: `workflow:push <key> --commit`.
5. **Done** when a triggered Notification of that kind appears in the right drawer section in dev.
