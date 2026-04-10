const {
  calculateDailyCompliance,
  getRagStatus
} = require("../../../../../shared/care-calculations");
const {
  DAILY_TOTAL_MINUTES_PER_RESIDENT,
  SHORTFALL_PENALTY_PER_RESIDENT_DAY
} = require("../../../../../shared/constants");

const { getFacility } = require("../facilities/service");
const { listShifts, resolveShiftDate } = require("../shifts/service");

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_RELIABLE_PROJECTION_DAYS = 7;
const SHIFT_MINUTES = 480;
const LOW_DATA_PROJECTION_MESSAGE = "Not enough data for reliable projection";

function parseDateString(dateString) {
  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  return { year, month, day };
}

function toUtcTimestamp(dateString) {
  const { year, month, day } = parseDateString(dateString);
  return Date.UTC(year, month - 1, day);
}

function getQuarterRange(dateString) {
  const { year, month } = parseDateString(dateString);
  const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const quarterEndMonth = quarterStartMonth + 2;

  const quarterStart = `${year}-${String(quarterStartMonth).padStart(2, "0")}-01`;
  const quarterEndDate = new Date(Date.UTC(year, quarterEndMonth, 0));
  const quarterEnd = `${quarterEndDate.getUTCFullYear()}-${String(quarterEndDate.getUTCMonth() + 1).padStart(2, "0")}-${String(quarterEndDate.getUTCDate()).padStart(2, "0")}`;

  return {
    quarterStart,
    quarterEnd
  };
}

function getInclusiveDayCount(startDate, endDate) {
  return Math.floor((toUtcTimestamp(endDate) - toUtcTimestamp(startDate)) / MILLISECONDS_PER_DAY) + 1;
}

function getDateByOffset(dateString, dayOffset) {
  const timestamp = toUtcTimestamp(dateString) + dayOffset * MILLISECONDS_PER_DAY;
  const date = new Date(timestamp);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate()
  ).padStart(2, "0")}`;
}

function toNonNegativeNumber(value, fieldName) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${fieldName} must be a non-negative number.`);
  }

  return parsed;
}

function getNormalizedQuarterShifts(quarterStart, selectedDate) {
  return listShifts().reduce((normalizedShifts, shift) => {
    if (shift.shiftDate < quarterStart || shift.shiftDate > selectedDate) {
      return normalizedShifts;
    }

    normalizedShifts.push({
      date: shift.shiftDate,
      role: shift.role,
      isAgency: Boolean(shift.isAgency),
      minutes: shift.minutes
    });

    return normalizedShifts;
  }, []);
}

function groupShiftsByDate(normalizedShifts) {
  return normalizedShifts.reduce((shiftsByDate, shift) => {
    if (!shiftsByDate.has(shift.date)) {
      shiftsByDate.set(shift.date, []);
    }

    shiftsByDate.get(shift.date).push({
      role: shift.role,
      isAgency: shift.isAgency,
      minutes: shift.minutes
    });

    return shiftsByDate;
  }, new Map());
}

function getProjectionStatus(complianceRatio) {
  return getRagStatus(complianceRatio);
}

function getProjectedPenaltyAmount(projectedShortfallMinutes, status) {
  if (projectedShortfallMinutes <= 0 || status !== "RED") {
    return 0;
  }

  return (
    (projectedShortfallMinutes / DAILY_TOTAL_MINUTES_PER_RESIDENT) *
    SHORTFALL_PENALTY_PER_RESIDENT_DAY
  );
}

function buildStatusMessage(projectedShortfallMinutes) {
  return projectedShortfallMinutes === 0 ? "On track - no penalty projected" : "";
}

