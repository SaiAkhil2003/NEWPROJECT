const { getTodayDateString } = require("../shifts/service");
const {
  getAlertSchedulerSettings,
  setLastSentDate,
  isValidAlertTime,
  isValidRecipientEmail
} = require("./settings-service");

const CHECK_INTERVAL_MS = 60 * 1000;

function getTimeString(referenceDate = new Date()) {
  const hours = String(referenceDate.getHours()).padStart(2, "0");
  const minutes = String(referenceDate.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function normalizeRecipientEmails(settings = {}) {
  if (Array.isArray(settings.recipientEmails)) {
    return settings.recipientEmails
      .map((entry) => String(entry || "").trim())
      .filter(Boolean);
  }

  const fallbackRecipient = String(settings.recipientEmail || "").trim();
  return fallbackRecipient ? [fallbackRecipient] : [];
}

async function runAlertSchedulerTick(options = {}) {
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();
  const readSettings = options.readSettings || getAlertSchedulerSettings;
  const writeLastSentDate = options.writeLastSentDate || setLastSentDate;
  const sendEmail = options.sendEmail;

  if (typeof sendEmail !== "function") {
    throw new Error("sendEmail function is required for scheduler tick.");
  }

  const settings = readSettings();
  const recipientEmails = normalizeRecipientEmails(settings);
  const today = getTodayDateString(now);
  const currentTime = getTimeString(now);

  if (!settings.enabled) {
    return {
      sent: false,
      reason: "disabled"
    };
  }

  if (!isValidAlertTime(settings.alertTime)) {
    return {
      sent: false,
      reason: "invalid_alert_time"
    };
  }

  if (
    recipientEmails.length === 0 ||
    recipientEmails.some((recipientEmail) => !isValidRecipientEmail(recipientEmail))
  ) {
    return {
      sent: false,
      reason: "invalid_recipient_email"
    };
  }

  if (currentTime !== settings.alertTime) {
    return {
      sent: false,
      reason: "time_mismatch"
    };
  }

  if (settings.lastSentDate === today) {
    return {
      sent: false,
      reason: "already_sent_today"
    };
  }

  await sendEmail({
    date: today,
    recipientEmail: recipientEmails[0],
    recipientEmails
  });

  writeLastSentDate(today);

  return {
    sent: true,
    date: today
  };
}

function createAlertScheduler(options = {}) {
  const intervalMs =
    Number.isInteger(options.intervalMs) && options.intervalMs > 0 ? options.intervalMs : CHECK_INTERVAL_MS;
  const readSettings = options.readSettings || getAlertSchedulerSettings;
  const writeLastSentDate = options.writeLastSentDate || setLastSentDate;
  const sendEmail = options.sendEmail;
  const createDate = options.createDate || (() => new Date());
  const onTickError = options.onTickError || (() => {});

  if (typeof sendEmail !== "function") {
    throw new Error("sendEmail function is required to create alert scheduler.");
  }

  let timerId = null;
  let inProgress = false;

  async function tick() {
    if (inProgress) {
      return {
        sent: false,
        reason: "in_progress"
      };
    }

    inProgress = true;
    try {
      return await runAlertSchedulerTick({
        now: createDate(),
        readSettings,
        writeLastSentDate,
        sendEmail
      });
    } catch (error) {
      onTickError(error);
      return {
        sent: false,
        reason: "send_error",
        error
      };
    } finally {
      inProgress = false;
    }
  }

  function start() {
    if (timerId) {
      return;
    }

    void tick();
    timerId = setInterval(() => {
      void tick();
    }, intervalMs);
  }

  function stop() {
    if (!timerId) {
      return;
    }

    clearInterval(timerId);
    timerId = null;
  }

  function isRunning() {
    return timerId !== null;
  }

  return {
    tick,
    start,
    stop,
    isRunning
  };
}

module.exports = {
  CHECK_INTERVAL_MS,
  getTimeString,
  runAlertSchedulerTick,
  createAlertScheduler
};
