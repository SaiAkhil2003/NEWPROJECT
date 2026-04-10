const test = require("node:test");
const assert = require("node:assert/strict");

const { createShift, resetShiftDataForTests } = require("../../src/features/shifts/service");
const { getStaffById, resetStaffDataForTests } = require("../../src/features/staff/service");
const {
  buildWhatIfScenario,
  getQuarterForecastData
} = require("../../src/features/forecast/service");
const { addMinutesToTime } = require("../../src/utils/schedule");

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, message || `${actual} !== ${expected}`);
}

function createDateRange(startDate, endDate) {
  const dates = [];
  const current = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  while (current <= end) {
    const year = current.getUTCFullYear();
    const month = String(current.getUTCMonth() + 1).padStart(2, "0");
    const day = String(current.getUTCDate()).padStart(2, "0");
    dates.push(`${year}-${month}-${day}`);
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
}

function addShiftDays({ startDate, endDate, minutesPerDay }) {
  createDateRange(startDate, endDate).forEach((date) => {
    let remainingMinutes = minutesPerDay;
    let segmentIndex = 0;
    const startTimes = ["00:00", "06:00", "12:00", "18:00", "08:00", "14:00"];

    while (remainingMinutes > 0) {
      const segmentMinutes = Math.min(remainingMinutes, 720);
      const startTime = startTimes[segmentIndex % startTimes.length];

      createShift(
        {
          staffId: "staff-rn-1",
          date,
          startTime,
          endTime: addMinutesToTime(startTime, segmentMinutes)
        },
        {
          staffExists: () => true,
          getStaffSnapshot: getStaffById
        }
      );

      remainingMinutes -= segmentMinutes;
      segmentIndex += 1;
    }
  });
}

test.beforeEach(() => {
  resetStaffDataForTests();
  resetShiftDataForTests();
});

test("uses the corrected quarter projection math once at least seven days are available", () => {
  addShiftDays({
    startDate: "2026-01-01",
    endDate: "2026-01-10",
    minutesPerDay: 7000
  });

  const forecast = getQuarterForecastData({
    date: "2026-01-10"
  });

  assert.equal(forecast.quarterStart, "2026-01-01");
  assert.equal(forecast.quarterEnd, "2026-03-31");
  assert.equal(forecast.daysElapsed, 10);
  assert.equal(forecast.daysRemaining, 80);
  assert.equal(forecast.isProjectionReliable, true);
  assert.equal(forecast.projectionMessage, "");
  assertClose(forecast.currentCompliancePercentage, 93.02325581395348);
  assertClose(forecast.projectedCompliancePercentage, 93.02325581395348);
  assert.equal(forecast.totalMinutesSoFar, 70000);
  assert.equal(forecast.projectedTotalMinutes, 630000);
  assert.equal(forecast.projectedTargetMinutes, 677250);
  assert.equal(forecast.projectedShortfallMinutes, 47250);
  assert.equal(forecast.currentStatus, "AMBER");
  assert.equal(forecast.penaltyAccruedAmount, 0);
  assert.equal(forecast.status, "AMBER");
  assert.equal(forecast.projectedPenaltyAmount, 0);
  assert.equal(forecast.dollarValueAtRisk, forecast.projectedPenaltyAmount);
  assert.equal(forecast.nonCompliantDaysSoFar, 10);
  assert.equal(forecast.projectedNonCompliantDays, 90);
  assert.equal(forecast.dailyAverageActualMinutes, 7000);
});

test("treats fewer than seven elapsed days as unreliable projection data", () => {
  addShiftDays({
    startDate: "2026-01-01",
    endDate: "2026-01-05",
    minutesPerDay: 7525
  });

  const forecast = getQuarterForecastData({
    date: "2026-01-05"
  });

  assert.equal(forecast.daysElapsed, 5);
  assert.equal(forecast.isProjectionReliable, false);
  assert.equal(forecast.projectionMessage, "Not enough data for reliable projection");
  assert.equal(forecast.nonCompliantDaysSoFar, 0);
  assertClose(forecast.currentCompliancePercentage, 100);
  assertClose(forecast.projectedCompliancePercentage, 100);
  assert.equal(forecast.projectedShortfallMinutes, 0);
});

test("returns projected shortfall penalty when no shifts are recorded in the quarter", () => {
  const forecast = getQuarterForecastData({
    date: "2026-01-15"
  });

  assert.equal(forecast.isProjectionReliable, true);
  assert.equal(forecast.totalMinutesSoFar, 0);
  assert.equal(forecast.nonCompliantDaysSoFar, 15);
  assert.equal(forecast.projectedNonCompliantDays, 90);
  assert.equal(forecast.currentCompliancePercentage, 0);
  assert.equal(forecast.projectedCompliancePercentage, 0);
  assert.equal(forecast.projectedShortfallMinutes, 677250);
  assert.equal(forecast.dollarValueAtRisk, 99666);
  assert.equal(forecast.requiredMinutesPerDayToRecover, 9030);
});

test("marks an on-track forecast only after the data is reliable", () => {
  addShiftDays({
    startDate: "2026-01-01",
    endDate: "2026-01-08",
    minutesPerDay: 7525
  });

  const forecast = getQuarterForecastData({
    date: "2026-01-08"
  });

  assert.equal(forecast.isProjectionReliable, true);
  assert.equal(forecast.isOnTrack, true);
  assert.equal(forecast.projectionMessage, "On track - no penalty projected");
  assert.equal(forecast.statusMessage, "On track - no penalty projected");
  assert.equal(forecast.nonCompliantDaysSoFar, 0);
  assert.equal(forecast.projectedNonCompliantDays, 0);
  assert.equal(forecast.dollarValueAtRisk, 0);
  assert.equal(forecast.requiredMinutesPerDayToRecover, 0);
});

test("projects a red pace accurately after seven elapsed days", () => {
  addShiftDays({
    startDate: "2026-01-01",
    endDate: "2026-01-08",
    minutesPerDay: 6000
  });

  const forecast = getQuarterForecastData({
    date: "2026-01-08"
  });

  assert.equal(forecast.isProjectionReliable, true);
  assertClose(forecast.currentCompliancePercentage, 79.734219269103);
  assertClose(forecast.projectedCompliancePercentage, 79.734219269103);
  assert.equal(forecast.projectedShortfallMinutes, 137250);
  assert.equal(forecast.currentStatus, "RED");
  assert.equal(forecast.status, "RED");
  assertClose(forecast.dollarValueAtRisk, 20198.093023255817);
});

test("projects an amber pace accurately after seven elapsed days", () => {
  addShiftDays({
    startDate: "2026-01-01",
    endDate: "2026-01-08",
    minutesPerDay: 6800
  });

  const forecast = getQuarterForecastData({
    date: "2026-01-08"
  });

  assert.equal(forecast.isProjectionReliable, true);
  assertClose(forecast.currentCompliancePercentage, 90.36544850498339);
  assertClose(forecast.projectedCompliancePercentage, 90.36544850498339);
  assert.equal(forecast.projectedShortfallMinutes, 65250);
  assert.equal(forecast.currentStatus, "AMBER");
  assert.equal(forecast.penaltyAccruedAmount, 0);
  assert.equal(forecast.status, "AMBER");
  assert.equal(forecast.dollarValueAtRisk, 0);
});

test("what-if scenario uses partial remaining weeks and recalculates the projected outcome", () => {
  const scenario = buildWhatIfScenario({
    extraShiftsPerWeek: 3,
    daysRemaining: 81,
    projectedTotalMinutes: 544362,
    projectedTargetMinutes: 684775,
    currentProjectedPenaltyAmount: 20663.568930232555
  });

  assert.equal(scenario.extraMinutesPerWeek, 1440);
  assertClose(scenario.weeksRemaining, 81 / 7);
  assertClose(scenario.extraMinutesTotal, 1440 * (81 / 7));
  assertClose(scenario.extraMinutesRemaining, 1440 * (81 / 7));
  assertClose(scenario.projectedTotalMinutes, 561024.8571428572);
  assertClose(scenario.projectedCompliancePercentage, 81.92834977077977);
  assertClose(scenario.projectedShortfallMinutes, 123750.14285714284);
  assert.equal(scenario.status, "RED");
  assertClose(scenario.projectedPenaltyAmount, 18211.416372093023);
  assertClose(scenario.penaltySaved, 2452.1525581395326);
});