function getQuarterActuals({ quarterStart, selectedDate, residentCount }) {
  const normalizedQuarterShifts = getNormalizedQuarterShifts(quarterStart, selectedDate);
  const shiftsByDate = groupShiftsByDate(normalizedQuarterShifts);
  const daysElapsed = getInclusiveDayCount(quarterStart, selectedDate);

  let totalCareMinutes = 0;
  let nonCompliantDaysSoFar = 0;

  for (let dayOffset = 0; dayOffset < daysElapsed; dayOffset += 1) {
    const date = getDateByOffset(quarterStart, dayOffset);
    const dailyResult = calculateDailyCompliance({
      residentCount,
      shifts: shiftsByDate.get(date) || []
    });

    totalCareMinutes += dailyResult.minutes.totalCareMinutes;
    if (!dailyResult.compliance.isCompliant) {
      nonCompliantDaysSoFar += 1;
    }
  }

  return {
    daysElapsed,
    totalCareMinutes,
    nonCompliantDaysSoFar
  };
}

function buildWhatIfScenario(input = {}) {
  const extraShiftsPerWeek = toNonNegativeNumber(
    input.extraShiftsPerWeek ?? 0,
    "extraShiftsPerWeek"
  );
  const daysRemaining = toNonNegativeNumber(input.daysRemaining ?? 0, "daysRemaining");
  const projectedTotalMinutes = toNonNegativeNumber(
    input.projectedTotalMinutes ?? 0,
    "projectedTotalMinutes"
  );
  const projectedTargetMinutes = toNonNegativeNumber(
    input.projectedTargetMinutes ?? 0,
    "projectedTargetMinutes"
  );
  const currentProjectedPenaltyAmount = toNonNegativeNumber(
    input.currentProjectedPenaltyAmount ?? 0,
    "currentProjectedPenaltyAmount"
  );

  const extraMinutesPerWeek = extraShiftsPerWeek * SHIFT_MINUTES;
  const weeksRemaining = daysRemaining / 7;
  const extraMinutesTotal = extraMinutesPerWeek * weeksRemaining;
  const nextProjectedTotalMinutes = projectedTotalMinutes + extraMinutesTotal;
  const nextProjectedShortfallMinutes = Math.max(0, projectedTargetMinutes - nextProjectedTotalMinutes);
  const nextProjectedComplianceRatio =
    projectedTargetMinutes === 0 ? 1 : nextProjectedTotalMinutes / projectedTargetMinutes;
  const status = getProjectionStatus(nextProjectedComplianceRatio);
  const nextProjectedPenaltyAmount = getProjectedPenaltyAmount(
    nextProjectedShortfallMinutes,
    status
  );

  return {
    extraShiftsPerWeek,
    shiftMinutes: SHIFT_MINUTES,
    daysRemaining,
    weeksRemaining,
    extraMinutesPerWeek,
    extraMinutesRemaining: extraMinutesTotal,
    extraMinutesTotal,
    projectedTotalMinutes: nextProjectedTotalMinutes,
    newProjectedTotalMinutes: nextProjectedTotalMinutes,
    projectedCompliancePercentage: nextProjectedComplianceRatio * 100,
    newProjectedCompliancePercentage: nextProjectedComplianceRatio * 100,
    projectedShortfallMinutes: nextProjectedShortfallMinutes,
    projectedPenaltyAmount: nextProjectedPenaltyAmount,
    status,
    penaltySaved: Math.max(0, currentProjectedPenaltyAmount - nextProjectedPenaltyAmount),
    isOnTrack: nextProjectedShortfallMinutes === 0,
    statusMessage: buildStatusMessage(nextProjectedShortfallMinutes)
  };
}

