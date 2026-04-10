require("dotenv").config();
function toPort(value, fallbackPort) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallbackPort;
  }
  return parsed;
}

function toOptionalString(value) {
  const normalized = String(value || "").trim();
  return normalized || "";
}

function getRuntimeConfig() {
  return {
    port: toPort(process.env.PORT, 3001),
    frontendBaseUrl: process.env.FRONTEND_BASE_URL || "http://localhost:5173",
    resendApiKey: toOptionalString(process.env.RESEND_API_KEY),
    alertEmailTo: toOptionalString(process.env.ALERT_EMAIL_TO),
    alertEmailFrom: toOptionalString(process.env.ALERT_EMAIL_FROM)
  };
}

module.exports = {
  getRuntimeConfig
};
