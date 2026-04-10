const test = require("node:test");
const assert = require("node:assert/strict");

const { createShift, resetShiftDataForTests } = require("../../src/features/shifts/service");
const { getStaffById, resetStaffDataForTests } = require("../../src/features/staff/service");
const {
  validateReportDateRange,
  buildPdfReportData,
  generateAuditPdfReport
} = require("../../src/features/pdf-reports/service");
const { addMinutesToTime } = require("../../src/utils/schedule");

function addShift({ staffId, date, minutes }) {
  let remainingMinutes = minutes;
  let segmentIndex = 0;
  const startTimes = ["00:00", "06:00", "12:00", "18:00", "08:00", "14:00"];

  while (remainingMinutes > 0) {
    const segmentMinutes = Math.min(remainingMinutes, 720);
    const startTime = startTimes[segmentIndex % startTimes.length];

    createShift(
      {
        staffId,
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
}

test.beforeEach(() => {
  resetStaffDataForTests();
  resetShiftDataForTests();
});

test("valid date range generates report data and PDF output", () => {
  addShift({ staffId: "staff-rn-1", date: "2026-01-01", minutes: 4400 });
  addShift({ staffId: "staff-en-1", date: "2026-01-01", minutes: 7000 });
  addShift({ staffId: "staff-pcw-2", date: "2026-01-01", minutes: 10000 });

  addShift({ staffId: "staff-rn-1", date: "2026-01-02", minutes: 4600 });
  addShift({ staffId: "staff-en-1", date: "2026-01-02", minutes: 7000 });
  addShift({ staffId: "staff-pcw-2", date: "2026-01-02", minutes: 9900 });

  const report = generateAuditPdfReport({
    startDate: "2026-01-01",
    endDate: "2026-01-03"
  });

  assert.equal(report.contentType, "application/pdf");
  assert.equal(report.fileName, "audit-report-2026-01-01-to-2026-01-03.pdf");
  assert.equal(Buffer.isBuffer(report.buffer), true);
  assert.equal(report.buffer.slice(0, 8).toString("utf8"), "%PDF-1.4");

  assert.equal(report.reportData.startDate, "2026-01-01");
  assert.equal(report.reportData.endDate, "2026-01-03");
  assert.equal(report.reportData.dailyBreakdown.length, 3);
  assert.equal(report.reportData.summary.totalMinutes, 42900);
  assert.equal(report.reportData.summary.totalTargetMinutes, 22575);
});

test("single-day range returns one daily row", () => {
  addShift({ staffId: "staff-rn-1", date: "2026-01-05", minutes: 4400 });
  addShift({ staffId: "staff-en-1", date: "2026-01-05", minutes: 7000 });
  addShift({ staffId: "staff-pcw-2", date: "2026-01-05", minutes: 10100 });

  const reportData = buildPdfReportData({
    startDate: "2026-01-05",
    endDate: "2026-01-05"
  });

  assert.equal(reportData.dailyBreakdown.length, 1);
  assert.equal(reportData.dailyBreakdown[0].date, "2026-01-05");
  assert.equal(reportData.complianceResult, "MET");
});

test("date range validation rejects invalid inputs", () => {
  assert.throws(() => {
    validateReportDateRange({ endDate: "2026-01-02" });
  }, /startDate is required\./);

  assert.throws(() => {
    validateReportDateRange({ startDate: "2026-01-02" });
  }, /endDate is required\./);

  assert.throws(() => {
    validateReportDateRange({ startDate: "2026-1-02", endDate: "2026-01-03" });
  }, /startDate must be YYYY-MM-DD\./);

  assert.throws(() => {
    validateReportDateRange({ startDate: "2026-01-02", endDate: "2026-01-3" });
  }, /endDate must be YYYY-MM-DD\./);

  assert.throws(() => {
    validateReportDateRange({ startDate: "2026-01-04", endDate: "2026-01-03" });
  }, /endDate must be on or after startDate\./);
});

test("empty range with no shifts still returns valid totals and breakdown", () => {
  const reportData = buildPdfReportData({
    startDate: "2026-02-01",
    endDate: "2026-02-03"
  });

  assert.equal(reportData.summary.totalMinutes, 0);
  assert.equal(reportData.summary.totalTargetMinutes, 22575);
  assert.equal(reportData.complianceResult, "NOT_MET");
  assert.deepEqual(reportData.staffTypeBreakdown, {
    RN: 0,
    EN: 0,
    PCW: 0,
    Agency: 0
  });
  assert.equal(reportData.agencyPermanentSplit.agencyPercentage, 0);
  assert.equal(reportData.agencyPermanentSplit.permanentPercentage, 0);
  assert.equal(reportData.dailyBreakdown.every((day) => day.status === "NOT_MET"), true);
});

test("report distinguishes met and not-met ranges", () => {
  addShift({ staffId: "staff-rn-1", date: "2026-03-01", minutes: 4400 });
  addShift({ staffId: "staff-en-1", date: "2026-03-01", minutes: 7000 });
  addShift({ staffId: "staff-pcw-2", date: "2026-03-01", minutes: 10100 });

  addShift({ staffId: "staff-rn-1", date: "2026-03-02", minutes: 1000 });
  addShift({ staffId: "staff-en-1", date: "2026-03-02", minutes: 2000 });
  addShift({ staffId: "staff-pcw-2", date: "2026-03-02", minutes: 3000 });

  const metData = buildPdfReportData({
    startDate: "2026-03-01",
    endDate: "2026-03-01"
  });
  const notMetData = buildPdfReportData({
    startDate: "2026-03-02",
    endDate: "2026-03-02"
  });

  assert.equal(metData.complianceResult, "MET");
  assert.equal(metData.dailyBreakdown[0].status, "MET");

  assert.equal(notMetData.complianceResult, "NOT_MET");
  assert.equal(notMetData.dailyBreakdown[0].status, "NOT_MET");
});
