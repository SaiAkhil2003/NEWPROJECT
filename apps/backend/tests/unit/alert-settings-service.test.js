const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_ALERT_TIME,
  getAlertSettings,
  updateAlertSettings,
  resetAlertSettingsForTests
} = require("../../src/features/alerts/settings-service");

test.beforeEach(() => {
  resetAlertSettingsForTests({
    initialRecipientEmail: "ops@example.com"
  });
});

test("default settings use 07:00", () => {
  resetAlertSettingsForTests({
    initialRecipientEmail: ""
  });

  const settings = getAlertSettings();

  assert.equal(settings.enabled, true);
  assert.equal(settings.alertTime, DEFAULT_ALERT_TIME);
  assert.equal(settings.alertTime, "07:00");
  assert.equal(settings.recipientEmail, "");
  assert.equal(settings.lastSentDate, null);
});

test("updates valid settings", () => {
  const updated = updateAlertSettings({
    enabled: true,
    alertTime: "08:30",
    recipientEmail: "manager@example.com"
  });

  assert.deepEqual(updated, {
    enabled: true,
    alertTime: "08:30",
    recipientEmail: "manager@example.com",
    lastSentDate: null
  });
});

test("rejects invalid time format when enabled", () => {
  assert.throws(() => {
    updateAlertSettings({
      enabled: true,
      alertTime: "7:00"
    });
  }, /alertTime must be in HH:MM format\./);
});

test("rejects invalid recipient email when enabled", () => {
  assert.throws(() => {
    updateAlertSettings({
      enabled: true,
      recipientEmail: "invalid-email"
    });
  }, /recipientEmail must be a valid email\./);
});