function getQuarterForecastData(options = {}) {
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();
  const selectedDate = resolveShiftDate(options.date, now);
  const { quarterStart, quarterEnd } = getQuarterRange(selectedDate);

  const totalQuarterDays = getInclusiveDayCount(quarterStart, quarterEnd);

  const { residentCount } = getFacility();
  const dailyTotalTarget = residentCount * DAILY_TOTAL_MINUTES_PER_RESIDENT;

  const {
    daysElapsed: actualDaysElapsed,
    totalCareMinutes,
    nonCompliantDaysSoFar
  } = getQuarterActuals({
    quarterStart,
    selectedDate,
    residentCount
  });
  const daysRemaining = totalQuarterDays - actualDaysElapsed;

  const targetMinutesElapsed = dailyTotalTarget * actualDaysElapsed;
  const quarterTargetMinutes = dailyTotalTarget * totalQuarterDays;
  const averageDailyMinutes = actualDaysElapsed === 0 ? 0 : totalCareMinutes / actualDaysElapsed;
  const projectedTotalMinutes = totalCareMinutes + averageDailyMinutes * daysRemaining;

  const currentComplianceRatio = targetMinutesElapsed === 0 ? 1 : totalCareMinutes / targetMinutesElapsed;
  const currentShortfallMinutes = Math.max(0, targetMinutesElapsed - totalCareMinutes);
  const currentStatus = getProjectionStatus(currentComplianceRatio);
  const penaltyAccruedAmount = getProjectedPenaltyAmount(currentShortfallMinutes, currentStatus);
  const projectedComplianceRatio = quarterTargetMinutes === 0 ? 1 : projectedTotalMinutes / quarterTargetMinutes;
  const projectedShortfallMinutes = Math.max(0, quarterTargetMinutes - projectedTotalMinutes);
  const status = getProjectionStatus(projectedComplianceRatio);
  const projectedPenaltyAmount = getProjectedPenaltyAmount(projectedShortfallMinutes, status);
  const isProjectionReliable = actualDaysElapsed >= MIN_RELIABLE_PROJECTION_DAYS;
  const projectedNonCompliantDays =
    nonCompliantDaysSoFar + (projectedComplianceRatio >= 1 ? 0 : daysRemaining);
  const requiredMinutesPerDayToRecover =
    projectedShortfallMinutes === 0 || daysRemaining === 0
      ? 0
      : projectedShortfallMinutes / daysRemaining;

  const whatIfScenario = buildWhatIfScenario({
    extraShiftsPerWeek: options.extraShiftsPerWeek ?? 3,
    daysRemaining,
    projectedTotalMinutes,
    projectedTargetMinutes: quarterTargetMinutes,
    currentProjectedPenaltyAmount: projectedPenaltyAmount
  });

  return {
    quarterStart,
    quarterEnd,
    quarterDayCount: totalQuarterDays,
    residentCount,
    minutesPerResidentPerDayTarget: DAILY_TOTAL_MINUTES_PER_RESIDENT,
    penaltyRatePerResidentDayShortfall: SHORTFALL_PENALTY_PER_RESIDENT_DAY,
    daysElapsed: actualDaysElapsed,
    daysRemaining,
    totalMinutesSoFar: totalCareMinutes,
    currentTargetMinutes: targetMinutesElapsed,
    currentShortfallMinutes,
    currentStatus,
    penaltyAccruedAmount,
    dailyAverageActualMinutes: averageDailyMinutes,
    nonCompliantDaysSoFar,
    projectedNonCompliantDays,
    isProjectionReliable,
    projectionMessage: isProjectionReliable
      ? buildStatusMessage(projectedShortfallMinutes)
      : LOW_DATA_PROJECTION_MESSAGE,
    projectedTotalMinutes,
    projectedTargetMinutes: quarterTargetMinutes,
    projectedShortfallMinutes,
    projectedPenaltyAmount,
    status,
    isOnTrack: projectedShortfallMinutes === 0,
    statusMessage: buildStatusMessage(projectedShortfallMinutes),
    currentCompliancePercentage: currentComplianceRatio * 100,
    projectedCompliancePercentage: projectedComplianceRatio * 100,
    dollarValueAtRisk: projectedPenaltyAmount,
    extraMinutesPerDayNeeded: requiredMinutesPerDayToRecover,
    requiredMinutesPerDayToRecover,
    whatIfScenario
  };
}

module.exports = {
  buildWhatIfScenario,
  getQuarterForecastData,
  getQuarterRange,
  getInclusiveDayCount
};
