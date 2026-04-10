const {
  DAILY_TOTAL_MINUTES_PER_RESIDENT,
  RN_MINUTES_PER_RESIDENT,
  SHORTFALL_PENALTY_PER_RESIDENT_DAY,
  RAG_THRESHOLDS
} = require("../constants");

const CARE_ROLES = Object.freeze({
  RN: "RN",
  EN: "EN",
  PCW: "PCW"
});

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

function sumMinutesByFilter(shifts, predicate) {
  return shifts.reduce((sum, shift) => {
    if (!predicate(shift)) {
      return sum;
    }

    return sum + toNonNegativeNumber(shift.minutes);
  }, 0);
}

function getRagStatus(complianceRatio) {
  if (complianceRatio < RAG_THRESHOLDS.RED_MAX_EXCLUSIVE) {
    return "RED";
  }

  if (complianceRatio >= RAG_THRESHOLDS.GREEN_MIN_INCLUSIVE) {
    return "GREEN";
  }

  return "AMBER";
}

function calculateDailyCompliance(input) {
  const residentCount = Number(input?.residentCount);
  if (!Number.isFinite(residentCount) || residentCount < 0) {
    throw new Error("residentCount must be a non-negative number.");
  }

  const shifts = Array.isArray(input?.shifts) ? input.shifts : [];
  const dailyTotalTarget = residentCount * DAILY_TOTAL_MINUTES_PER_RESIDENT;
  const rnMinimum = residentCount * RN_MINUTES_PER_RESIDENT;

  const totalCareMinutes = sumMinutesByFilter(shifts, () => true);

  const rnMinutes = sumMinutesByFilter(shifts, (shift) => {
    return normalizeRole(shift.role) === CARE_ROLES.RN;
  });

  const agencyMinutes = sumMinutesByFilter(shifts, (shift) => {
    const role = normalizeRole(shift.role);
    return (
      Boolean(shift.isAgency) &&
      (role === CARE_ROLES.RN || role === CARE_ROLES.EN || role === CARE_ROLES.PCW)
    );
  });

  const totalComplianceRatio = dailyTotalTarget === 0 ? 1 : totalCareMinutes / dailyTotalTarget;
  const rnComplianceRatio = rnMinimum === 0 ? 1 : rnMinutes / rnMinimum;
  const complianceRatio =
    residentCount === 0 ? 1 : Math.min(totalComplianceRatio, rnComplianceRatio);
  const ragStatus = getRagStatus(complianceRatio);
  const totalShortfallMinutes = Math.max(0, dailyTotalTarget - totalCareMinutes);
  const rnShortfallMinutes = Math.max(0, rnMinimum - rnMinutes);
  const shortfallMinutes = residentCount === 0 ? 0 : Math.max(0, dailyTotalTarget * (1 - complianceRatio));
  const penalty =
    residentCount === 0 || ragStatus !== "RED"
      ? 0
      : (shortfallMinutes / DAILY_TOTAL_MINUTES_PER_RESIDENT) *
        SHORTFALL_PENALTY_PER_RESIDENT_DAY;

  return {
    residentCount,
    targets: {
      dailyTotalTarget,
      rnMinimum
    },
    minutes: {
      totalCareMinutes,
      rnMinutes,
      agencyMinutes,
      totalShortfallMinutes,
      rnShortfallMinutes,
      shortfallMinutes
    },
    compliance: {
      ratio: complianceRatio,
      percentage: complianceRatio * 100,
      totalRatio: totalComplianceRatio,
      totalPercentage: totalComplianceRatio * 100,
      rnRatio: rnComplianceRatio,
      rnPercentage: rnComplianceRatio * 100,
      ragStatus,
      isCompliant: complianceRatio >= 1
    },
    penalty
  };
}

module.exports = {
  CARE_ROLES,
  calculateDailyCompliance,
  getRagStatus
};
