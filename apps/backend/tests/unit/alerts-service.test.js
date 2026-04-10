const test = require("node:test");
const assert = require("node:assert/strict");

const { createShift, resetShiftDataForTests } = require("../../src/features/shifts/service");
const { getStaffById, resetStaffDataForTests } = require("../../src/features/staff/service");
const { getDailyAlert } = require("../../src/features/alerts/service");
const { addMinutesToTime } = require("../../src/utils/schedule");

const TEST_START_TIMES = ["00:00", "06:00", "12:00", "18:00", "08:00", "14:00"];

function addShift({ staffId, date, minutes }) {
  let remainingMinutes = minutes;
  let segmentIndex = 0;

  while (remainingMinutes > 0) {
    const segmentMinutes = Math.min(remainingMinutes, 720);
    const startTime = TEST_START_TIMES[segmentIndex % TEST_START_TIMES.length];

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
  resetShiftDataForTests(new Date("2027-01-01T00:00:00Z"));
});

test("on-track case", () => {
  const date = "2026-04-10";

  addShift({ staffId: "staff-rn-1", date, minutes: 4400 });
  addShift({ staffId: "staff-en-1", date, minutes: 7000 });
  addShift({ staffId: "staff-pcw-2", date, minutes: 10100 });

  const alert = getDailyAlert({ date });

  assert.equal(alert.status, "ON_TRACK");
  assert.equal(alert.totalMinutesGap, 0);
  assert.equal(alert.rnMinutesGap, 0);
  assert.equal(alert.hasRnCoverageGap, false);
  assert.equal(alert.recommendedRole, null);
  assert.equal(alert.recommendedExtraMinutes, 0);
  assert.equal(alert.message, "You are on track today.");
});

test("RN gap case", () => {
  const date = "2026-04-11";

  addShift({ staffId: "staff-rn-1", date, minutes: 1200 });
  addShift({ staffId: "staff-en-1", date, minutes: 3600 });
  addShift({ staffId: "staff-pcw-2", date, minutes: 3000 });

  const alert = getDailyAlert({ date });

  assert.equal(alert.status, "ACTION_NEEDED");
  assert.equal(alert.totalMinutesGap, 0);
  assert.equal(alert.rnMinutesGap, 340);
  assert.equal(alert.hasRnCoverageGap, true);
  assert.equal(alert.recommendedRole, "RN");
  assert.equal(alert.recommendedExtraMinutes, 340);
  assert.equal(
    alert.message,
    "Action needed: add 340 RN minutes to reach today's minimum. No RN rostered 2pm-12am Saturday."
  );
});

test("total care gap case", () => {
  const date = "2026-04-12";

  for (let dayOffset = 1; dayOffset <= 6; dayOffset += 1) {
    const historyDate = `2026-04-${String(12 - dayOffset).padStart(2, "0")}`;
    addShift({ staffId: "staff-rn-1", date: historyDate, minutes: 1800 });
    addShift({ staffId: "staff-en-1", date: historyDate, minutes: 1500 });
    addShift({ staffId: "staff-pcw-2", date: historyDate, minutes: 3500 });
  }

  addShift({ staffId: "staff-rn-1", date, minutes: 1600 });
  addShift({ staffId: "staff-en-1", date, minutes: 1500 });
  addShift({ staffId: "staff-pcw-2", date, minutes: 2500 });

  const alert = getDailyAlert({ date });

  assert.equal(alert.status, "ACTION_NEEDED");
  assert.equal(alert.totalMinutesGap, 1925);
  assert.equal(alert.rnMinutesGap, 0);
  assert.equal(alert.hasRnCoverageGap, true);
  assert.equal(alert.recommendedRole, "RN");
  assert.equal(alert.recommendedExtraMinutes, 1925);
  assert.equal(
    alert.message,
    "Action needed: add 1925 total care minutes. Prioritise RN coverage first. No RN rostered 6pm-12am Sunday."
  );
});

test("both gaps case", () => {
  const date = "2026-04-13";

  addShift({ staffId: "staff-rn-1", date, minutes: 1000 });
  addShift({ staffId: "staff-en-1", date, minutes: 2000 });
  addShift({ staffId: "staff-pcw-2", date, minutes: 3000 });

  const alert = getDailyAlert({ date });

  assert.equal(alert.status, "ACTION_NEEDED");
  assert.equal(alert.totalMinutesGap, 1525);
  assert.equal(alert.rnMinutesGap, 540);
  assert.equal(alert.hasRnCoverageGap, true);
  assert.equal(alert.recommendedRole, "RN");
  assert.equal(alert.recommendedExtraMinutes, 1525);
  assert.equal(
    alert.message,
    "Action needed: add 1525 total care minutes, including at least 540 RN minutes. No RN rostered 12pm-12am Monday."
  );
});

test("no shifts case", () => {
  const date = "2026-04-14";

  const alert = getDailyAlert({ date });

  assert.equal(alert.status, "ACTION_NEEDED");
  assert.equal(alert.totalMinutesGap, 7525);
  assert.equal(alert.rnMinutesGap, 1540);
  assert.equal(alert.hasRnCoverageGap, true);
  assert.equal(alert.recommendedRole, "RN");
  assert.equal(alert.recommendedExtraMinutes, 7525);
  assert.equal(
    alert.message,
    "Action needed: add 7525 total care minutes, including at least 1540 RN minutes. No RN rostered 12am-12am Tuesday."
  );
});
