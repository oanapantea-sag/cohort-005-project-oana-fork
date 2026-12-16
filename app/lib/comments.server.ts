import { eq } from "drizzle-orm";
import type { Db, Tx } from "~/db";
import {
  comments,
  courses,
  lessons,
  modules,
  NotificationKind,
  users,
} from "~/db/schema";
import { MAX_COMMENT_LENGTH, MIN_COMMENT_LENGTH } from "~/lib/comments";
import { queueNotifications } from "~/lib/notifications.server";

// ─── Comments ───
// Posting a Discussion Question or a Discussion Reply under a lesson. Both the
// lesson page and the Instructor questions queue post through here.
//
// Takes the database first, so tests can hand in an in-memory one. The write
// runs in a transaction so the Notification it queues commits with it.

type Comment = typeof comments.$inferSelect;

function getCourseForLesson(tx: Tx, lessonId: number) {
  return tx
    .select({
      title: courses.title,
      slug: courses.slug,
      instructorId: courses.instructorId,
    })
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

// ─── Excerpts ───

const EXCERPT_LENGTH = 140;

/** The start of a comment, on one line, for its Notification. */
function excerptOf(body: string) {
  const oneLine = body.replace(/\s+/g, " ");
  return oneLine.length > EXCERPT_LENGTH
    ? `${oneLine.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…`
    : oneLine;
}

// ─── Posting ───

/**
 * Posts a comment: a Discussion Question when `parentId` is null, otherwise a
 * Discussion Reply. A reply's parent must be a question on the same lesson —
 * replies are one level deep.
 *
 * Queues a Notification for whoever needs to know: the course's Instructor
 * about a Discussion Question, the question's author about a Discussion
 * Reply. Nobody is told about their own comment.
 *
 * Throws an Error with a user-facing message when the comment is refused.
 */
export function createComment(
  db: Db,
  userId: number,
  lessonId: number,
  parentId: number | null,
  body: string,
  now: Date = new Date()
): Comment {
  const trimmed = assertValidBody(body);

  return db.transaction((tx) => {
    const course = getCourseForLesson(tx, lessonId);
    if (!course) {
      throw new Error("Lesson not found");
    }

    let questionAuthorId: number | null = null;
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
      questionAuthorId = parent.userId;
    }

    const comment = tx
      .insert(comments)
      .values({ userId, lessonId, parentId, body: trimmed })
      .returning()
      .get();

    const author = tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .get();

    const feedData = {
      actorId: userId,
      actorName: author?.name ?? "Someone",
      excerpt: excerptOf(trimmed),
      courseTitle: course.title,
      url: `/courses/${course.slug}/lessons/${lessonId}`,
    };

    queueNotifications(
      tx,
      [
        questionAuthorId === null
          ? {
              ...feedData,
              kind: NotificationKind.LessonComment,
              eventKey: `lesson_comment:${comment.id}`,
              recipientId: course.instructorId,
              text: "asked a question",
            }
          : {
              ...feedData,
              kind: NotificationKind.CommentReply,
              eventKey: `comment_reply:${comment.id}`,
              recipientId: questionAuthorId,
              text: "replied to your question",
            },
      ],
      now
    );

    return comment;
  });
}
