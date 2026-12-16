import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { fileURLToPath } from "url";
import * as schema from "~/db/schema";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsFolder = path.resolve(__dirname, "../../drizzle");

/**
 * Creates a fresh in-memory SQLite database with all tables for testing.
 * Each call returns a new isolated database instance.
 *
 * Uses the same Drizzle migrations as the live database, ensuring
 * test and production schemas are always in sync.
 */
export function createTestDb() {
  const sqlite = new Database(":memory:");
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  const testDb = drizzle(sqlite, { schema });

  migrate(testDb, { migrationsFolder });

  return testDb;
}

export type TestDb = ReturnType<typeof createTestDb>;

/**
 * Seeds a minimal set of base data (user, category, course) that most tests need.
 * Returns the created IDs for use in test assertions.
 */
export function seedBaseData(testDb: TestDb) {
  const user = testDb
    .insert(schema.users)
    .values({
      name: "Test User",
      email: "test@example.com",
      role: schema.UserRole.Student,
    })
    .returning()
    .get();

  const instructor = testDb
    .insert(schema.users)
    .values({
      name: "Test Instructor",
      email: "instructor@example.com",
      role: schema.UserRole.Instructor,
    })
    .returning()
    .get();

  const category = testDb
    .insert(schema.categories)
    .values({ name: "Programming", slug: "programming" })
    .returning()
    .get();

  const course = testDb
    .insert(schema.courses)
    .values({
      title: "Test Course",
      slug: "test-course",
      description: "A test course",
      salesCopy: "## Test Course\n\nSales copy for the test course.",
      instructorId: instructor.id,
      categoryId: category.id,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();

  return { user, instructor, category, course };
}

// Fixtures for rows no service module creates. Where a service function
// exists (enrollStudentInTransaction, claimSeat, toggleBookmark, saveNote…),
// tests set up through it instead, so they exercise the real write path.

export function createUser(
  testDb: TestDb,
  name: string,
  role: schema.UserRole = schema.UserRole.Student
) {
  return testDb
    .insert(schema.users)
    .values({
      name,
      email: `${name.split(" ")[0].toLowerCase()}@example.com`,
      role,
    })
    .returning()
    .get();
}

export function createCourse(
  testDb: TestDb,
  { instructorId, categoryId, slug }: { instructorId: number; categoryId: number; slug: string }
) {
  return testDb
    .insert(schema.courses)
    .values({
      title: slug,
      slug,
      description: slug,
      salesCopy: slug,
      instructorId,
      categoryId,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();
}

export function createModule(testDb: TestDb, courseId: number, position = 1) {
  return testDb
    .insert(schema.modules)
    .values({ courseId, title: `Module ${position}`, position })
    .returning()
    .get();
}

export function createLesson(testDb: TestDb, moduleId: number, position: number) {
  return testDb
    .insert(schema.lessons)
    .values({ moduleId, title: `Lesson ${position}`, position })
    .returning()
    .get();
}

/** Creates one Module holding `count` Lessons and returns the Lesson ids. */
export function createLessons(testDb: TestDb, courseId: number, count: number) {
  const module = createModule(testDb, courseId);
  return Array.from(
    { length: count },
    (_, i) => createLesson(testDb, module.id, i + 1).id
  );
}

export function createPurchase(
  testDb: TestDb,
  purchase: {
    userId: number;
    courseId: number;
    amountPaid: number;
    createdAt?: string;
    country?: string | null;
  }
) {
  return testDb.insert(schema.purchases).values(purchase).returning().get();
}

/** A Team Licence: one Purchase, a Team, and `seats` Unclaimed Seats. */
export function createTeamLicence(
  testDb: TestDb,
  {
    seats,
    ...purchase
  }: Parameters<typeof createPurchase>[1] & { seats: number }
) {
  const team = testDb.insert(schema.teams).values({}).returning().get();
  const bought = createPurchase(testDb, purchase);
  const seatRows = Array.from({ length: seats }, (_, i) =>
    testDb
      .insert(schema.coupons)
      .values({
        teamId: team.id,
        courseId: purchase.courseId,
        code: `SEAT-${bought.id}-${i}`,
        purchaseId: bought.id,
      })
      .returning()
      .get()
  );
  return { purchase: bought, seats: seatRows };
}

export function completeLessons(
  testDb: TestDb,
  userId: number,
  lessonIds: number[]
) {
  testDb
    .insert(schema.lessonProgress)
    .values(
      lessonIds.map((lessonId) => ({
        userId,
        lessonId,
        status: schema.LessonProgressStatus.Completed,
      }))
    )
    .run();
}

export function recordWatchProgress(
  testDb: TestDb,
  userId: number,
  lessonId: number,
  positionSeconds: number
) {
  testDb
    .insert(schema.videoWatchEvents)
    .values({ userId, lessonId, eventType: "progress", positionSeconds })
    .run();
}
