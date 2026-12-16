import { describe, it, expect, beforeEach } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { NotificationKind, RefundStatus, UserRole } from "~/db/schema";
import {
  claimSeat,
  enrollThroughIndividualPurchase,
} from "./enrollments.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function outbox() {
  return db.select().from(schema.notificationOutbox).all();
}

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
      "RO",
      NOW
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

  it("tells the course's Instructor about the new Enrollment", () => {
    const { enrollment } = enrollThroughIndividualPurchase(
      db,
      base.user.id,
      base.course.id,
      4900,
      "RO",
      NOW
    );

    expect(outbox()).toEqual([
      expect.objectContaining({
        kind: NotificationKind.Enrollment,
        eventKey: `enrollment:${enrollment.id}`,
        recipientId: base.instructor.id,
        actorId: base.user.id,
        category: "enrollments",
        actorName: "Test User",
        text: "enrolled in your course",
        courseTitle: "Test Course",
        url: `/instructor/${base.course.id}/students`,
      }),
    ]);
  });

  it("does not tell an Instructor about enrolling in their own course", () => {
    enrollThroughIndividualPurchase(
      db,
      base.instructor.id,
      base.course.id,
      4900,
      null,
      NOW
    );

    expect(outbox()).toEqual([]);
  });

  it("refuses a buyer who is already enrolled, recording no Purchase", () => {
    enrollThroughIndividualPurchase(
      db,
      base.user.id,
      base.course.id,
      4900,
      null,
      NOW
    );

    expect(() =>
      enrollThroughIndividualPurchase(
        db,
        base.user.id,
        base.course.id,
        4900,
        null,
        NOW
      )
    ).toThrow("User is already enrolled in this course");
    expect(purchasesOf(base.user.id)).toHaveLength(1);
  });

  it("refuses a course that does not exist, recording no Purchase", () => {
    expect(() =>
      enrollThroughIndividualPurchase(db, base.user.id, 9999, 4900, null, NOW)
    ).toThrow("Course not found");
    expect(purchasesOf(base.user.id)).toHaveLength(0);
  });
});

