import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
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
