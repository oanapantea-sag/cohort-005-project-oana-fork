import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "~/db";
import { courses, enrollments, purchases } from "~/db/schema";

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
