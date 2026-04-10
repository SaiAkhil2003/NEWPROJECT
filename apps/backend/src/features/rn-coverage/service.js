const { CARE_ROLES } = require("../../../../../shared/care-calculations");

const { listShifts, resolveShiftDate } = require("../shifts/service");
const {
  formatTimeFromMinutes,
  getDateByOffset,
  listDateRange,
  parseTimeToMinutes
} = require("../../utils/schedule");

const WEEKDAY_LABELS = Object.freeze([
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
]);

function isOvernightShift(shift) {
  return parseTimeToMinutes(shift.endTime) <= parseTimeToMinutes(shift.startTime);
}

function isRnShift(shift) {
  return String(shift.role || "").trim().toUpperCase() === CARE_ROLES.RN;
}

function shiftCoversHourOnDate(shift, selectedDate, hour) {
  const startMinutes = parseTimeToMinutes(shift.startTime);
  const endMinutes = parseTimeToMinutes(shift.endTime);
  const hourStart = hour * 60;
  const overnight = endMinutes <= startMinutes;

  if (shift.shiftDate === selectedDate) {
    if (!overnight) {
      return hourStart >= startMinutes && hourStart < endMinutes;
    }

    return hourStart >= startMinutes;
  }

  if (!overnight) {
    return false;
  }

  return getDateByOffset(shift.shiftDate, 1) === selectedDate && hourStart < endMinutes;
}

function buildCoverageGaps(hourlyCoverage) {
  const gaps = [];
  let activeGapStartHour = null;

  hourlyCoverage.forEach((hourItem, index) => {
    if (!hourItem.hasRn && activeGapStartHour === null) {
      activeGapStartHour = index;
      return;
    }

    if (hourItem.hasRn && activeGapStartHour !== null) {
      gaps.push({
        startHour: activeGapStartHour,
        endHour: index,
        startTime: formatTimeFromMinutes(activeGapStartHour * 60),
        endTime: formatTimeFromMinutes(index * 60, { allow24HourBoundary: true })
      });
      activeGapStartHour = null;
    }
  });

  if (activeGapStartHour !== null) {
    gaps.push({
      startHour: activeGapStartHour,
      endHour: 24,
      startTime: formatTimeFromMinutes(activeGapStartHour * 60),
      endTime: "24:00"
    });
  }

  return gaps;
}

function getWeekdayLabel(dateString) {
  const [year, month, day] = String(dateString || "")
    .split("-")
    .map((part) => Number(part));
  const date = new Date(Date.UTC(year, (month || 1) - 1, day || 1));
  return WEEKDAY_LABELS[date.getUTCDay()] || "";
}

function formatNarrativeTime(timeString) {
  const totalMinutes = parseTimeToMinutes(timeString === "24:00" ? "00:00" : timeString);
  const normalizedHours = Math.floor(totalMinutes / 60);
  const normalizedMinutes = totalMinutes % 60;
  const meridiem = normalizedHours >= 12 ? "pm" : "am";
  const hour12 = normalizedHours % 12 === 0 ? 12 : normalizedHours % 12;

  if (normalizedMinutes === 0) {
    return `${hour12}${meridiem}`;
  }

  return `${hour12}:${String(normalizedMinutes).padStart(2, "0")}${meridiem}`;
}

function getGapDurationHours(gap) {
  return Math.max(0, Number(gap?.endHour) - Number(gap?.startHour));
}

function buildGapSummary(gap, dateString) {
  if (!gap) {
    return null;
  }

  const weekdayLabel = getWeekdayLabel(dateString);
  const rangeLabel = `${formatNarrativeTime(gap.startTime)}-${formatNarrativeTime(
    gap.endTime === "24:00" ? "00:00" : gap.endTime
  )}`;

  return {
    ...gap,
    date: dateString,
    weekdayLabel,
    durationHours: getGapDurationHours(gap),
    rangeLabel,
    narrative: `No RN rostered ${rangeLabel} ${weekdayLabel}`.trim()
  };
}

function getWorstGap(gaps, dateString) {
  return gaps.reduce((worstGap, gap) => {
    const nextGap = buildGapSummary(gap, dateString);
    if (!worstGap || nextGap.durationHours > worstGap.durationHours) {
      return nextGap;
    }

    return worstGap;
  }, null);
}

function buildHourlyCoverage(selectedDate) {
  const rnShifts = listShifts().filter((shift) => {
    if (!isRnShift(shift)) {
      return false;
    }

    return shift.shiftDate === selectedDate || getDateByOffset(shift.shiftDate, 1) === selectedDate;
  });

  return Array.from({ length: 24 }, (_, hour) => {
    const coveringShifts = rnShifts.filter((shift) => shiftCoversHourOnDate(shift, selectedDate, hour));

    return {
      hour,
      label: formatTimeFromMinutes(hour * 60),
      startTime: formatTimeFromMinutes(hour * 60),
      endTime: formatTimeFromMinutes((hour + 1) * 60, { allow24HourBoundary: hour + 1 === 24 }),
      hasRn: coveringShifts.length > 0,
      coveringShiftCount: coveringShifts.length
    };
  });
}

function buildDailyCoverage(selectedDate) {
  const hourlyCoverage = buildHourlyCoverage(selectedDate);
  const gaps = buildCoverageGaps(hourlyCoverage);
  const firstGap = buildGapSummary(gaps[0] || null, selectedDate);
  const worstGap = getWorstGap(gaps, selectedDate);

  return {
    date: selectedDate,
    hasFullCoverage: gaps.length === 0,
    coveredHourCount: hourlyCoverage.filter((hour) => hour.hasRn).length,
    gapHourCount: hourlyCoverage.filter((hour) => !hour.hasRn).length,
    hourlyCoverage,
    gaps,
    firstGap,
    worstGap,
    alertMessage: firstGap
      ? `${firstGap.narrative}.`
      : "RN rostered for every hour of the day."
  };
}

function getRnCoverage(options = {}) {
  const selectedDate = resolveShiftDate(options.date, options.now);
  const today = buildDailyCoverage(selectedDate);
  const dates = listDateRange(selectedDate, 7);
  const days = dates.map((date) => buildDailyCoverage(date));
  const daysWithGaps = days.filter((day) => !day.hasFullCoverage);
  const worstGap = daysWithGaps.reduce((currentWorstGap, day) => {
    if (!day.worstGap) {
      return currentWorstGap;
    }

    if (!currentWorstGap || day.worstGap.durationHours > currentWorstGap.durationHours) {
      return day.worstGap;
    }

    return currentWorstGap;
  }, null);

  return {
    date: selectedDate,
    today,
    sevenDaySummary: {
      startDate: dates[0] || selectedDate,
      endDate: dates.at(-1) || selectedDate,
      days,
      daysWithGaps,
      firstGapDay: daysWithGaps[0] || null,
      worstGap
    }
  };
}

module.exports = {
  getRnCoverage,
  buildDailyCoverage,
  buildCoverageGaps,
  buildGapSummary,
  shiftCoversHourOnDate,
  isOvernightShift
};
