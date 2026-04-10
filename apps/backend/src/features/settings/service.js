const TIME_24H_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const AU_POSTCODE_PATTERN = /^\d{4}$/;
const BASIC_PHONE_PATTERN = /^[0-9+()\-\s]+$/;

const DEFAULT_ALERT_TIME = "07:00";
const DEFAULT_TIMEZONE_LABEL = "AEST";
const EMAIL_RECIPIENT_ID_PREFIX = "email-recipient";
const SMS_RECIPIENT_ID_PREFIX = "sms-recipient";

function normalizeOptionalString(value) {
  const normalized = String(value || "").trim();
  return normalized || "";
}

function hasOwnProperty(target, key) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function toBoolean(value, fieldName) {
  if (typeof value !== "boolean") {
    throw new Error(`${fieldName} must be a boolean.`);
  }

  return value;
}

function toPositiveInteger(value, fieldName) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${fieldName} must be a positive integer.`);
  }

  return parsed;
}

function toNonNegativeNumber(value, fieldName) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${fieldName} must be a non-negative number.`);
  }

  return parsed;
}

function toOptionalDate(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = normalizeOptionalString(value);
  return normalized || null;
}

function isValidDateString(dateString) {
  if (!DATE_PATTERN.test(dateString)) {
    return false;
  }

  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  const candidate = new Date(Date.UTC(year, month - 1, day));

  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() + 1 === month &&
    candidate.getUTCDate() === day
  );
}

function isValidAlertTime(alertTime) {
  return TIME_24H_PATTERN.test(normalizeOptionalString(alertTime));
}

function isValidRecipientEmail(email) {
  return SIMPLE_EMAIL_PATTERN.test(normalizeOptionalString(email));
}

function isValidPostcode(postcode) {
  return AU_POSTCODE_PATTERN.test(normalizeOptionalString(postcode));
}

function isValidPhoneNumber(phone) {
  const normalized = normalizeOptionalString(phone);
  if (!normalized || !BASIC_PHONE_PATTERN.test(normalized)) {
    return false;
  }

  const digits = normalized.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
}

