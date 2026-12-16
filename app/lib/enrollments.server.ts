import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "~/db";
import { coupons, courses, enrollments, purchases } from "~/db/schema";
import { getSeatAvailability } from "~/lib/refunds.server";

// ─── Enrollments ───
// The two ways a Student gains an Enrollment: an Individual Purchase, or
// claiming a Seat on a Team Licence. See GLOSSARY.md.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Each write runs in one transaction, so anything queued alongside it
// commits with it.

type Purchase = typeof purchases.$inferSelect;
type Enrollment = typeof enrollments.$inferSelect;

function findEnrollment(tx: Tx, userId: number, courseId: number) {
  return tx
    .select()
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();
}

/**
 * Records an Individual Purchase and gives the buyer their Enrollment — both
 * or neither. Throws if the buyer is already enrolled or the course is gone.
 */
export function enrollThroughIndividualPurchase(
  db: Db,
  userId: number,
  courseId: number,
  amountPaid: number,
  country: string | null
): { purchase: Purchase; enrollment: Enrollment } {
  return db.transaction((tx) => {
    if (findEnrollment(tx, userId, courseId)) {
      throw new Error("User is already enrolled in this course");
    }

    const course = tx
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, courseId))
      .get();
    if (!course) {
      throw new Error("Course not found");
    }

    const purchase = tx
      .insert(purchases)
      .values({ userId, courseId, amountPaid, country })
      .returning()
      .get();

    const enrollment = tx
      .insert(enrollments)
      .values({ userId, courseId })
      .returning()
      .get();

    return { purchase, enrollment };
  });
}

export const SEAT_ON_HOLD =
  "This seat can't be claimed right now. Ask the person who shared it with you.";
export const SEAT_REFUNDED =
  "This seat is no longer available. Ask the person who shared it with you.";

export type ClaimSeatResult =
  { ok: true; enrollment: Enrollment } | { ok: false; error: string };

/**
 * Claims the Seat with this code for a Student and gives them an Enrollment —
 * the Seat is marked claimed and the Enrollment written together, or neither.
 * A Student may only claim from the buyer's country.
 */
export function claimSeat(
  db: Db,
  code: string,
  userId: number,
  userCountry: string,
  now: Date
): ClaimSeatResult {
  return db.transaction((tx): ClaimSeatResult => {
    const seat = tx.select().from(coupons).where(eq(coupons.code, code)).get();
    if (!seat) {
      return { ok: false, error: "Coupon not found" };
    }

    if (seat.redeemedByUserId !== null) {
      return { ok: false, error: "Coupon has already been redeemed" };
    }

    const availability = getSeatAvailability(tx, seat);
    if (availability === "on_hold") {
      return { ok: false, error: SEAT_ON_HOLD };
    }
    if (availability === "refunded") {
      return { ok: false, error: SEAT_REFUNDED };
    }

    if (findEnrollment(tx, userId, seat.courseId)) {
      return { ok: false, error: "You are already enrolled in this course" };
    }

    const purchase = tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, seat.purchaseId))
      .get();

    if (purchase?.country && purchase.country !== userCountry) {
      return {
        ok: false,
        error:
          "This coupon can only be redeemed from the same country as the purchaser",
      };
    }

    tx.update(coupons)
      .set({ redeemedByUserId: userId, redeemedAt: now.toISOString() })
      .where(eq(coupons.id, seat.id))
      .run();

    const enrollment = tx
      .insert(enrollments)
      .values({ userId, courseId: seat.courseId })
      .returning()
      .get();

    return { ok: true, enrollment };
  });
}
