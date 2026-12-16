import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItem } from "@knocklabs/client";
import {
  badgeLabel,
  feedCategoriesOf,
  fetchFreshUserToken,
  showMoreCount,
  timeAgo,
  toastBurst,
  toFeedRow,
} from "~/lib/notification-feed";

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
      courseTitle: "Test Course",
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

  it("reads a kind Cadence doesn't know as no kind", () => {
    const row = toFeedRow(feedItem({ data: { kind: "something_new" } }));

    expect(row.kind).toBeNull();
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

describe("feedCategoriesOf", () => {
  it("names the drawer sections a Notification belongs to, from its workflow's categories", () => {
    expect(feedCategoriesOf(feedItem())).toEqual(["refunds"]);
  });

  it("ignores categories the drawer has no section for", () => {
    const item = feedItem({
      source: {
        key: "lesson_comment",
        version_id: "v1",
        categories: ["comments", "marketing"],
      },
    });

    expect(feedCategoriesOf(item)).toEqual(["comments"]);
  });
});

describe("showMoreCount", () => {
  it("offers the next page of 5 while more than 5 are left", () => {
    expect(showMoreCount({ total: 120, shown: 5 })).toBe(5);
  });

  it("offers only what is left on the last page", () => {
    expect(showMoreCount({ total: 12, shown: 10 })).toBe(2);
  });

  it("offers nothing once every Notification is shown", () => {
    expect(showMoreCount({ total: 5, shown: 5 })).toBe(0);
  });
});

describe("toastBurst", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("toasts the first 3 Notifications of a burst one by one", () => {
    const burst = toastBurst();

    expect(burst.next()).toEqual({ kind: "single" });
    vi.advanceTimersByTime(1000);
    expect(burst.next()).toEqual({ kind: "single" });
    vi.advanceTimersByTime(1000);
    expect(burst.next()).toEqual({ kind: "single" });
  });

  it("collapses the rest of a burst into one summary that counts them", () => {
    const burst = toastBurst();
    burst.next();
    burst.next();
    burst.next();

    expect(burst.next()).toEqual({ kind: "summary", more: 1 });
    vi.advanceTimersByTime(2000);
    expect(burst.next()).toEqual({ kind: "summary", more: 2 });
    vi.advanceTimersByTime(2999);
    expect(burst.next()).toEqual({ kind: "summary", more: 3 });
  });

  it("starts a new burst 5 s after the first Notification of the last one", () => {
    const burst = toastBurst();
    burst.next();
    burst.next();
    burst.next();
    burst.next();

    vi.advanceTimersByTime(5000);

    expect(burst.next()).toEqual({ kind: "single" });
    expect(burst.next()).toEqual({ kind: "single" });
    expect(burst.next()).toEqual({ kind: "single" });
    expect(burst.next()).toEqual({ kind: "summary", more: 1 });
  });

  it("toasts a steady trickle one by one, even with each less than 5 s apart", () => {
    const burst = toastBurst();
    const toasts = [];
    for (let i = 0; i < 8; i++) {
      toasts.push(burst.next());
      vi.advanceTimersByTime(4000);
    }

    expect(toasts).toEqual(Array(8).fill({ kind: "single" }));
  });
});

describe("fetchFreshUserToken", () => {
  function answering(status: number, body: unknown) {
    return vi.fn(
      async (_url: string) => new Response(JSON.stringify(body), { status })
    );
  }

  it("fetches a newly signed token for the signed-in user", async () => {
    const fetchToken = answering(200, { userId: "42", userToken: "new.jwt" });

    expect(await fetchFreshUserToken("42", fetchToken)).toBe("new.jwt");
    expect(fetchToken).toHaveBeenCalledWith("/api/notification-token");
  });

  it("gives no token when the server refuses", async () => {
    const fetchToken = answering(401, "Unauthorized");

    expect(await fetchFreshUserToken("42", fetchToken)).toBeUndefined();
  });

  it("gives no token signed for a different user", async () => {
    const fetchToken = answering(200, { userId: "7", userToken: "other.jwt" });

    expect(await fetchFreshUserToken("42", fetchToken)).toBeUndefined();
  });
});
