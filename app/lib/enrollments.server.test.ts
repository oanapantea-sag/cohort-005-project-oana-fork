import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { enrollThroughIndividualPurchase } from "./enrollments.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function purchasesOf(userId: number) {
  return db
    .select()
    .from(schema.purchases)
    .where(eq(schema.purchases.userId, userId))
    .all();
}

describe("enrollThroughIndividualPurchase", () => {
  it("records the Purchase and gives the buyer an Enrollment", () => {
    const result = enrollThroughIndividualPurchase(
      db,
      base.user.id,
      base.course.id,
      4900,
      "RO"
    );

    expect(result.purchase).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      amountPaid: 4900,
      country: "RO",
    });
    expect(result.enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
    });
  });

  it("refuses a buyer who is already enrolled, recording no Purchase", () => {
    enrollThroughIndividualPurchase(db, base.user.id, base.course.id, 4900, null);

    expect(() =>
      enrollThroughIndividualPurchase(
        db,
        base.user.id,
        base.course.id,
        4900,
        null
      )
    ).toThrow("User is already enrolled in this course");
    expect(purchasesOf(base.user.id)).toHaveLength(1);
  });

  it("refuses a course that does not exist, recording no Purchase", () => {
    expect(() =>
      enrollThroughIndividualPurchase(db, base.user.id, 9999, 4900, null)
    ).toThrow("Course not found");
    expect(purchasesOf(base.user.id)).toHaveLength(0);
  });
});