function parseRecipientSource(value) {
  if (Array.isArray(value)) {
    return value
      .map((entry) => normalizeOptionalString(entry))
      .filter(Boolean);
  }

  return normalizeOptionalString(value)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function cloneRecipients(recipients = {}) {
  const email = Array.isArray(recipients.email)
    ? recipients.email.map((entry) => ({
        id: entry.id,
        email: entry.email,
        active: Boolean(entry.active)
      }))
    : [];

  const sms = Array.isArray(recipients.sms)
    ? recipients.sms.map((entry) => ({
        id: entry.id,
        phone: entry.phone,
        active: Boolean(entry.active)
      }))
    : [];

  return {
    email,
    sms
  };
}

function cloneSettings(settings) {
  return {
    facility: {
      ...settings.facility
    },
    manager: {
      ...settings.manager
    },
    alertPreferences: {
      ...settings.alertPreferences
    },
    anacc: {
      ...settings.anacc
    },
    recipients: cloneRecipients(settings.recipients)
  };
}

function buildDefaultRecipients(options = {}, managerEmail) {
  const hasExplicitRecipients = options.initialRecipientEmail !== undefined;
  const configuredRecipients = hasExplicitRecipients
    ? parseRecipientSource(options.initialRecipientEmail)
    : parseRecipientSource(process.env.ALERT_EMAIL_TO);
  const defaultComplianceEmail =
    normalizeOptionalString(options.initialComplianceEmail) || "compliance@sunrisehaven.com.au";

  const defaultEmailRecipients =
    configuredRecipients.length > 0
      ? configuredRecipients
      : hasExplicitRecipients
        ? []
        : [managerEmail, defaultComplianceEmail];

  return {
    email: defaultEmailRecipients.map((email, index) => ({
      id: `${EMAIL_RECIPIENT_ID_PREFIX}-${index + 1}`,
      email,
      active: true
    })),
    sms: [
      {
        id: `${SMS_RECIPIENT_ID_PREFIX}-1`,
        phone: "+61 405 221 908",
        active: false
      },
      {
        id: `${SMS_RECIPIENT_ID_PREFIX}-2`,
        phone: "+61 438 109 664",
        active: false
      }
    ]
  };
}

function createInitialSettings(options = {}) {
  const managerEmail =
    normalizeOptionalString(options.initialManagerEmail) || "emma.richardson@sunrisehaven.com.au";

  return {
    facility: {
      name: "Sunrise Haven Aged Care",
      abn: "51 824 753 556",
      state: "NSW",
      streetAddress: "18 Jacaranda Avenue, Parramatta",
      postcode: "2150",
      residentCount: 35
    },
    manager: {
      name: "Emma Richardson",
      email: managerEmail,
      phone: "+61 412 778 945"
    },
    alertPreferences: {
      dailyAlertTime: DEFAULT_ALERT_TIME,
      emailAlertsEnabled: true,
      smsAlertsEnabled: false,
      automatedDailyAlertEnabled: true,
      timezoneLabel: DEFAULT_TIMEZONE_LABEL,
      lastSentDate: null
    },
    anacc: {
      ratePerResidentPerDay: 228
    },
    recipients: buildDefaultRecipients(options, managerEmail)
  };
}

let emailRecipientSequence = 1;
let smsRecipientSequence = 1;

function parseRecipientSequence(prefix, id) {
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escapedPrefix}-(\\d+)$`);
  const match = pattern.exec(id);
  if (!match) {
    return 0;
  }

  return Number(match[1]);
}

function resetRecipientSequences(recipients) {
  const highestEmailId = recipients.email.reduce((highest, entry) => {
    return Math.max(highest, parseRecipientSequence(EMAIL_RECIPIENT_ID_PREFIX, entry.id));
  }, 0);

  const highestSmsId = recipients.sms.reduce((highest, entry) => {
    return Math.max(highest, parseRecipientSequence(SMS_RECIPIENT_ID_PREFIX, entry.id));
  }, 0);

  emailRecipientSequence = highestEmailId + 1;
  smsRecipientSequence = highestSmsId + 1;
}

function createRecipientId(prefix) {
  if (prefix === EMAIL_RECIPIENT_ID_PREFIX) {
    const id = `${EMAIL_RECIPIENT_ID_PREFIX}-${emailRecipientSequence}`;
    emailRecipientSequence += 1;
    return id;
  }

  const id = `${SMS_RECIPIENT_ID_PREFIX}-${smsRecipientSequence}`;
  smsRecipientSequence += 1;
  return id;
}

function validateRecipients(recipients) {
  if (!recipients || typeof recipients !== "object" || Array.isArray(recipients)) {
    throw new Error("recipients must be an object.");
  }

  if (!Array.isArray(recipients.email)) {
    throw new Error("email recipients must be an array.");
  }

  if (!Array.isArray(recipients.sms)) {
    throw new Error("sms recipients must be an array.");
  }

  const seenEmailIds = new Set();
  const seenEmails = new Set();

  recipients.email.forEach((entry, index) => {
    const id = normalizeOptionalString(entry.id);
    const email = normalizeOptionalString(entry.email);

    if (!id) {
      throw new Error(`email recipients[${index}].id is required.`);
    }

    if (!email) {
      throw new Error(`email recipients[${index}].email is required.`);
    }

    if (!isValidRecipientEmail(email)) {
      throw new Error(`email recipients[${index}].email must be a valid email.`);
    }

    if (typeof entry.active !== "boolean") {
      throw new Error(`email recipients[${index}].active must be a boolean.`);
    }

    if (seenEmailIds.has(id)) {
      throw new Error(`email recipients contains duplicate id: ${id}.`);
    }

    const emailKey = email.toLowerCase();
    if (seenEmails.has(emailKey)) {
      throw new Error(`email recipients contains duplicate email: ${email}.`);
    }

    seenEmailIds.add(id);
    seenEmails.add(emailKey);
  });

  const seenSmsIds = new Set();
  const seenPhones = new Set();

  recipients.sms.forEach((entry, index) => {
    const id = normalizeOptionalString(entry.id);
    const phone = normalizeOptionalString(entry.phone);

    if (!id) {
      throw new Error(`sms recipients[${index}].id is required.`);
    }

    if (!phone) {
      throw new Error(`sms recipients[${index}].phone is required.`);
    }

    if (!isValidPhoneNumber(phone)) {
      throw new Error(`sms recipients[${index}].phone must be a valid phone number.`);
    }

    if (typeof entry.active !== "boolean") {
      throw new Error(`sms recipients[${index}].active must be a boolean.`);
    }

    if (seenSmsIds.has(id)) {
      throw new Error(`sms recipients contains duplicate id: ${id}.`);
    }

    const phoneKey = phone.replace(/\s+/g, "");
    if (seenPhones.has(phoneKey)) {
      throw new Error(`sms recipients contains duplicate phone: ${phone}.`);
    }

    seenSmsIds.add(id);
    seenPhones.add(phoneKey);
  });
}

function validateSettingsSnapshot(settings) {
  const facilityName = normalizeOptionalString(settings.facility.name);
  if (!facilityName) {
    throw new Error("facility.name is required.");
  }

  const state = normalizeOptionalString(settings.facility.state);
  if (!state) {
    throw new Error("facility.state is required.");
  }

  const streetAddress = normalizeOptionalString(settings.facility.streetAddress);
  if (!streetAddress) {
    throw new Error("facility.streetAddress is required.");
  }

  const postcode = normalizeOptionalString(settings.facility.postcode);
  if (!isValidPostcode(postcode)) {
    throw new Error("facility.postcode must be a 4-digit postcode.");
  }

  toPositiveInteger(settings.facility.residentCount, "facility.residentCount");

  const managerName = normalizeOptionalString(settings.manager.name);
  if (!managerName) {
    throw new Error("manager.name is required.");
  }

  const managerEmail = normalizeOptionalString(settings.manager.email);
  if (!managerEmail || !isValidRecipientEmail(managerEmail)) {
    throw new Error("manager.email must be a valid email.");
  }

  const managerPhone = normalizeOptionalString(settings.manager.phone);
  if (!managerPhone || !isValidPhoneNumber(managerPhone)) {
    throw new Error("manager.phone must be a valid phone number.");
  }

  if (!isValidAlertTime(settings.alertPreferences.dailyAlertTime)) {
    throw new Error("alertPreferences.dailyAlertTime must be in HH:MM format.");
  }

  toBoolean(settings.alertPreferences.emailAlertsEnabled, "alertPreferences.emailAlertsEnabled");
  toBoolean(settings.alertPreferences.smsAlertsEnabled, "alertPreferences.smsAlertsEnabled");
  toBoolean(
    settings.alertPreferences.automatedDailyAlertEnabled,
    "alertPreferences.automatedDailyAlertEnabled"
  );

  const timezoneLabel = normalizeOptionalString(settings.alertPreferences.timezoneLabel);
  if (!timezoneLabel) {
    throw new Error("alertPreferences.timezoneLabel is required.");
  }

  const lastSentDate = toOptionalDate(settings.alertPreferences.lastSentDate);
  if (lastSentDate !== null && !isValidDateString(lastSentDate)) {
    throw new Error("alertPreferences.lastSentDate must be null or in YYYY-MM-DD format.");
  }

  toNonNegativeNumber(settings.anacc.ratePerResidentPerDay, "anacc.ratePerResidentPerDay");

  validateRecipients(settings.recipients);

}

let settingsStore = createInitialSettings();
validateSettingsSnapshot(settingsStore);
resetRecipientSequences(settingsStore.recipients);

function normalizeEmailRecipients(inputRecipients) {
  const normalizedRecipients = inputRecipients.map((entry, index) => {
    const recipient =
      typeof entry === "string"
        ? {
            email: entry
          }
        : entry;

    if (!recipient || typeof recipient !== "object" || Array.isArray(recipient)) {
      throw new Error(`email recipients[${index}] must be an object.`);
    }

    const email = normalizeOptionalString(recipient.email);
    if (!email) {
      throw new Error(`email recipients[${index}].email is required.`);
    }

    if (!isValidRecipientEmail(email)) {
      throw new Error(`email recipients[${index}].email must be a valid email.`);
    }

    const id = normalizeOptionalString(recipient.id) || createRecipientId(EMAIL_RECIPIENT_ID_PREFIX);
    const active =
      recipient.active === undefined ? true : toBoolean(recipient.active, `email recipients[${index}].active`);

    return {
      id,
      email,
      active
    };
  });

  const seenIds = new Set();
  const seenEmails = new Set();

  normalizedRecipients.forEach((recipient) => {
    if (seenIds.has(recipient.id)) {
      throw new Error(`email recipients contains duplicate id: ${recipient.id}.`);
    }

    const key = recipient.email.toLowerCase();
    if (seenEmails.has(key)) {
      throw new Error(`email recipients contains duplicate email: ${recipient.email}.`);
    }

    seenIds.add(recipient.id);
    seenEmails.add(key);
  });

  return normalizedRecipients;
}

function normalizeSmsRecipients(inputRecipients) {
  const normalizedRecipients = inputRecipients.map((entry, index) => {
    const recipient =
      typeof entry === "string"
        ? {
            phone: entry
          }
        : entry;

    if (!recipient || typeof recipient !== "object" || Array.isArray(recipient)) {
      throw new Error(`sms recipients[${index}] must be an object.`);
    }

    const phone = normalizeOptionalString(recipient.phone);
    if (!phone) {
      throw new Error(`sms recipients[${index}].phone is required.`);
    }

    if (!isValidPhoneNumber(phone)) {
      throw new Error(`sms recipients[${index}].phone must be a valid phone number.`);
    }

    const id = normalizeOptionalString(recipient.id) || createRecipientId(SMS_RECIPIENT_ID_PREFIX);
    const active =
      recipient.active === undefined ? true : toBoolean(recipient.active, `sms recipients[${index}].active`);

    return {
      id,
      phone,
      active
    };
  });

  const seenIds = new Set();
  const seenPhones = new Set();

  normalizedRecipients.forEach((recipient) => {
    if (seenIds.has(recipient.id)) {
      throw new Error(`sms recipients contains duplicate id: ${recipient.id}.`);
    }

    const key = recipient.phone.replace(/\s+/g, "");
    if (seenPhones.has(key)) {
      throw new Error(`sms recipients contains duplicate phone: ${recipient.phone}.`);
    }

    seenIds.add(recipient.id);
    seenPhones.add(key);
  });

  return normalizedRecipients;
}

function buildScheduleSummary(settings) {
  const hasActiveEmailRecipient = settings.recipients.email.some(
    (recipient) => recipient.active && isValidRecipientEmail(recipient.email)
  );

  const isActive =
    settings.alertPreferences.emailAlertsEnabled &&
    settings.alertPreferences.automatedDailyAlertEnabled &&
    hasActiveEmailRecipient;

  if (!isActive) {
    return "Paused - automated email alerts are currently inactive.";
  }

  return `Active - sends daily at ${settings.alertPreferences.dailyAlertTime} ${settings.alertPreferences.timezoneLabel}`;
}

function calculateDailySubsidyPreview(settings) {
  const residentCount = Number(settings.facility.residentCount);
  const rate = Number(settings.anacc.ratePerResidentPerDay);

  if (!Number.isFinite(residentCount) || !Number.isFinite(rate)) {
    return 0;
  }

  return residentCount * rate;
}

function getSettings() {
  const snapshot = cloneSettings(settingsStore);

  return {
    ...snapshot,
    alertPreferences: {
      ...snapshot.alertPreferences,
      scheduleSummary: buildScheduleSummary(snapshot)
    },
    anacc: {
      ...snapshot.anacc,
      dailySubsidyPreview: calculateDailySubsidyPreview(snapshot)
    }
  };
}

function getRecipients() {
  return cloneRecipients(settingsStore.recipients);
}

function updateSettings(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("settings payload must be an object.");
  }

  const nextSettings = cloneSettings(settingsStore);

  if (hasOwnProperty(input, "facility")) {
    if (!input.facility || typeof input.facility !== "object" || Array.isArray(input.facility)) {
      throw new Error("facility must be an object.");
    }

    if (hasOwnProperty(input.facility, "name")) {
      nextSettings.facility.name = normalizeOptionalString(input.facility.name);
    }

    if (hasOwnProperty(input.facility, "abn")) {
      nextSettings.facility.abn = normalizeOptionalString(input.facility.abn);
    }

    if (hasOwnProperty(input.facility, "state")) {
      nextSettings.facility.state = normalizeOptionalString(input.facility.state);
    }

    if (hasOwnProperty(input.facility, "streetAddress")) {
      nextSettings.facility.streetAddress = normalizeOptionalString(input.facility.streetAddress);
    }

    if (hasOwnProperty(input.facility, "postcode")) {
      nextSettings.facility.postcode = normalizeOptionalString(input.facility.postcode);
    }

    if (hasOwnProperty(input.facility, "residentCount")) {
      nextSettings.facility.residentCount = toPositiveInteger(
        input.facility.residentCount,
        "facility.residentCount"
      );
    }
  }

  if (hasOwnProperty(input, "manager")) {
    if (!input.manager || typeof input.manager !== "object" || Array.isArray(input.manager)) {
      throw new Error("manager must be an object.");
    }

    if (hasOwnProperty(input.manager, "name")) {
      nextSettings.manager.name = normalizeOptionalString(input.manager.name);
    }

    if (hasOwnProperty(input.manager, "email")) {
      nextSettings.manager.email = normalizeOptionalString(input.manager.email);
    }

    if (hasOwnProperty(input.manager, "phone")) {
      nextSettings.manager.phone = normalizeOptionalString(input.manager.phone);
    }
  }

  if (hasOwnProperty(input, "alertPreferences")) {
    if (
      !input.alertPreferences ||
      typeof input.alertPreferences !== "object" ||
      Array.isArray(input.alertPreferences)
    ) {
      throw new Error("alertPreferences must be an object.");
    }

    if (hasOwnProperty(input.alertPreferences, "dailyAlertTime")) {
      nextSettings.alertPreferences.dailyAlertTime = normalizeOptionalString(
        input.alertPreferences.dailyAlertTime
      );
    }

    if (hasOwnProperty(input.alertPreferences, "emailAlertsEnabled")) {
      nextSettings.alertPreferences.emailAlertsEnabled = toBoolean(
        input.alertPreferences.emailAlertsEnabled,
        "alertPreferences.emailAlertsEnabled"
      );
    }

    if (hasOwnProperty(input.alertPreferences, "smsAlertsEnabled")) {
      nextSettings.alertPreferences.smsAlertsEnabled = toBoolean(
        input.alertPreferences.smsAlertsEnabled,
        "alertPreferences.smsAlertsEnabled"
      );
    }

    if (hasOwnProperty(input.alertPreferences, "automatedDailyAlertEnabled")) {
      nextSettings.alertPreferences.automatedDailyAlertEnabled = toBoolean(
        input.alertPreferences.automatedDailyAlertEnabled,
        "alertPreferences.automatedDailyAlertEnabled"
      );
    }

    if (hasOwnProperty(input.alertPreferences, "timezoneLabel")) {
      nextSettings.alertPreferences.timezoneLabel = normalizeOptionalString(
        input.alertPreferences.timezoneLabel
      );
    }

    if (hasOwnProperty(input.alertPreferences, "lastSentDate")) {
      nextSettings.alertPreferences.lastSentDate = toOptionalDate(input.alertPreferences.lastSentDate);
    }
  }

  if (hasOwnProperty(input, "anacc")) {
    if (!input.anacc || typeof input.anacc !== "object" || Array.isArray(input.anacc)) {
      throw new Error("anacc must be an object.");
    }

    if (hasOwnProperty(input.anacc, "ratePerResidentPerDay")) {
      nextSettings.anacc.ratePerResidentPerDay = toNonNegativeNumber(
        input.anacc.ratePerResidentPerDay,
        "anacc.ratePerResidentPerDay"
      );
    }
  }

  validateSettingsSnapshot(nextSettings);
  settingsStore = nextSettings;

  return getSettings();
}

function updateRecipients(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("recipients payload must be an object.");
  }

  const nextSettings = cloneSettings(settingsStore);

  if (hasOwnProperty(input, "email")) {
    if (!Array.isArray(input.email)) {
      throw new Error("email recipients must be an array.");
    }

    nextSettings.recipients.email = normalizeEmailRecipients(input.email);
  }

  if (hasOwnProperty(input, "sms")) {
    if (!Array.isArray(input.sms)) {
      throw new Error("sms recipients must be an array.");
    }

    nextSettings.recipients.sms = normalizeSmsRecipients(input.sms);
  }

  validateSettingsSnapshot(nextSettings);
  settingsStore = nextSettings;
  resetRecipientSequences(settingsStore.recipients);

  return getRecipients();
}

function getActiveEmailRecipientAddresses() {
  return settingsStore.recipients.email
    .filter((recipient) => recipient.active)
    .map((recipient) => recipient.email)
    .filter((email) => isValidRecipientEmail(email));
}

function getAlertSchedulerSettings() {
  return {
    enabled:
      settingsStore.alertPreferences.automatedDailyAlertEnabled &&
      settingsStore.alertPreferences.emailAlertsEnabled,
    alertTime: settingsStore.alertPreferences.dailyAlertTime,
    recipientEmails: getActiveEmailRecipientAddresses(),
    lastSentDate: settingsStore.alertPreferences.lastSentDate
  };
}

function setLastSentDate(dateString) {
  const normalizedDate = normalizeOptionalString(dateString);
  if (!isValidDateString(normalizedDate)) {
    throw new Error("alertPreferences.lastSentDate must be in YYYY-MM-DD format.");
  }

  const nextSettings = cloneSettings(settingsStore);
  nextSettings.alertPreferences.lastSentDate = normalizedDate;

  validateSettingsSnapshot(nextSettings);
  settingsStore = nextSettings;

  return getAlertSchedulerSettings();
}

function resetSettingsForTests(options = {}) {
  settingsStore = createInitialSettings(options);
  validateSettingsSnapshot(settingsStore);
  resetRecipientSequences(settingsStore.recipients);
}

module.exports = {
  DEFAULT_ALERT_TIME,
  DEFAULT_TIMEZONE_LABEL,
  isValidAlertTime,
  isValidRecipientEmail,
  isValidPostcode,
  isValidPhoneNumber,
  getSettings,
  updateSettings,
  getRecipients,
  updateRecipients,
  getActiveEmailRecipientAddresses,
  getAlertSchedulerSettings,
  setLastSentDate,
  resetSettingsForTests
};
