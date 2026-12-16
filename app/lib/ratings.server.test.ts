import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { rateCourse } from "./ratings.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

describe("rateCourse", () => {
  it("records a Student's first rating of a course", () => {
    const rating = rateCourse(db, base.user.id, base.course.id, 4);

    expect(rating).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      rating: 4,
    });
  });

  it("changes the Student's existing rating instead of adding another", () => {
    const first = rateCourse(db, base.user.id, base.course.id, 4);

    const changed = rateCourse(db, base.user.id, base.course.id, 2);

    expect(changed).toMatchObject({ id: first.id, rating: 2 });
  });

  it.each([0, 6, 3.5])("refuses a rating of %s", (stars) => {
    expect(() => rateCourse(db, base.user.id, base.course.id, stars)).toThrow(
      "Rating must be a whole number between 1 and 5"
    );
  });

  it("refuses a course that does not exist", () => {
    expect(() => rateCourse(db, base.user.id, 9999, 4)).toThrow(
      "Course not found"
    );
  });
});
