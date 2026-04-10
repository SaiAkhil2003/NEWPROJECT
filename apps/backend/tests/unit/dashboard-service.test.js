const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getDashboardData,
  getDashboardTrendData,
  getTodayDateString
} = require("../../src/features/dashboard/service");
const { createShift, resetShiftDataForTests } = require("../../src/features/shifts/service");
const { getStaffById, resetStaffDataForTests, updateStaff } = require("../../src/features/staff/service");

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, message || `${actual} !== ${expected}`);
}

function getDateWithOffset(offsetDays) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return getTodayDateString(date);
}

test.beforeEach(() => {
  resetStaffDataForTests();
  resetShiftDataForTests();
});

test("returns flattened dashboard summary from in-memory records for the selected date", () => {
  const dashboard = getDashboardData({
    date: getDateWithOffset(0)
  });

  assert.equal(typeof dashboard.generatedAt, "string");
  assert.equal(Number.isNaN(Date.parse(dashboard.generatedAt)), false);

  assert.equal(dashboard.totalCareMinutes, 7200);
  assert.equal(dashboard.dailyTotalTarget, 7525);
  assert.equal(dashboard.rnMinutes, 1800);
  assert.equal(dashboard.rnMinimum, 1540);
  assertClose(dashboard.compliancePercentage, 95.68106312292359);
  assertClose(dashboard.totalCompliancePercentage, 95.68106312292359);
  assertClose(dashboard.rnCompliancePercentage, 116.88311688311688);
  assert.equal(dashboard.ragStatus, "AMBER");
  assert.equal(dashboard.isCompliant, false);
  assert.equal(dashboard.agencyMinutes, 900);
  assertClose(dashboard.shortfallMinutes, 325);
  assert.equal(dashboard.dailyPenaltyAmount, 0);

  assert.deepEqual(dashboard.staffBreakdown, {
    RN: 1800,
    EN: 1800,
    PCW: 3600,
    Agency: 900
  });
});

test("defaults to today when date is missing", () => {
  const now = new Date();
  const dashboardFromMissingDate = getDashboardData({ now });
  const dashboardFromExplicitDate = getDashboardData({
    date: getTodayDateString(now),
    now
  });

  assert.deepEqual(dashboardFromMissingDate, dashboardFromExplicitDate);
});

test("filters shifts by the selected day", () => {
  const dashboard = getDashboardData({
    date: getDateWithOffset(-1)
  });

  assert.equal(dashboard.totalCareMinutes, 8640);
  assert.equal(dashboard.rnMinutes, 1440);
  assertClose(dashboard.totalCompliancePercentage, 114.8172757475083);
  assertClose(dashboard.compliancePercentage, 93.5064935064935);
  assertClose(dashboard.rnCompliancePercentage, 93.5064935064935);
  assert.equal(dashboard.ragStatus, "AMBER");
  assert.equal(dashboard.isCompliant, false);
  assert.equal(dashboard.agencyMinutes, 2280);
  assertClose(dashboard.shortfallMinutes, 488.6363636363635);
  assert.equal(dashboard.dailyPenaltyAmount, 0);

  assert.deepEqual(dashboard.staffBreakdown, {
    RN: 1440,
    EN: 2700,
    PCW: 4500,
    Agency: 2280
  });
});

test("throws for invalid date format", () => {
  assert.throws(() => {
    getDashboardData({
      date: "2026-4-6"
    });
  }, /date must be in YYYY-MM-DD format\./);

  assert.throws(() => {
    getDashboardData({
      date: "2026-02-30"
    });
  }, /date must be in YYYY-MM-DD format\./);
});

test("returns 14-day compliance trend ending today", () => {
  const now = new Date();
  const today = getTodayDateString(now);
  const trend = getDashboardTrendData({
    now
  });
  const todayDashboard = getDashboardData({
    date: today,
    now
  });

  assert.equal(trend.days, 14);
  assert.equal(trend.points.length, 14);
  assert.equal(trend.endDate, today);
  assert.equal(trend.points.at(-1).date, today);
  assert.equal(trend.points.at(-1).compliancePercentage, todayDashboard.compliancePercentage);
  assert.equal(trend.points.at(-1).rnCompliancePercentage, todayDashboard.rnCompliancePercentage);
  assert.equal(trend.points.at(-1).dailyTotalTarget, todayDashboard.dailyTotalTarget);
  assert.equal(trend.points.at(-1).complianceTier, "AT_RISK");
});

test("supports custom end date and custom trend length", () => {
  const endDate = getDateWithOffset(-1);
  const trend = getDashboardTrendData({
    endDate,
    days: 3
  });

  assert.equal(trend.days, 3);
  assert.equal(trend.points.length, 3);
  assert.equal(trend.endDate, endDate);
  assert.equal(trend.startDate, getDateWithOffset(-3));
  assert.equal(trend.points.at(0).date, getDateWithOffset(-3));
  assert.equal(trend.points.at(-1).date, endDate);
});

test("validates trend day range input", () => {
  assert.throws(() => {
    getDashboardTrendData({
      days: 0
    });
  }, /days must be an integer between 1 and 60\./);

  assert.throws(() => {
    getDashboardTrendData({
      days: 61
    });
  }, /days must be an integer between 1 and 60\./);

  assert.throws(() => {
    getDashboardTrendData({
      days: "abc"
    });
  }, /days must be an integer between 1 and 60\./);
});

test("uses the shift role snapshot instead of the current staff role", () => {
  const date = "2026-04-20";

  createShift(
    {
      staffId: "staff-rn-1",
      date,
      startTime: "08:00",
      endTime: "16:00"
    },
    {
      staffExists: () => true,
      getStaffSnapshot: getStaffById
    }
  );

  updateStaff("staff-rn-1", {
    role: "PCW"
  });

  const dashboard = getDashboardData({ date });

  assert.equal(dashboard.rnMinutes, 480);
  assert.equal(dashboard.staffBreakdown.RN, 480);
  assert.equal(dashboard.staffBreakdown.PCW, 0);
});
