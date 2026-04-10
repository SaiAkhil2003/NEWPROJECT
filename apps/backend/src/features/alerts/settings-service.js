const {
  DEFAULT_ALERT_TIME,
  isValidAlertTime,
  isValidRecipientEmail,
  getAlertSchedulerSettings,
  getRecipients,
  updateSettings,
  updateRecipients,
  setLastSentDate: setSettingsLastSentDate,
  resetSettingsForTests
} = require("../settings/service");

function hasOwnProperty(target, key) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function normalizeOptionalString(value) {
  const normalized = String(value || "").trim();
  return normalized || "";
}

function getAlertSettings() {
  const schedulerSettings = getAlertSchedulerSettings();

  return {
    enabled: Boolean(schedulerSettings.enabled),
    alertTime: schedulerSettings.alertTime || DEFAULT_ALERT_TIME,
    recipientEmail: schedulerSettings.recipientEmails[0] || "",
    lastSentDate: schedulerSettings.lastSentDate || null
  };
}

function updateAlertSettings(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("alert settings payload must be an object.");
  }

  if (hasOwnProperty(input, "alertTime")) {
    const alertTime = normalizeOptionalString(input.alertTime);
    if (!isValidAlertTime(alertTime)) {
      throw new Error("alertTime must be in HH:MM format.");
    }
  }

  const alertPreferencesPatch = {};
  let hasAlertPreferencesPatch = false;

  if (hasOwnProperty(input, "enabled")) {
    if (typeof input.enabled !== "boolean") {
      throw new Error("enabled must be a boolean.");
    }

    alertPreferencesPatch.automatedDailyAlertEnabled = input.enabled;
    alertPreferencesPatch.emailAlertsEnabled = input.enabled;
    hasAlertPreferencesPatch = true;
  }

  if (hasOwnProperty(input, "alertTime")) {
    alertPreferencesPatch.dailyAlertTime = normalizeOptionalString(input.alertTime);
    hasAlertPreferencesPatch = true;
  }

  if (hasOwnProperty(input, "lastSentDate")) {
    alertPreferencesPatch.lastSentDate =
      input.lastSentDate === null || input.lastSentDate === undefined
        ? null
        : normalizeOptionalString(input.lastSentDate);
    hasAlertPreferencesPatch = true;
  }

  if (hasAlertPreferencesPatch) {
    const shouldPatchBeforeRecipientUpdate =
      hasOwnProperty(input, "enabled") && alertPreferencesPatch.automatedDailyAlertEnabled === false;

    if (shouldPatchBeforeRecipientUpdate) {
      updateSettings({
        alertPreferences: alertPreferencesPatch
      });
      hasAlertPreferencesPatch = false;
    }
  }

  if (hasOwnProperty(input, "recipientEmail")) {
    const recipientEmail = normalizeOptionalString(input.recipientEmail);

    if (recipientEmail && !isValidRecipientEmail(recipientEmail)) {
      throw new Error("recipientEmail must be a valid email.");
    }

    const currentRecipients = getRecipients().email;
    if (recipientEmail) {
      updateRecipients({
        email: [
          {
            id: currentRecipients[0]?.id,
            email: recipientEmail,
            active: true
          }
        ]
      });
    } else {
      updateRecipients({
        email: []
      });
    }
  }

  if (hasAlertPreferencesPatch) {
    updateSettings({
      alertPreferences: alertPreferencesPatch
    });
  }

  const nextSettings = getAlertSettings();

  if (nextSettings.enabled && !nextSettings.recipientEmail) {
    throw new Error("recipientEmail is required when enabled is true.");
  }

  return nextSettings;
}

function setLastSentDate(dateString) {
  setSettingsLastSentDate(dateString);
  return getAlertSettings();
}

function resetAlertSettingsForTests(options = {}) {
  resetSettingsForTests({
    initialRecipientEmail: options.initialRecipientEmail
  });
}

module.exports = {
  DEFAULT_ALERT_TIME,
  isValidAlertTime,
  isValidRecipientEmail,
  getAlertSettings,
  getAlertSchedulerSettings,
  updateAlertSettings,
  setLastSentDate,
  resetAlertSettingsForTests
};
