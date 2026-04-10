const { CARE_ROLES, calculateDailyCompliance } = require("../../../../../shared/care-calculations");

const { listShifts, resolveShiftDate } = require("../shifts/service");
const { getFacility } = require("../facilities/service");
const { getRnCoverage } = require("../rn-coverage/service");

const RECENT_LOOKBACK_DAYS = 7;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const ROLE_PRIORITY = [CARE_ROLES.RN, CARE_ROLES.EN, CARE_ROLES.PCW];

function toUtcTimestamp(dateString) {
  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  return Date.UTC(year, month - 1, day);
}

function getDateByOffset(dateString, dayOffset) {
  const timestamp = toUtcTimestamp(dateString) + dayOffset * MILLISECONDS_PER_DAY;
  const date = new Date(timestamp);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function toNonNegativeNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return number;
}

function toGapMinutes(value) {
  return Math.max(0, Math.ceil(toNonNegativeNumber(value)));
}

function getNormalizedShifts() {
  return listShifts().reduce((normalizedShifts, shift) => {
    normalizedShifts.push({
      date: shift.shiftDate,
      role: shift.role,
      isAgency: Boolean(shift.isAgency),
      minutes: shift.minutes
    });

    return normalizedShifts;
  }, []);
}

function getSelectedDayShifts(selectedDate, normalizedShifts) {
  return normalizedShifts
    .filter((shift) => shift.date === selectedDate)
    .map((shift) => ({
      role: shift.role,
      isAgency: shift.isAgency,
      minutes: shift.minutes
    }));
}

function buildRoleTotals() {
  return {
    [CARE_ROLES.RN]: 0,
    [CARE_ROLES.EN]: 0,
    [CARE_ROLES.PCW]: 0
  };
}

function getRecentRoleRecommendation(selectedDate, normalizedShifts) {
  const recentStartDate = getDateByOffset(selectedDate, -(RECENT_LOOKBACK_DAYS - 1));
  const recentTotals = buildRoleTotals();
  const todayTotals = buildRoleTotals();

  normalizedShifts.forEach((shift) => {
    if (shift.date < recentStartDate || shift.date > selectedDate) {
      return;
    }

    if (!ROLE_PRIORITY.includes(shift.role)) {
      return;
    }

    const minutes = toNonNegativeNumber(shift.minutes);
    recentTotals[shift.role] += minutes;

    if (shift.date === selectedDate) {
      todayTotals[shift.role] += minutes;
    }
  });

  let recommendedRole = ROLE_PRIORITY[0];
  let highestDeficit = -Infinity;

  ROLE_PRIORITY.forEach((role) => {
    const recentAverage = recentTotals[role] / RECENT_LOOKBACK_DAYS;
    const deficit = recentAverage - todayTotals[role];

    if (deficit > highestDeficit) {
      highestDeficit = deficit;
      recommendedRole = role;
    }
  });

  if (highestDeficit > 0) {
    return recommendedRole;
  }

  let highestRecentTotal = -Infinity;
  ROLE_PRIORITY.forEach((role) => {
    const recentTotal = recentTotals[role];
    if (recentTotal > highestRecentTotal) {
      highestRecentTotal = recentTotal;
      recommendedRole = role;
    }
  });

  return recommendedRole;
}

function buildBaseAlertMessage({ status, totalMinutesGap, rnMinutesGap, recommendedRole }) {
  if (status === "ON_TRACK") {
    return "You are on track today.";
  }

  if (rnMinutesGap > 0 && totalMinutesGap === 0) {
    return `Action needed: add ${rnMinutesGap} RN minutes to reach today's minimum.`;
  }

  if (rnMinutesGap > 0 && totalMinutesGap > 0) {
    return `Action needed: add ${totalMinutesGap} total care minutes, including at least ${rnMinutesGap} RN minutes.`;
  }

  if (recommendedRole === CARE_ROLES.RN) {
    return `Action needed: add ${totalMinutesGap} total care minutes. Prioritise RN coverage first.`;
  }

  return `Action needed: add ${totalMinutesGap} total care minutes. Prioritise ${recommendedRole} coverage.`;
}

function buildAlertMessage({
  hasRnCoverageGap,
  totalMinutesGap,
  rnMinutesGap,
  recommendedRole,
  rnCoverageMessage
}) {
  const hasCareMinuteGap = totalMinutesGap > 0 || rnMinutesGap > 0;
  if (!hasCareMinuteGap && !hasRnCoverageGap) {
    return "You are on track today.";
  }

  if (!hasCareMinuteGap && hasRnCoverageGap) {
    return `Action needed: ${rnCoverageMessage}`;
  }

  const baseMessage = buildBaseAlertMessage({
    status: "ACTION_NEEDED",
    totalMinutesGap,
    rnMinutesGap,
    recommendedRole
  });

  if (!hasRnCoverageGap) {
    return baseMessage;
  }

  return `${baseMessage} ${rnCoverageMessage}`;
}

function getDailyAlert(options = {}) {
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();
  const date = resolveShiftDate(options.date, now);

  const { residentCount } = getFacility();
  const normalizedShifts = getNormalizedShifts();
  const selectedDayShifts = getSelectedDayShifts(date, normalizedShifts);
  const rnCoverage = getRnCoverage({
    date,
    now
  }).today;

  const dailyResult = calculateDailyCompliance({
    residentCount,
    shifts: selectedDayShifts
  });

  const rawTotalGap = dailyResult.targets.dailyTotalTarget - dailyResult.minutes.totalCareMinutes;
  const rawRnGap = dailyResult.targets.rnMinimum - dailyResult.minutes.rnMinutes;

  const totalMinutesGap = toGapMinutes(rawTotalGap);
  const rnMinutesGap = toGapMinutes(rawRnGap);
  const hasRnCoverageGap = !rnCoverage.hasFullCoverage;
  const status =
    totalMinutesGap === 0 && rnMinutesGap === 0 && !hasRnCoverageGap ? "ON_TRACK" : "ACTION_NEEDED";

  let recommendedRole = null;
  let recommendedExtraMinutes = 0;

  if (status === "ACTION_NEEDED") {
    if (rnMinutesGap > 0 || hasRnCoverageGap) {
      recommendedRole = CARE_ROLES.RN;
    } else {
      recommendedRole = getRecentRoleRecommendation(date, normalizedShifts);
    }

    recommendedExtraMinutes = Math.max(totalMinutesGap, rnMinutesGap);
  }

  return {
    date,
    status,
    totalMinutesGap,
    rnMinutesGap,
    hasRnCoverageGap,
    rnCoverageMessage: rnCoverage.alertMessage,
    rnCoverageGapCount: rnCoverage.gaps.length,
    rnCoverageFirstGap: rnCoverage.firstGap,
    recommendedRole,
    recommendedExtraMinutes,
    message: buildAlertMessage({
      totalMinutesGap,
      rnMinutesGap,
      recommendedRole,
      hasRnCoverageGap,
      rnCoverageMessage: rnCoverage.alertMessage
    })
  };
}

module.exports = {
  getDailyAlert,
  getRecentRoleRecommendation
};
