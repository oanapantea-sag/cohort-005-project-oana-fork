import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { NotificationKind } from "~/db/schema";
import { createComment } from "./comments.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let otherLessonId: number;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  [lessonId, otherLessonId] = [1, 2].map(
    (position) =>
      db
        .insert(schema.lessons)
        .values({ moduleId: module.id, title: `Lesson ${position}`, position })
        .returning()
        .get().id
  );
});

describe("createComment", () => {
  it("posts a Discussion Question with its body trimmed", () => {
    const comment = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  How does this work?  "
    );

    expect(comment).toMatchObject({
      userId: base.user.id,
      lessonId,
      parentId: null,
      body: "How does this work?",
    });
  });

  it("posts a Discussion Reply under a question on the same lesson", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Why?");

    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because."
    );

    expect(reply).toMatchObject({
      userId: base.instructor.id,
      lessonId,
      parentId: question.id,
      body: "Because.",
    });
  });

  it("refuses an empty body", () => {
    expect(() =>
      createComment(db, base.user.id, lessonId, null, "   ")
    ).toThrow("Comment cannot be empty");
  });

  it("refuses a body over 5000 characters", () => {
    expect(() =>
      createComment(db, base.user.id, lessonId, null, "a".repeat(5001))
    ).toThrow("Comment must be 5000 characters or fewer");
  });

  it("refuses a lesson that does not exist", () => {
    expect(() => createComment(db, base.user.id, 9999, null, "Hi")).toThrow(
      "Lesson not found"
    );
  });

  it("refuses a parent that does not exist", () => {
    expect(() => createComment(db, base.user.id, lessonId, 9999, "Hi")).toThrow(
      "Parent comment not found"
    );
  });

  it("refuses a parent on a different lesson", () => {
    const question = createComment(
      db,
      base.user.id,
      otherLessonId,
      null,
      "Elsewhere"
    );

    expect(() =>
      createComment(db, base.user.id, lessonId, question.id, "Hi")
    ).toThrow("Parent comment belongs to a different lesson");
  });

  it("refuses a reply to a reply", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Why?");
    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because."
    );

    expect(() =>
      createComment(db, base.user.id, lessonId, reply.id, "But why?")
    ).toThrow("Replies can only be one level deep");
  });
});

describe("createComment notifications", () => {
  function outbox() {
    return db.select().from(schema.notificationOutbox).all();
  }

  it("tells the course's Instructor about a Discussion Question", () => {
    const question = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How does this work?"
    );

    expect(outbox()).toEqual([
      expect.objectContaining({
        kind: NotificationKind.LessonComment,
        eventKey: `lesson_comment:${question.id}`,
        recipientId: base.instructor.id,
        actorId: base.user.id,
        category: "comments",
        actorName: "Test User",
        excerpt: "How does this work?",
        courseTitle: "Test Course",
        url: `/courses/test-course/lessons/${lessonId}`,
      }),
    ]);
  });

  it("queues nothing for the Instructor's own top-level comment", () => {
    createComment(db, base.instructor.id, lessonId, null, "Welcome, all!");

    expect(outbox()).toEqual([]);
  });

  it("tells the question's author about a Discussion Reply", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Why?");
    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because of the event loop."
    );

    const replies = outbox().filter(
      (row) => row.kind === NotificationKind.CommentReply
    );
    expect(replies).toEqual([
      expect.objectContaining({
        eventKey: `comment_reply:${reply.id}`,
        recipientId: base.user.id,
        actorId: base.instructor.id,
        category: "comments",
        actorName: "Test Instructor",
        excerpt: "Because of the event loop.",
        courseTitle: "Test Course",
        url: `/courses/test-course/lessons/${lessonId}`,
      }),
    ]);
  });

  it("queues only the reply Notification, not one for the Instructor too", () => {
    const other = db
      .insert(schema.users)
      .values({
        name: "Other Learner",
        email: "other@example.com",
        role: schema.UserRole.Student,
      })
      .returning()
      .get();
    const question = createComment(db, base.user.id, lessonId, null, "Why?");
    createComment(db, other.id, lessonId, question.id, "Me too!");

    expect(
      outbox().map((row) => [row.kind, row.recipientId])
    ).toEqual([
      [NotificationKind.LessonComment, base.instructor.id],
      [NotificationKind.CommentReply, base.user.id],
    ]);
  });

  it("queues nothing when you reply to your own question", () => {
    const question = createComment(
      db,
      base.instructor.id,
      lessonId,
      null,
      "Any questions?"
    );
    createComment(db, base.instructor.id, lessonId, question.id, "Anyone?");

    expect(outbox()).toEqual([]);
  });

  it("cuts a long comment down to a one-line excerpt", () => {
    const body = `${"word ".repeat(20)}\n\n${"more ".repeat(40)}`;

    createComment(db, base.user.id, lessonId, null, body);

    const [row] = outbox();
    expect(row.excerpt).toHaveLength(140);
    expect(row.excerpt).not.toContain("\n");
    expect(row.excerpt?.endsWith("…")).toBe(true);
  });

  it("queues nothing when the comment is refused", () => {
    expect(() =>
      createComment(db, base.user.id, lessonId, 9999, "Hi")
    ).toThrow();

    expect(outbox()).toEqual([]);
  });
});
