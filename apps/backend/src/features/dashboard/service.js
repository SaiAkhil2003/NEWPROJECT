const {
  CARE_ROLES,
  calculateDailyCompliance
} = require("../../../../../shared/care-calculations");

const { getFacility } = require("../facilities/service");
const { listShiftsByDate } = require("../shifts/service");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_TREND_DAYS = 14;
const MAX_TREND_DAYS = 60;

function toUtcTimestamp(dateString) {
  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  return Date.UTC(year, month - 1, day);
}

function getDateByOffset(dateString, dayOffset) {
  const timestamp = toUtcTimestamp(dateString) + dayOffset * 24 * 60 * 60 * 1000;
  const date = new Date(timestamp);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate()
  ).padStart(2, "0")}`;
}

function getTodayDateString(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, "0");
  const day = String(referenceDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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

function resolveSelectedDate(date, referenceDate = new Date()) {
  const normalizedDate = String(date || "").trim();
  if (!normalizedDate) {
    return getTodayDateString(referenceDate);
  }

  if (!isValidDateString(normalizedDate)) {
    throw new Error("date must be in YYYY-MM-DD format.");
  }

  return normalizedDate;
}

function resolveTrendDays(daysInput) {
  if (daysInput === undefined || daysInput === null || String(daysInput).trim() === "") {
    return DEFAULT_TREND_DAYS;
  }

  const parsed = Number(daysInput);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > MAX_TREND_DAYS) {
    throw new Error(`days must be an integer between 1 and ${MAX_TREND_DAYS}.`);
  }

  return parsed;
}

function getComplianceTier(percentage) {
  const value = Number(percentage);
  if (!Number.isFinite(value)) {
    return "NON_COMPLIANT";
  }

  if (value >= 100) {
    return "COMPLIANT";
  }

  if (value >= 85) {
    return "AT_RISK";
  }

  return "NON_COMPLIANT";
}

function getNormalizedShiftsForDate(selectedDate) {
  return listShiftsByDate(selectedDate).reduce((normalizedShifts, shift) => {
    normalizedShifts.push({
      role: shift.role,
      isAgency: Boolean(shift.isAgency),
      minutes: shift.minutes
    });
    return normalizedShifts;
  }, []);
}

function normalizeRole(role) {
  return String(role || "")
    .trim()
    .toUpperCase();
}

function toNonNegativeNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return number;
}

function sumRoleMinutes(shifts, roleToMatch) {
  return shifts.reduce((sum, shift) => {
    if (normalizeRole(shift.role) !== roleToMatch) {
      return sum;
    }

    return sum + toNonNegativeNumber(shift.minutes);
  }, 0);
}

function getStaffBreakdown(shifts, agencyMinutes) {
  return {
    RN: sumRoleMinutes(shifts, CARE_ROLES.RN),
    EN: sumRoleMinutes(shifts, CARE_ROLES.EN),
    PCW: sumRoleMinutes(shifts, CARE_ROLES.PCW),
    Agency: toNonNegativeNumber(agencyMinutes)
  };
}

function getDashboardData(options = {}) {
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();
  const selectedDate = resolveSelectedDate(options.date, now);
  const facility = getFacility();
  const normalizedShifts = getNormalizedShiftsForDate(selectedDate);

  const complianceResult = calculateDailyCompliance({
    residentCount: facility.residentCount,
    shifts: normalizedShifts
  });

  const { targets, minutes, compliance } = complianceResult;

  return {
    generatedAt: now.toISOString(),
    totalCareMinutes: minutes.totalCareMinutes,
    dailyTotalTarget: targets.dailyTotalTarget,
    rnMinutes: minutes.rnMinutes,
    rnMinimum: targets.rnMinimum,
    compliancePercentage: compliance.percentage,
    totalCompliancePercentage: compliance.totalPercentage,
    rnCompliancePercentage: compliance.rnPercentage,
    ragStatus: compliance.ragStatus,
    isCompliant: compliance.isCompliant,
    agencyMinutes: minutes.agencyMinutes,
    shortfallMinutes: minutes.shortfallMinutes,
    dailyPenaltyAmount: complianceResult.penalty,
    staffBreakdown: getStaffBreakdown(normalizedShifts, minutes.agencyMinutes)
  };
}

function getDashboardTrendData(options = {}) {
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();
  const endDate = resolveSelectedDate(options.endDate, now);
  const days = resolveTrendDays(options.days);
  const points = [];

  for (let dayOffset = -(days - 1); dayOffset <= 0; dayOffset += 1) {
    const date = getDateByOffset(endDate, dayOffset);
    const dayData = getDashboardData({
      date,
      now
    });

    points.push({
      date,
      compliancePercentage: dayData.compliancePercentage,
      rnCompliancePercentage: dayData.rnCompliancePercentage,
      totalCareMinutes: dayData.totalCareMinutes,
      dailyTotalTarget: dayData.dailyTotalTarget,
      ragStatus: dayData.ragStatus,
      complianceTier: getComplianceTier(dayData.compliancePercentage)
    });
  }

  return {
    startDate: points[0]?.date || endDate,
    endDate,
    days,
    points
  };
}

function getDashboardTestData() {
  return getDashboardData();
}

module.exports = {
  getDashboardData,
  getDashboardTrendData,
  getDashboardTestData,
  getTodayDateString,
  resolveSelectedDate,
  resolveTrendDays,
  getComplianceTier
};
