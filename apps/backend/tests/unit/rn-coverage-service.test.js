const test = require("node:test");
const assert = require("node:assert/strict");

const { getStaffById, resetStaffDataForTests } = require("../../src/features/staff/service");
const { createShift, resetShiftDataForTests } = require("../../src/features/shifts/service");
const { getRnCoverage } = require("../../src/features/rn-coverage/service");

function addShift(input) {
  createShift(input, {
    staffExists: () => true,
    getStaffSnapshot: getStaffById
  });
}

test.beforeEach(() => {
  resetStaffDataForTests();
  resetShiftDataForTests(new Date("2027-01-01T00:00:00Z"));
});

test("detects full RN coverage", () => {
  const date = "2026-04-10";

  addShift({ staffId: "staff-rn-1", date, startTime: "00:00", endTime: "12:00" });
  addShift({ staffId: "staff-rn-2", date, startTime: "12:00", endTime: "00:00" });

  const coverage = getRnCoverage({ date });

  assert.equal(coverage.today.hasFullCoverage, true);
  assert.equal(coverage.today.gaps.length, 0);
  assert.equal(coverage.today.coveredHourCount, 24);
  assert.equal(coverage.today.alertMessage, "RN rostered for every hour of the day.");
});

test("detects partial RN coverage gaps", () => {
  const date = "2026-04-11";

  addShift({ staffId: "staff-rn-1", date, startTime: "08:00", endTime: "16:00" });

  const coverage = getRnCoverage({ date });

  assert.equal(coverage.today.hasFullCoverage, false);
  assert.deepEqual(coverage.today.gaps, [
    {
      startHour: 0,
      endHour: 8,
      startTime: "00:00",
      endTime: "08:00"
    },
    {
      startHour: 16,
      endHour: 24,
      startTime: "16:00",
      endTime: "24:00"
    }
  ]);
  assert.equal(coverage.today.firstGap.rangeLabel, "12am-8am");
  assert.equal(coverage.today.alertMessage, "No RN rostered 12am-8am Saturday.");
});

test("counts overnight RN shifts on the following day", () => {
  const date = "2026-04-12";

  addShift({ staffId: "staff-rn-1", date: "2026-04-11", startTime: "23:00", endTime: "07:00" });

  const coverage = getRnCoverage({ date });

  assert.equal(coverage.today.hourlyCoverage[0].hasRn, true);
  assert.equal(coverage.today.hourlyCoverage[6].hasRn, true);
  assert.equal(coverage.today.hourlyCoverage[7].hasRn, false);
  assert.equal(coverage.today.gaps[0].startTime, "07:00");
});

test("detects no RN coverage", () => {
  const date = "2026-04-13";

  addShift({ staffId: "staff-en-1", date, startTime: "08:00", endTime: "16:00" });

  const coverage = getRnCoverage({ date });

  assert.equal(coverage.today.hasFullCoverage, false);
  assert.equal(coverage.today.coveredHourCount, 0);
  assert.equal(coverage.today.gaps.length, 1);
  assert.equal(coverage.today.gaps[0].startTime, "00:00");
  assert.equal(coverage.today.gaps[0].endTime, "24:00");
});

test("handles overlapping RN shifts", () => {
  const date = "2026-04-14";

  addShift({ staffId: "staff-rn-1", date, startTime: "08:00", endTime: "16:00" });
  addShift({ staffId: "staff-rn-2", date, startTime: "12:00", endTime: "20:00" });

  const coverage = getRnCoverage({ date });

  assert.equal(coverage.today.hourlyCoverage[8].coveringShiftCount, 1);
  assert.equal(coverage.today.hourlyCoverage[12].coveringShiftCount, 2);
  assert.equal(coverage.today.hourlyCoverage[19].coveringShiftCount, 1);
});

test("treats partial hourly overlaps consistently", () => {
  const date = "2026-04-15";

  addShift({ staffId: "staff-rn-1", date, startTime: "08:30", endTime: "12:15" });

  const coverage = getRnCoverage({ date });

  assert.equal(coverage.today.hourlyCoverage[8].hasRn, false);
  assert.equal(coverage.today.hourlyCoverage[9].hasRn, true);
  assert.equal(coverage.today.hourlyCoverage[13].hasRn, false);
});

test("summarizes the next seven days from the selected date", () => {
  resetShiftDataForTests(new Date("2026-04-10T00:00:00Z"));

  const coverage = getRnCoverage({ date: "2026-04-10" });
  const fullCoverageDays = coverage.sevenDaySummary.days.filter((day) => day.hasFullCoverage).length;

  assert.equal(coverage.sevenDaySummary.startDate, "2026-04-10");
  assert.equal(coverage.sevenDaySummary.endDate, "2026-04-16");
  assert.equal(fullCoverageDays, 2);
  assert.equal(coverage.sevenDaySummary.daysWithGaps.length, 5);
  assert.equal(coverage.sevenDaySummary.daysWithGaps[0].date, "2026-04-10");
  assert.equal(coverage.sevenDaySummary.worstGap.durationHours, 24);
});