describe("claimSeat", () => {
  let teamAdmin: typeof schema.users.$inferSelect;
  let purchase: typeof schema.purchases.$inferSelect;

  beforeEach(() => {
    teamAdmin = db
      .insert(schema.users)
      .values({
        name: "Tara Admin",
        email: "tara@example.com",
        role: UserRole.Student,
      })
      .returning()
      .get();
    const team = db.insert(schema.teams).values({}).returning().get();
    purchase = db
      .insert(schema.purchases)
      .values({
        userId: teamAdmin.id,
        courseId: base.course.id,
        amountPaid: 15800,
        country: "RO",
      })
      .returning()
      .get();
    for (const code of ["SEAT-A", "SEAT-B"]) {
      db.insert(schema.coupons)
        .values({
          teamId: team.id,
          courseId: base.course.id,
          code,
          purchaseId: purchase.id,
        })
        .run();
    }
  });

  function seat(code: string) {
    const found = db
      .select()
      .from(schema.coupons)
      .where(eq(schema.coupons.code, code))
      .get();
    if (!found) throw new Error(`No seat ${code}`);
    return found;
  }

  function isEnrolled(userId: number) {
    return !!db
      .select()
      .from(schema.enrollments)
      .where(
        and(
          eq(schema.enrollments.userId, userId),
          eq(schema.enrollments.courseId, base.course.id)
        )
      )
      .get();
  }

  it("claims the Seat and enrolls the Student", () => {
    const result = claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);

    expect(result).toMatchObject({
      ok: true,
      enrollment: { userId: base.user.id, courseId: base.course.id },
    });
    expect(seat("SEAT-A")).toMatchObject({
      redeemedByUserId: base.user.id,
      redeemedAt: NOW.toISOString(),
    });
  });

  it("tells the course's Instructor about the new Enrollment", () => {
    const result = claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);
    if (!result.ok) throw new Error(result.error);

    expect(
      outbox().find((row) => row.kind === NotificationKind.Enrollment)
    ).toMatchObject({
      eventKey: `enrollment:${result.enrollment.id}`,
      recipientId: base.instructor.id,
      actorId: base.user.id,
      actorName: "Test User",
      text: "enrolled in your course",
      courseTitle: "Test Course",
    });
  });

  it("tells the Team Admin a Seat was claimed and how many are left", () => {
    claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);

    expect(
      outbox().find((row) => row.kind === NotificationKind.SeatClaimed)
    ).toMatchObject({
      eventKey: `seat_claimed:${seat("SEAT-A").id}`,
      recipientId: teamAdmin.id,
      actorId: base.user.id,
      category: "enrollments",
      actorName: "Test User",
      text: "claimed a Seat. 1 Unclaimed Seat left",
      courseTitle: "Test Course",
      url: "/team",
    });
  });

  it("tells the Team Admin when the last Seat is claimed", () => {
    claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);
    claimSeat(db, "SEAT-B", base.instructor.id, "RO", NOW);

    expect(
      outbox().find(
        (row) => row.eventKey === `seat_claimed:${seat("SEAT-B").id}`
      )
    ).toMatchObject({ text: "claimed a Seat. 0 Unclaimed Seats left" });
  });

  it("counts only Seats that can still be claimed as Unclaimed Seats left", () => {
    db.insert(schema.coupons)
      .values({
        teamId: seat("SEAT-A").teamId,
        courseId: base.course.id,
        code: "SEAT-REFUNDED",
        purchaseId: purchase.id,
        refundedAt: NOW.toISOString(),
      })
      .run();

    claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);

    expect(
      outbox().find((row) => row.kind === NotificationKind.SeatClaimed)
    ).toMatchObject({ text: "claimed a Seat. 1 Unclaimed Seat left" });
  });

  it("notifies nobody when the claim is refused", () => {
    claimSeat(db, "SEAT-A", base.user.id, "DE", NOW);

    expect(outbox()).toEqual([]);
  });

  it("refuses a code that does not exist", () => {
    expect(claimSeat(db, "NOPE", base.user.id, "RO", NOW)).toEqual({
      ok: false,
      error: "Seat not found",
    });
  });

  it("refuses a Seat that is already claimed", () => {
    claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);

    expect(claimSeat(db, "SEAT-A", base.instructor.id, "RO", NOW)).toEqual({
      ok: false,
      error: "This Seat has already been claimed",
    });
  });

  it("refuses a Seat on hold while its Team Licence has an Open Refund Request", () => {
    db.insert(schema.refunds)
      .values({
        purchaseId: purchase.id,
        status: RefundStatus.Open,
        reason: "Changed plans",
        requestedAt: NOW.toISOString(),
      })
      .run();

    expect(claimSeat(db, "SEAT-A", base.user.id, "RO", NOW)).toEqual({
      ok: false,
      error:
        "This seat can't be claimed right now. Ask the person who shared it with you.",
    });
    expect(isEnrolled(base.user.id)).toBe(false);
  });

  it("refuses a Seat that was refunded", () => {
    db.update(schema.coupons)
      .set({ refundedAt: NOW.toISOString() })
      .where(eq(schema.coupons.code, "SEAT-A"))
      .run();

    expect(claimSeat(db, "SEAT-A", base.user.id, "RO", NOW)).toEqual({
      ok: false,
      error:
        "This seat is no longer available. Ask the person who shared it with you.",
    });
  });

  it("refuses a Student who is already enrolled, leaving the Seat unclaimed", () => {
    claimSeat(db, "SEAT-A", base.user.id, "RO", NOW);

    expect(claimSeat(db, "SEAT-B", base.user.id, "RO", NOW)).toEqual({
      ok: false,
      error: "You are already enrolled in this course",
    });
    expect(seat("SEAT-B").redeemedByUserId).toBeNull();
  });

  it("refuses a Student in a different country from the buyer", () => {
    expect(claimSeat(db, "SEAT-A", base.user.id, "DE", NOW)).toEqual({
      ok: false,
      error: "This Seat can only be claimed from the same country as the buyer",
    });
  });

  it("leaves the Seat unclaimed when the Enrollment cannot be written", () => {
    db.$client.exec(`
      CREATE TRIGGER refuse_enrollment BEFORE INSERT ON enrollments
      BEGIN SELECT RAISE(ABORT, 'enrollment refused'); END;
    `);

    expect(() => claimSeat(db, "SEAT-A", base.user.id, "RO", NOW)).toThrow(
      "enrollment refused"
    );
    expect(seat("SEAT-A")).toMatchObject({
      redeemedByUserId: null,
      redeemedAt: null,
    });
  });
});
