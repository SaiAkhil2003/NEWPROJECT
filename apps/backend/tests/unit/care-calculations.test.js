const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateDailyCompliance,
  getRagStatus
} = require("../../../../shared/care-calculations");

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, message || `${actual} !== ${expected}`);
}

test("calculates daily total target and RN minimum from resident count", () => {
  const result = calculateDailyCompliance({
    residentCount: 10,
    shifts: []
  });

  assert.equal(result.targets.dailyTotalTarget, 2150);
  assert.equal(result.targets.rnMinimum, 440);
});

test("sums all shift minutes for total care and RN minutes only for RN shifts", () => {
  const result = calculateDailyCompliance({
    residentCount: 1,
    shifts: [
      { role: "RN", minutes: 30 },
      { role: "EN", minutes: 40 },
      { role: "PCW", minutes: 50 },
      { role: "Cleaner", minutes: 60 }
    ]
  });

  assert.equal(result.minutes.totalCareMinutes, 180);
  assert.equal(result.minutes.rnMinutes, 30);
});

test("tracks agency care minutes separately", () => {
  const result = calculateDailyCompliance({
    residentCount: 1,
    shifts: [
      { role: "RN", minutes: 30, isAgency: true },
      { role: "EN", minutes: 20, isAgency: true },
      { role: "PCW", minutes: 10, isAgency: false },
      { role: "Cleaner", minutes: 100, isAgency: true }
    ]
  });

  assert.equal(result.minutes.totalCareMinutes, 160);
  assert.equal(result.minutes.agencyMinutes, 50);
});

test("RAG status is RED below 85%, AMBER from 85% to 99.99%, and GREEN at 100%+", () => {
  assert.equal(getRagStatus(0.8499), "RED");
  assert.equal(getRagStatus(0.85), "AMBER");
  assert.equal(getRagStatus(0.9999), "AMBER");
  assert.equal(getRagStatus(1.0), "GREEN");
  assert.equal(getRagStatus(1.2), "GREEN");
});

test("applies the exact red, amber, and green thresholds", () => {
  const redResult = calculateDailyCompliance({
    residentCount: 1,
    shifts: [{ role: "RN", minutes: 180 }]
  });

  const amberResult = calculateDailyCompliance({
    residentCount: 1,
    shifts: [{ role: "RN", minutes: 200 }]
  });

  const greenResult = calculateDailyCompliance({
    residentCount: 1,
    shifts: [{ role: "RN", minutes: 220 }]
  });

  assert.equal(redResult.compliance.ragStatus, "RED");
  assertClose(redResult.penalty, (35 / 215) * 31.64);

  assert.equal(amberResult.compliance.ragStatus, "AMBER");
  assert.equal(amberResult.penalty, 0);

  assert.equal(greenResult.compliance.ragStatus, "GREEN");
  assert.equal(greenResult.penalty, 0);
});

test("fails compliance when RN minutes are below the RN target even if the total target is met", () => {
  const result = calculateDailyCompliance({
    residentCount: 1,
    shifts: [
      { role: "RN", minutes: 20 },
      { role: "EN", minutes: 195 }
    ]
  });

  assert.equal(result.minutes.totalCareMinutes, 215);
  assert.equal(result.minutes.rnMinutes, 20);
  assert.equal(result.compliance.totalPercentage, 100);
  assertClose(result.compliance.rnPercentage, (20 / 44) * 100);
  assertClose(result.compliance.percentage, (20 / 44) * 100);
  assert.equal(result.compliance.isCompliant, false);
  assert.equal(result.compliance.ragStatus, "RED");
  assertClose(result.penalty, (117.27272727272728 / 215) * 31.64);
});

test("treats zero residents as compliant with no penalty", () => {
  const result = calculateDailyCompliance({
    residentCount: 0,
    shifts: []
  });

  assert.equal(result.compliance.ratio, 1);
  assert.equal(result.compliance.ragStatus, "GREEN");
  assert.equal(result.penalty, 0);
});

test("handles zero shifts safely", () => {
  const result = calculateDailyCompliance({
    residentCount: 1,
    shifts: null
  });

  assert.equal(result.minutes.totalCareMinutes, 0);
  assert.equal(result.minutes.rnMinutes, 0);
  assert.equal(result.compliance.percentage, 0);
  assert.equal(result.compliance.ragStatus, "RED");
  assertClose(result.penalty, 31.64);
});
