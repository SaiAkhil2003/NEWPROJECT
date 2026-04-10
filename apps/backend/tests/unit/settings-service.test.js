const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_ALERT_TIME,
  getSettings,
  updateSettings,
  getRecipients,
  updateRecipients,
  getAlertSchedulerSettings,
  resetSettingsForTests
} = require("../../src/features/settings/service");

test.beforeEach(() => {
  resetSettingsForTests({
    initialRecipientEmail: "ops@example.com"
  });
});

test("returns default settings with derived schedule and subsidy preview", () => {
  const settings = getSettings();

  assert.equal(settings.facility.name, "Sunrise Haven Aged Care");
  assert.equal(settings.facility.residentCount, 35);
  assert.equal(settings.alertPreferences.dailyAlertTime, DEFAULT_ALERT_TIME);
  assert.equal(
    settings.alertPreferences.scheduleSummary,
    "Active - sends daily at 07:00 AEST"
  );
  assert.equal(settings.anacc.ratePerResidentPerDay, 228);
  assert.equal(settings.anacc.dailySubsidyPreview, 7980);
});

test("validates postcode and resident count", () => {
  assert.throws(() => {
    updateSettings({
      facility: {
        postcode: "40A0"
      }
    });
  }, /facility\.postcode must be a 4-digit postcode\./);

  assert.throws(() => {
    updateSettings({
      facility: {
        residentCount: 0
      }
    });
  }, /facility\.residentCount must be a positive integer\./);
});

test("updates resident count and AN-ACC rate with live subsidy preview", () => {
  const updated = updateSettings({
    facility: {
      residentCount: 120
    },
    anacc: {
      ratePerResidentPerDay: 315.5
    }
  });

  assert.equal(updated.facility.residentCount, 120);
  assert.equal(updated.anacc.ratePerResidentPerDay, 315.5);
  assert.equal(updated.anacc.dailySubsidyPreview, 37860);
});

test("validates and updates recipients lists", () => {
  assert.throws(() => {
    updateRecipients({
      email: [
        {
          email: "invalid-email",
          active: true
        }
      ]
    });
  }, /email recipients\[0\]\.email must be a valid email\./);

  assert.throws(() => {
    updateRecipients({
      sms: [
        {
          phone: "abc",
          active: true
        }
      ]
    });
  }, /sms recipients\[0\]\.phone must be a valid phone number\./);

  const recipients = updateRecipients({
    email: [
      {
        email: "alerts@example.com",
        active: true
      },
      {
        email: "ops@example.com",
        active: false
      }
    ],
    sms: [
      {
        phone: "+61 411 222 333",
        active: true
      }
    ]
  });

  assert.equal(recipients.email.length, 2);
  assert.equal(recipients.sms.length, 1);
  assert.equal(recipients.email[0].email, "alerts@example.com");
  assert.equal(recipients.email[1].active, false);
});

test("scheduler settings use active email recipients only", () => {
  updateRecipients({
    email: [
      {
        email: "ops@example.com",
        active: false
      },
      {
        email: "manager@example.com",
        active: true
      }
    ]
  });

  updateSettings({
    alertPreferences: {
      emailAlertsEnabled: true,
      automatedDailyAlertEnabled: true,
      dailyAlertTime: "08:30"
    }
  });

  const schedulerSettings = getAlertSchedulerSettings();

  assert.equal(schedulerSettings.enabled, true);
  assert.equal(schedulerSettings.alertTime, "08:30");
  assert.deepEqual(schedulerSettings.recipientEmails, ["manager@example.com"]);

  const recipients = getRecipients();
  assert.equal(recipients.email.length, 2);
});
