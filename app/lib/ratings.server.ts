import { and, eq } from "drizzle-orm";
import type { Db } from "~/db";
import { courseRatings, courses, NotificationKind, users } from "~/db/schema";
import { queueNotifications } from "~/lib/notifications.server";
import { MAX_RATING, MIN_RATING } from "~/lib/ratings";

// ─── Ratings ───
// A Student's star rating of a course: one per Student per course, which they
// can change.
//
// Takes the database first, so tests can hand in an in-memory one. The write
// runs in a transaction so anything queued alongside it commits with it.

type CourseRating = typeof courseRatings.$inferSelect;

/**
 * Records a Student's rating of a course, or changes the one they already
 * gave. A course's first rating tells its Instructor; a later or changed
 * rating tells nobody. Throws an Error with a user-facing message when the
 * rating is refused.
 */
export function rateCourse(
  db: Db,
  userId: number,
  courseId: number,
  rating: number,
  now: Date
): CourseRating {
  if (!Number.isInteger(rating) || rating < MIN_RATING || rating > MAX_RATING) {
    throw new Error(
      `Rating must be a whole number between ${MIN_RATING} and ${MAX_RATING}`
    );
  }

  return db.transaction((tx) => {
    const course = tx
      .select({
        id: courses.id,
        title: courses.title,
        instructorId: courses.instructorId,
      })
      .from(courses)
      .where(eq(courses.id, courseId))
      .get();
    if (!course) {
      throw new Error("Course not found");
    }

    const existing = tx
      .select()
      .from(courseRatings)
      .where(
        and(
          eq(courseRatings.userId, userId),
          eq(courseRatings.courseId, courseId)
        )
      )
      .get();

    if (existing) {
      return tx
        .update(courseRatings)
        .set({ rating, updatedAt: now.toISOString() })
        .where(eq(courseRatings.id, existing.id))
        .returning()
        .get();
    }

    const isFirstRating = !tx
      .select({ id: courseRatings.id })
      .from(courseRatings)
      .where(eq(courseRatings.courseId, courseId))
      .get();

    const created = tx
      .insert(courseRatings)
      .values({ userId, courseId, rating })
      .returning()
      .get();

    if (isFirstRating) {
      const student = tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, userId))
        .get();

      queueNotifications(
        tx,
        [
          {
            kind: NotificationKind.FirstRating,
            eventKey: `first_rating:${courseId}`,
            recipientId: course.instructorId,
            actorId: userId,
            actorName: student?.name ?? "A Student",
            text: `gave your course its first rating: ${rating} ${rating === 1 ? "star" : "stars"}`,
            courseTitle: course.title,
            url: `/instructor/${courseId}`,
          },
        ],
        now
      );
    }

    return created;
  });
}
