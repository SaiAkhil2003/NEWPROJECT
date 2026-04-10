const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function getTodayDateString(referenceDate = new Date()) {
  return `${referenceDate.getFullYear()}-${pad2(referenceDate.getMonth() + 1)}-${pad2(
    referenceDate.getDate()
  )}`;
}

function isValidDateString(dateString) {
  if (!DATE_PATTERN.test(dateString)) {
    return false;
  }

  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  const candidate = new Date(Date.UTC(year, month - 1, day));

  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() + 1 === month &&
    candidate.getUTCDate() === day
  );
}

function requireValidDate(value, fieldName = "date") {
  const normalized = String(value || "").trim();
  if (!normalized || !isValidDateString(normalized)) {
    throw new Error(`${fieldName} must be in YYYY-MM-DD format.`);
  }

  return normalized;
}

function resolveDateOrToday(value, referenceDate = new Date(), fieldName = "date") {
  const normalized = String(value || "").trim();
  if (!normalized) {
    return getTodayDateString(referenceDate);
  }

  return requireValidDate(normalized, fieldName);
}

function toUtcTimestamp(dateString) {
  const [year, month, day] = requireValidDate(dateString).split("-").map((part) => Number(part));
  return Date.UTC(year, month - 1, day);
}

function getDateByOffset(dateString, dayOffset) {
  const timestamp = toUtcTimestamp(dateString) + Number(dayOffset || 0) * MILLISECONDS_PER_DAY;
  const date = new Date(timestamp);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function getDayDifference(startDate, endDate) {
  return Math.floor((toUtcTimestamp(endDate) - toUtcTimestamp(startDate)) / MILLISECONDS_PER_DAY);
}

function getWeekStartDateString(dateString) {
  const [year, month, day] = requireValidDate(dateString).split("-").map((part) => Number(part));
  const candidate = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = candidate.getUTCDay();
  const mondayOffset = (dayOfWeek + 6) % 7;
  return getDateByOffset(dateString, -mondayOffset);
}

function listDateRange(startDate, length) {
  const normalizedLength = Number(length);
  if (!Number.isInteger(normalizedLength) || normalizedLength < 0) {
    throw new Error("length must be a non-negative integer.");
  }

  return Array.from({ length: normalizedLength }, (_, index) => getDateByOffset(startDate, index));
}

function isValidTimeString(timeString) {
  return TIME_PATTERN.test(String(timeString || "").trim());
}

function requireValidTime(value, fieldName = "time") {
  const normalized = String(value || "").trim();
  if (!isValidTimeString(normalized)) {
    throw new Error(`${fieldName} must be in HH:MM 24-hour format.`);
  }

  return normalized;
}

function parseTimeToMinutes(timeString) {
  const normalized = requireValidTime(timeString);
  const [hours, minutes] = normalized.split(":").map((part) => Number(part));
  return hours * 60 + minutes;
}

function formatTimeFromMinutes(totalMinutes, options = {}) {
  const allow24HourBoundary = Boolean(options.allow24HourBoundary);
  const numericMinutes = Number(totalMinutes);
  if (!Number.isFinite(numericMinutes)) {
    return "00:00";
  }

  if (allow24HourBoundary && numericMinutes === MINUTES_PER_DAY) {
    return "24:00";
  }

  const normalized = ((Math.trunc(numericMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}

function getShiftDurationMinutes(startTime, endTime) {
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);

  if (startMinutes === endMinutes) {
    throw new Error("endTime must be later than startTime.");
  }

  return endMinutes > startMinutes ? endMinutes - startMinutes : MINUTES_PER_DAY - startMinutes + endMinutes;
}

function addMinutesToTime(timeString, minutesToAdd) {
  const startMinutes = parseTimeToMinutes(timeString);
  const numericMinutesToAdd = Number(minutesToAdd);
  if (!Number.isFinite(numericMinutesToAdd)) {
    return timeString;
  }

  return formatTimeFromMinutes(startMinutes + numericMinutesToAdd);
}

module.exports = {
  MINUTES_PER_DAY,
  getTodayDateString,
  isValidDateString,
  requireValidDate,
  resolveDateOrToday,
  toUtcTimestamp,
  getDateByOffset,
  getDayDifference,
  getWeekStartDateString,
  listDateRange,
  isValidTimeString,
  requireValidTime,
  parseTimeToMinutes,
  formatTimeFromMinutes,
  getShiftDurationMinutes,
  addMinutesToTime
};
