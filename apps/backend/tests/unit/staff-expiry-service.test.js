const test = require("node:test");
const assert = require("node:assert/strict");

const { resetStaffDataForTests, updateStaff } = require("../../src/features/staff/service");
const {
  resetStaffQualificationDataForTests,
  upsertLegacyQualificationsForStaff
} = require("../../src/features/staff-qualifications/service");
const {
  getDocumentExpiryStatus,
  getStaffExpiryData
} = require("../../src/features/staff-expiry/service");
const { getDateByOffset, getTodayDateString } = require("../../src/utils/schedule");

test.beforeEach(() => {
  resetStaffDataForTests();
  resetStaffQualificationDataForTests();
});

test("classifies expiry dates across all alert thresholds", () => {
  const referenceDate = "2026-04-10";

  assert.equal(getDocumentExpiryStatus("2026-07-10", referenceDate).tone, "GREEN");
  assert.equal(getDocumentExpiryStatus("2026-07-09", referenceDate).stage, "90_DAYS");
  assert.equal(getDocumentExpiryStatus("2026-06-09", referenceDate).stage, "60_DAYS");
  assert.equal(getDocumentExpiryStatus("2026-05-10", referenceDate).stage, "30_DAYS");
  assert.equal(getDocumentExpiryStatus("2026-04-17", referenceDate).stage, "7_DAYS");
  assert.equal(getDocumentExpiryStatus("2026-04-10", referenceDate).label, "Expires today");
  assert.equal(getDocumentExpiryStatus("2026-04-09", referenceDate).stage, "EXPIRED");
});

test("returns filtered expiring soon and expired staff summaries", () => {
  const referenceDate = getTodayDateString();

  updateStaff("staff-rn-1", {
    policeCheckExpiry: getDateByOffset(referenceDate, -1)
  });
  upsertLegacyQualificationsForStaff("staff-rn-1", {
    policeCheckExpiry: getDateByOffset(referenceDate, -1)
  });
  updateStaff("staff-rn-2", {
    policeCheckExpiry: getDateByOffset(referenceDate, 30)
  });
  upsertLegacyQualificationsForStaff("staff-rn-2", {
    policeCheckExpiry: getDateByOffset(referenceDate, 30)
  });

  const expired = getStaffExpiryData({
    referenceDate,
    filter: "expired"
  });
  const expiringSoon = getStaffExpiryData({
    referenceDate,
    filter: "expiringSoon"
  });

  assert.ok(expired.staff.some((staffMember) => staffMember.id === "staff-rn-1"));
  assert.ok(expiringSoon.staff.some((staffMember) => staffMember.id === "staff-rn-2"));
  assert.ok(expired.summary.expiredStaffCount >= 1);
  assert.ok(expiringSoon.summary.expiringSoonStaffCount >= 1);
});

test("handles missing expiry dates without raising alerts", () => {
  const status = getDocumentExpiryStatus(null, "2026-04-10");

  assert.equal(status.stage, "NOT_RECORDED");
  assert.equal(status.tone, "NONE");
  assert.equal(status.isExpired, false);
  assert.equal(status.isExpiringSoon, false);
});

test("keeps the seeded preview summary at three expiring soon staff with no expired documents", () => {
  resetStaffDataForTests(new Date("2026-04-10T00:00:00Z"));

  const summary = getStaffExpiryData({
    referenceDate: "2026-04-10"
  }).summary;

  assert.equal(summary.expiringSoonStaffCount, 3);
  assert.equal(summary.expiredStaffCount, 0);
});
