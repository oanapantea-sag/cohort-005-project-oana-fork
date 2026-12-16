import { and, eq, isNull } from "drizzle-orm";
import type { Db, Tx } from "~/db";
import {
  coupons,
  courses,
  enrollments,
  NotificationKind,
  purchases,
  users,
} from "~/db/schema";
import { queueNotifications } from "~/lib/notifications.server";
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
type Seat = typeof coupons.$inferSelect;

function findEnrollment(tx: Tx, userId: number, courseId: number) {
  return tx
    .select()
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();
}

function nameOf(tx: Tx, userId: number): string {
  const user = tx
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  return user?.name ?? "A Student";
}

/** Tells the course's Instructor about a new Enrollment. */
function queueEnrollmentNotification(
  tx: Tx,
  enrollment: Enrollment,
  studentName: string,
  now: Date
): void {
  const course = tx
    .select({ title: courses.title, instructorId: courses.instructorId })
    .from(courses)
    .where(eq(courses.id, enrollment.courseId))
    .get();
  if (!course) return;

  queueNotifications(
    tx,
    [
      {
        kind: NotificationKind.Enrollment,
        eventKey: `enrollment:${enrollment.id}`,
        recipientId: course.instructorId,
        actorId: enrollment.userId,
        actorName: studentName,
        text: "enrolled in your course",
        courseTitle: course.title,
        url: `/instructor/${enrollment.courseId}/students`,
      },
    ],
    now
  );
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
  country: string | null,
  now: Date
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

    queueEnrollmentNotification(tx, enrollment, nameOf(tx, userId), now);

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

    const studentName = nameOf(tx, userId);
    queueEnrollmentNotification(tx, enrollment, studentName, now);
    if (purchase) {
      queueSeatClaimedNotification(
        tx,
        seat,
        purchase,
        { id: userId, name: studentName },
        now
      );
    }

    return { ok: true, enrollment };
  });
}

/** Tells the Team Admin a Seat was claimed, and how many are left. */
function queueSeatClaimedNotification(
  tx: Tx,
  seat: Seat,
  teamLicence: Purchase,
  student: { id: number; name: string },
  now: Date
): void {
  const course = tx
    .select({ title: courses.title })
    .from(courses)
    .where(eq(courses.id, seat.courseId))
    .get();

  const unclaimed = tx
    .select({ id: coupons.id })
    .from(coupons)
    .where(
      and(
        eq(coupons.purchaseId, teamLicence.id),
        isNull(coupons.redeemedByUserId)
      )
    )
    .all().length;

  queueNotifications(
    tx,
    [
      {
        kind: NotificationKind.SeatClaimed,
        eventKey: `seat_claimed:${seat.id}`,
        recipientId: teamLicence.userId,
        actorId: student.id,
        actorName: student.name,
        text: `claimed a Seat. ${unclaimed} Unclaimed ${unclaimed === 1 ? "Seat" : "Seats"} left`,
        courseTitle: course?.title ?? "your course",
        url: "/team",
      },
    ],
    now
  );
}
