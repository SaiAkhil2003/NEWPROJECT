const { Resend } = require("resend");

const { getDailyAlert } = require("./service");
const { isValidRecipientEmail } = require("./settings-service");

const ALERT_EMAIL_SUBJECT = "Care Minutes Alert";

function toRequiredConfigValue(value, envName) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    throw new Error(`${envName} is not configured.`);
  }

  return normalized;
}

function normalizeRecipientArray(value, fieldName) {
  const normalizedRecipients = Array.isArray(value)
    ? value
        .map((recipient) => String(recipient || "").trim())
        .filter(Boolean)
    : toRequiredConfigValue(value, fieldName)
        .split(",")
        .map((recipient) => recipient.trim())
        .filter(Boolean);

  if (normalizedRecipients.length === 0) {
    throw new Error(`${fieldName} is not configured.`);
  }

  normalizedRecipients.forEach((recipient) => {
    if (!isValidRecipientEmail(recipient)) {
      throw new Error(`${fieldName} contains an invalid email.`);
    }
  });

  return normalizedRecipients.length === 1 ? normalizedRecipients[0] : normalizedRecipients;
}

function buildAlertEmailText(alert) {
  const recommendedRole = alert.recommendedRole || "-";

  return [
    `Date: ${alert.date}`,
    `Status: ${alert.status}`,
    `Message: ${alert.message}`,
    `Recommended Role: ${recommendedRole}`,
    `Extra Minutes Needed: ${alert.recommendedExtraMinutes}`
  ].join("\n");
}

function createDefaultResendClient(apiKey) {
  return new Resend(apiKey);
}

async function sendDailyAlertEmail(input = {}, options = {}) {
  const runtimeConfig = options.runtimeConfig || {};
  const alertService = options.alertService || getDailyAlert;
  const createResendClient = options.createResendClient || createDefaultResendClient;

  const resendApiKey = toRequiredConfigValue(runtimeConfig.resendApiKey, "RESEND_API_KEY");
  const alertEmailFrom = toRequiredConfigValue(runtimeConfig.alertEmailFrom, "ALERT_EMAIL_FROM");
  const alertEmailTo =
    input.recipientEmails !== undefined
      ? normalizeRecipientArray(input.recipientEmails, "recipientEmails")
      : normalizeRecipientArray(runtimeConfig.alertEmailTo, "ALERT_EMAIL_TO");

  const alert = alertService({
    date: input.date
  });

  const resend = createResendClient(resendApiKey);

  let sendResponse;
  try {
    sendResponse = await resend.emails.send({
      from: alertEmailFrom,
      to: alertEmailTo,
      subject: ALERT_EMAIL_SUBJECT,
      text: buildAlertEmailText(alert)
    });
  } catch (error) {
    throw new Error(`Failed to send alert email: ${error?.message || "Unknown email provider error."}`);
  }

  if (sendResponse?.error) {
    throw new Error(
      `Failed to send alert email: ${
        sendResponse.error.message || "Unknown email provider error."
      }`
    );
  }

  return {
    message: "Alert email sent successfully.",
    date: alert.date,
    status: alert.status
  };
}

module.exports = {
  ALERT_EMAIL_SUBJECT,
  buildAlertEmailText,
  sendDailyAlertEmail
};
