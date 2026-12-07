# Approving a Refund Request deletes the enrollment

When a Platform Admin approves a Refund Request, the Learner loses access to the course at that moment, and we end that
access by deleting their enrollment row rather than marking it as ended. Every access check, and the purchase flow's
"already enrolled" guard, already treats "has an enrollment row" as "has access", so deleting it removes access
everywhere and lets the Learner buy the course again with no further changes. The audit trail lives elsewhere: the
purchase records who bought what, for how much, and when access began; the Approved Refund Request records why it ended,
which Platform Admin decided, and when. The Learner's lesson progress, watch events and quiz attempts are deliberately
kept, so they reappear if the course is bought again and the two-hour watched rule still counts them against a second
refund.

## Considered Options

- **Mark the enrollment as ended (e.g. an `endedAt` column).** Rejected: every query that reads enrollments (access,
  dashboard, course list, instructor stats, analytics) and the purchase guard would have to learn to skip ended rows,
  and any one that is missed leaks access or blocks buying again.
- **Also delete the Learner's progress.** Rejected: it is irreversible, erases the evidence behind the decision, and
  would reset watched time so a Learner could buy again and qualify for another refund.

## Consequences

- The enrollment's `completedAt` is lost. This is accepted: completing a course needs far more than the two hours of
  watching that a refundable Learner can have.
- Instructor enrollment counts drop when a refund is approved, which is the intended reading of "students".
