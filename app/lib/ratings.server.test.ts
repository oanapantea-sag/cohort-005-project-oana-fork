import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { NotificationKind, UserRole } from "~/db/schema";
import { rateCourse } from "./ratings.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

function outbox() {
  return db.select().from(schema.notificationOutbox).all();
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

describe("rateCourse", () => {
  it("records a Student's first rating of a course", () => {
    const rating = rateCourse(db, base.user.id, base.course.id, 4, NOW);

    expect(rating).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      rating: 4,
    });
  });

  it("changes the Student's existing rating instead of adding another", () => {
    const first = rateCourse(db, base.user.id, base.course.id, 4, NOW);

    const changed = rateCourse(db, base.user.id, base.course.id, 2, NOW);

    expect(changed).toMatchObject({ id: first.id, rating: 2 });
  });

  it("tells the Instructor about a course's first rating", () => {
    rateCourse(db, base.user.id, base.course.id, 4, NOW);

    expect(outbox()).toEqual([
      expect.objectContaining({
        kind: NotificationKind.FirstRating,
        eventKey: `first_rating:${base.course.id}`,
        recipientId: base.instructor.id,
        actorId: base.user.id,
        category: "ratings",
        actorName: "Test User",
        text: "gave your course its first rating: 4 stars",
        courseTitle: "Test Course",
        url: `/instructor/${base.course.id}`,
      }),
    ]);
  });

  it("tells nobody about a second rating or a changed one", () => {
    const second = db
      .insert(schema.users)
      .values({
        name: "Second Student",
        email: "second@example.com",
        role: UserRole.Student,
      })
      .returning()
      .get();
    rateCourse(db, base.user.id, base.course.id, 4, NOW);

    rateCourse(db, second.id, base.course.id, 5, NOW);
    rateCourse(db, base.user.id, base.course.id, 2, NOW);

    expect(outbox()).toHaveLength(1);
  });

  it("does not tell an Instructor about rating their own course first", () => {
    rateCourse(db, base.instructor.id, base.course.id, 5, NOW);
    rateCourse(db, base.user.id, base.course.id, 3, NOW);

    expect(outbox()).toEqual([]);
  });

  it.each([0, 6, 3.5])("refuses a rating of %s", (stars) => {
    expect(() => rateCourse(db, base.user.id, base.course.id, stars, NOW)).toThrow(
      "Rating must be a whole number between 1 and 5"
    );
  });

  it("refuses a course that does not exist", () => {
    expect(() => rateCourse(db, base.user.id, 9999, 4, NOW)).toThrow(
      "Course not found"
    );
  });
});
