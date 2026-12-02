import test from "node:test";
import assert from "node:assert/strict";
import { isWorkingDay, addWorkingDays, calculateDeadline, effectiveSubmissionDate, workingDaysBetween } from "../src/utils/workingDays.js";

test("Sunday is not a working day", () => {
  assert.equal(isWorkingDay(new Date("2026-11-29T12:00:00Z")), false);
});
test("second Saturday is not a working day", () => {
  assert.equal(isWorkingDay(new Date("2026-11-14T12:00:00Z")), false);
});
test("holiday is not a working day", () => {
  assert.equal(isWorkingDay(new Date("2026-11-30T12:00:00Z"), new Set(["2026-11-30"])), false);
});
test("adds working days and skips holiday", () => {
  const result = addWorkingDays(new Date("2026-11-27T00:00:00Z"), 1, new Set(["2026-11-30"]));
  assert.equal(result.toISOString().slice(0,10), "2026-12-01");
});
test("after 18:00 submission begins from next working day", () => {
  const result = calculateDeadline(new Date("2026-11-27T19:01:00+05:30"), 1);
  assert.equal(result.toISOString(), "2026-11-30T12:30:00.000Z");
});
test("submission before the cutoff uses the submission day as the SLA start", () => {
  const result = calculateDeadline(new Date("2026-11-27T18:00:00+05:30"), 1);
  assert.equal(result.toISOString(), "2026-11-30T12:30:00.000Z");
});
test("level 1 acknowledgement and resolution deadlines use 2 and 7 working days", () => {
  const submittedAt = new Date("2026-11-27T12:00:00Z");
  assert.equal(calculateDeadline(submittedAt, 2).toISOString(), "2026-12-01T12:30:00.000Z");
  assert.equal(calculateDeadline(submittedAt, 7).toISOString(), "2026-12-07T12:30:00.000Z");
});
test("a non-working submission starts on the next working day", () => {
  const result = effectiveSubmissionDate(new Date("2026-11-29T12:00:00Z"));
  assert.equal(result.toISOString(), "2026-11-29T18:30:00.000Z");
});
test("after-cutoff submission skips the following Sunday", () => {
  const result = calculateDeadline(new Date("2026-11-28T19:00:00+05:30"), 1);
  assert.equal(result.toISOString(), "2026-11-30T12:30:00.000Z");
});
test("pause extension counts only working days and skips stored holidays", () => {
  const holidays = new Set(["2026-11-30"]);
  const pausedDays = workingDaysBetween(
    new Date("2026-11-27T12:00:00Z"),
    new Date("2026-12-01T12:00:00Z"),
    holidays
  );
  const deadline = addWorkingDays(new Date("2026-11-27T12:30:00Z"), pausedDays, holidays);
  assert.equal(pausedDays, 1);
  assert.equal(deadline.toISOString(), "2026-12-01T12:30:00.000Z");
});
