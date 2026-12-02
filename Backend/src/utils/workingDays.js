import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

const TIME_ZONE = "Asia/Kolkata";
const calendarKey = (date) => formatInTimeZone(date, TIME_ZONE, "yyyy-MM-dd");
const asCalendarDate = (key) => new Date(`${key}T00:00:00.000Z`);
const addCalendarDays = (date, count) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + count);
  return result;
};
const atIndiaTime = (key, time = "00:00:00.000") =>
  fromZonedTime(`${key}T${time}`, TIME_ZONE);
const isAfterCutoff = (date) =>
  formatInTimeZone(date, TIME_ZONE, "HH:mm:ss.SSS") > "18:00:00.000";

// India working calendar: Sunday + 2nd/4th Saturday + database holidays are non-working.
export function isWorkingDay(date, holidaySet = new Set()) {
  const key = calendarKey(new Date(date));
  const day = asCalendarDate(key);
  if (day.getUTCDay() === 0 || holidaySet.has(key)) return false;
  if (day.getUTCDay() === 6) {
    const saturdayNumber = Math.ceil(day.getUTCDate() / 7);
    if (saturdayNumber === 2 || saturdayNumber === 4) return false;
  }
  return true;
}

export function nextWorkingDay(date, holidaySet = new Set()) {
  let day = asCalendarDate(calendarKey(new Date(date)));
  do {
    day = addCalendarDays(day, 1);
  } while (!isWorkingDay(day, holidaySet));
  return atIndiaTime(day.toISOString().slice(0, 10));
}

export function addWorkingDays(date, count, holidaySet = new Set()) {
  const original = new Date(date);
  let day = asCalendarDate(calendarKey(original));
  let added = 0;
  while (added < count) {
    day = addCalendarDays(day, 1);
    if (isWorkingDay(day, holidaySet)) added++;
  }
  if (count <= 0) return original;
  const time = formatInTimeZone(original, TIME_ZONE, "HH:mm:ss.SSS");
  return atIndiaTime(day.toISOString().slice(0, 10), time);
}

export function workingDaysBetween(start, end, holidaySet = new Set()) {
  let day = asCalendarDate(calendarKey(new Date(start)));
  const finish = asCalendarDate(calendarKey(new Date(end)));
  let count = 0;
  while (day < finish) {
    if (isWorkingDay(day, holidaySet)) count++;
    day = addCalendarDays(day, 1);
  }
  return count;
}

export function effectiveSubmissionDate(date, holidaySet = new Set()) {
  const submitted = new Date(date);
  const key = calendarKey(submitted);
  if (!isAfterCutoff(submitted) && isWorkingDay(submitted, holidaySet)) {
    return atIndiaTime(key);
  }
  return nextWorkingDay(submitted, holidaySet);
}

export function calculateDeadline(submittedAt, days, holidaySet = new Set()) {
  const submitted = new Date(submittedAt);
  const base = effectiveSubmissionDate(submitted, holidaySet);
  const shiftedStart = isAfterCutoff(submitted) || !isWorkingDay(submitted, holidaySet);
  const deadlineDay = addWorkingDays(base, days === 0 ? 0 : days - (shiftedStart ? 1 : 0), holidaySet);
  return atIndiaTime(calendarKey(deadlineDay), "18:00:00.000");
}
