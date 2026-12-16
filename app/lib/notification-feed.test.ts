import { describe, expect, it } from "vitest";
import type { FeedItem } from "@knocklabs/client";
import { badgeLabel, timeAgo, toFeedRow } from "~/lib/notification-feed";

function feedItem(overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    __cursor: "cursor-1",
    id: "msg_1",
    actors: [],
    blocks: [],
    inserted_at: "2026-12-16T11:00:00Z",
    updated_at: "2026-12-16T11:00:00Z",
    read_at: null,
    seen_at: null,
    clicked_at: null,
    interacted_at: null,
    link_clicked_at: null,
    archived_at: null,
    total_actors: 1,
    data: {
      kind: "refund_declined",
      category: "refunds",
      actor_name: "Pat Admin",
      text: "declined your refund for Test Course",
      excerpt: "You finished the course.",
      course_title: "Test Course",
      url: "/settings",
    },
    source: {
      key: "refund_declined",
      version_id: "v1",
      categories: ["refunds"],
    },
    tenant: null,
    ...overrides,
  };
}

describe("toFeedRow", () => {
  it("reads a Notification's sentence, excerpt and destination from its Feed data", () => {
    expect(toFeedRow(feedItem())).toEqual({
      id: "msg_1",
      kind: "refund_declined",
      actorName: "Pat Admin",
      text: "declined your refund for Test Course",
      excerpt: "You finished the course.",
      url: "/settings",
      read: false,
      insertedAt: "2026-12-16T11:00:00Z",
    });
  });

  it("is read once Knock has a read time for it", () => {
    expect(toFeedRow(feedItem({ read_at: "2026-12-16T11:30:00Z" })).read).toBe(
      true
    );
  });

  it("leaves out fields the Feed data doesn't carry as text", () => {
    const row = toFeedRow(
      feedItem({ data: { kind: "refund_approved", excerpt: null, url: 7 } })
    );

    expect(row).toMatchObject({
      kind: "refund_approved",
      actorName: "",
      text: "",
      excerpt: null,
      url: null,
    });
  });
});

describe("badgeLabel", () => {
  it("shows no badge when nothing is unseen", () => {
    expect(badgeLabel(0)).toBeNull();
  });

  it("shows the unseen count up to nine", () => {
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(9)).toBe("9");
  });

  it("caps the count at 9+", () => {
    expect(badgeLabel(10)).toBe("9+");
    expect(badgeLabel(250)).toBe("9+");
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-16T12:00:00Z");

  it("says how long ago a Notification arrived, in the largest whole unit", () => {
    expect(timeAgo("2026-12-16T11:59:30Z", now)).toBe("just now");
    expect(timeAgo("2026-12-16T11:55:00Z", now)).toBe("5m ago");
    expect(timeAgo("2026-12-16T09:00:00Z", now)).toBe("3h ago");
    expect(timeAgo("2026-12-14T12:00:00Z", now)).toBe("2d ago");
  });

  it("treats a timestamp slightly in the future as just now", () => {
    expect(timeAgo("2026-12-16T12:00:05Z", now)).toBe("just now");
  });
});
