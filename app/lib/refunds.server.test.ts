import { describe, it, expect } from "vitest";
import {
  checkRefundEligibility,
  lastDayOfRefundWindow,
  REFUND_WATCH_LIMIT_SECONDS,
} from "./refunds.server";

const purchasedAt = new Date(2026, 0, 1, 23, 0).toISOString();

function check(overrides: Partial<Parameters<typeof checkRefundEligibility>[0]>) {
  return checkRefundEligibility({
    purchasedAt,
    amountPaid: 4900,
    today: new Date(2026, 0, 5),
    hasRequestedRefund: false,
    seatClaimed: false,
    lessonCount: 10,
    completedLessonCount: 0,
    secondsWatched: 0,
    ...overrides,
  });
}

describe("checkRefundEligibility", () => {
  it("offers the full amount the Student paid", () => {
    expect(check({ amountPaid: 1234 })).toEqual({
      eligible: true,
      amount: 1234,
      lastDayInWindow: "2026-01-15",
    });
  });

  it("is open on the last calendar day of the Refund window", () => {
    expect(check({ today: new Date(2026, 0, 15, 23, 59) }).eligible).toBe(
      true
    );
  });

  it("is closed the day after the Refund window ends", () => {
    expect(check({ today: new Date(2026, 0, 16, 0, 1) })).toEqual({
      eligible: false,
      reason: "window_closed",
    });
  });

  it("is closed while another Refund is already requested", () => {
    expect(check({ hasRequestedRefund: true })).toEqual({
      eligible: false,
      reason: "already_requested",
    });
  });

  it("is closed for a team seat a Student has claimed", () => {
    expect(check({ seatClaimed: true })).toEqual({
      eligible: false,
      reason: "seat_claimed",
    });
  });

  it("is closed once half the lessons are completed", () => {
    expect(check({ completedLessonCount: 4 }).eligible).toBe(true);
    expect(check({ completedLessonCount: 5 })).toEqual({
      eligible: false,
      reason: "completed_too_much",
    });
  });

  it("is closed once two hours have been watched", () => {
    expect(
      check({ secondsWatched: REFUND_WATCH_LIMIT_SECONDS - 1 }).eligible
    ).toBe(true);
    expect(check({ secondsWatched: REFUND_WATCH_LIMIT_SECONDS })).toEqual({
      eligible: false,
      reason: "watched_too_much",
    });
  });

  it("ignores completion for a course with no lessons", () => {
    expect(check({ lessonCount: 0, completedLessonCount: 0 }).eligible).toBe(
      true
    );
  });
});

describe("lastDayOfRefundWindow", () => {
  it("is fourteen calendar days after the purchase", () => {
    expect(lastDayOfRefundWindow(purchasedAt)).toBe("2026-01-15");
  });
});
