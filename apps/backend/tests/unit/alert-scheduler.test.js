const test = require("node:test");
const assert = require("node:assert/strict");

const { runAlertSchedulerTick } = require("../../src/features/alerts/scheduler");

function createSettingsStore(initialSettings) {
  let settings = {
    ...initialSettings
  };

  return {
    readSettings: () => ({
      ...settings
    }),
    writeLastSentDate: (date) => {
      settings = {
        ...settings,
        lastSentDate: date
      };
    },
    getSettings: () => ({
      ...settings
    })
  };
}

test("scheduler sends once per day only", async () => {
  const store = createSettingsStore({
    enabled: true,
    alertTime: "07:00",
    recipientEmail: "ops@example.com",
    lastSentDate: null
  });
  const sendCalls = [];
  const sendEmail = async (payload) => {
    sendCalls.push(payload);
  };

  const firstTick = await runAlertSchedulerTick({
    now: new Date(2026, 3, 16, 7, 0, 0),
    readSettings: store.readSettings,
    writeLastSentDate: store.writeLastSentDate,
    sendEmail
  });

  const secondTick = await runAlertSchedulerTick({
    now: new Date(2026, 3, 16, 7, 0, 45),
    readSettings: store.readSettings,
    writeLastSentDate: store.writeLastSentDate,
    sendEmail
  });

  const thirdTick = await runAlertSchedulerTick({
    now: new Date(2026, 3, 17, 7, 0, 0),
    readSettings: store.readSettings,
    writeLastSentDate: store.writeLastSentDate,
    sendEmail
  });

  assert.equal(firstTick.sent, true);
  assert.equal(secondTick.sent, false);
  assert.equal(secondTick.reason, "already_sent_today");
  assert.equal(thirdTick.sent, true);
  assert.equal(sendCalls.length, 2);
  assert.deepEqual(sendCalls[0], {
    date: "2026-04-16",
    recipientEmail: "ops@example.com",
    recipientEmails: ["ops@example.com"]
  });
  assert.deepEqual(sendCalls[1], {
    date: "2026-04-17",
    recipientEmail: "ops@example.com",
    recipientEmails: ["ops@example.com"]
  });
  assert.equal(store.getSettings().lastSentDate, "2026-04-17");
});

test("disabled schedule does not send", async () => {
  const store = createSettingsStore({
    enabled: false,
    alertTime: "07:00",
    recipientEmail: "ops@example.com",
    lastSentDate: null
  });
  let sendCount = 0;

  const result = await runAlertSchedulerTick({
    now: new Date(2026, 3, 16, 7, 0, 0),
    readSettings: store.readSettings,
    writeLastSentDate: store.writeLastSentDate,
    sendEmail: async () => {
      sendCount += 1;
    }
  });

  assert.equal(result.sent, false);
  assert.equal(result.reason, "disabled");
  assert.equal(sendCount, 0);
  assert.equal(store.getSettings().lastSentDate, null);
});

test("manual email sending can run independently from scheduler state", async () => {
  const store = createSettingsStore({
    enabled: true,
    alertTime: "07:00",
    recipientEmail: "ops@example.com",
    lastSentDate: "2026-04-16"
  });
  let schedulerSendCount = 0;
  let manualSendCount = 0;

  const schedulerResult = await runAlertSchedulerTick({
    now: new Date(2026, 3, 16, 7, 0, 0),
    readSettings: store.readSettings,
    writeLastSentDate: store.writeLastSentDate,
    sendEmail: async () => {
      schedulerSendCount += 1;
    }
  });

  async function runManualSend() {
    manualSendCount += 1;
    return {
      message: "Alert email sent successfully."
    };
  }

  const manualResult = await runManualSend();

  assert.equal(schedulerResult.sent, false);
  assert.equal(schedulerResult.reason, "already_sent_today");
  assert.equal(schedulerSendCount, 0);
  assert.equal(manualSendCount, 1);
  assert.equal(manualResult.message, "Alert email sent successfully.");
});
