import { eq } from "drizzle-orm";
import type { Db, Tx } from "~/db";
import { comments, courses, lessons, modules } from "~/db/schema";
import { MAX_COMMENT_LENGTH, MIN_COMMENT_LENGTH } from "~/lib/comments";

// ─── Comments ───
// Posting a Discussion Question or a Discussion Reply under a lesson. Both the
// lesson page and the Instructor questions queue post through here.
//
// Takes the database first, so tests can hand in an in-memory one. The write
// runs in a transaction so anything queued alongside it commits with it.

type Comment = typeof comments.$inferSelect;

function getCourseForLesson(tx: Tx, lessonId: number) {
  return tx
    .select({ courseId: courses.id })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(lessons.id, lessonId))
    .get();
}

function assertValidBody(body: string) {
  const trimmed = body.trim();
  if (trimmed.length < MIN_COMMENT_LENGTH) {
    throw new Error("Comment cannot be empty");
  }
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    throw new Error(
      `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`
    );
  }
  return trimmed;
}

/**
 * Posts a comment: a Discussion Question when `parentId` is null, otherwise a
 * Discussion Reply. A reply's parent must be a question on the same lesson —
 * replies are one level deep.
 *
 * Throws an Error with a user-facing message when the comment is refused.
 */
export function createComment(
  db: Db,
  userId: number,
  lessonId: number,
  parentId: number | null,
  body: string
): Comment {
  const trimmed = assertValidBody(body);

  return db.transaction((tx) => {
    if (!getCourseForLesson(tx, lessonId)) {
      throw new Error("Lesson not found");
    }

    if (parentId !== null) {
      const parent = tx
        .select()
        .from(comments)
        .where(eq(comments.id, parentId))
        .get();
      if (!parent) {
        throw new Error("Parent comment not found");
      }
      if (parent.lessonId !== lessonId) {
        throw new Error("Parent comment belongs to a different lesson");
      }
      if (parent.parentId !== null) {
        throw new Error("Replies can only be one level deep");
      }
    }

    return tx
      .insert(comments)
      .values({ userId, lessonId, parentId, body: trimmed })
      .returning()
      .get();
  });
}
