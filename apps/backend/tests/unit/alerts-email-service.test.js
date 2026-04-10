const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ALERT_EMAIL_SUBJECT,
  buildAlertEmailText,
  sendDailyAlertEmail
} = require("../../src/features/alerts/email-service");
const {
  updateAlertSettings,
  resetAlertSettingsForTests
} = require("../../src/features/alerts/settings-service");

function getSampleAlert() {
  return {
    date: "2026-04-12",
    status: "ACTION_NEEDED",
    totalMinutesGap: 2100,
    rnMinutesGap: 0,
    recommendedRole: "PCW",
    recommendedExtraMinutes: 2100,
    message: "Action needed: add 2100 total care minutes. Prioritise PCW coverage."
  };
}

test.beforeEach(() => {
  resetAlertSettingsForTests({
    initialRecipientEmail: "ops@example.com"
  });
});

test("buildAlertEmailText includes expected fields", () => {
  const text = buildAlertEmailText(getSampleAlert());

  assert.equal(
    text,
    [
      "Date: 2026-04-12",
      "Status: ACTION_NEEDED",
      "Message: Action needed: add 2100 total care minutes. Prioritise PCW coverage.",
      "Recommended Role: PCW",
      "Extra Minutes Needed: 2100"
    ].join("\n")
  );
});

test("validates missing RESEND_API_KEY", async () => {
  await assert.rejects(
    () =>
      sendDailyAlertEmail(
        {
          date: "2026-04-12"
        },
        {
          runtimeConfig: {
            resendApiKey: "",
            alertEmailTo: "ops@example.com",
            alertEmailFrom: "alerts@example.com"
          },
          alertService: () => getSampleAlert()
        }
      ),
    /RESEND_API_KEY is not configured\./
  );
});

test("throws when resend returns provider error", async () => {
  await assert.rejects(
    () =>
      sendDailyAlertEmail(
        {
          date: "2026-04-12"
        },
        {
          runtimeConfig: {
            resendApiKey: "re_test_key",
            alertEmailTo: "ops@example.com",
            alertEmailFrom: "alerts@example.com"
          },
          alertService: () => getSampleAlert(),
          createResendClient: () => ({
            emails: {
              send: async () => ({
                data: null,
                error: {
                  message: "Invalid sender domain."
                }
              })
            }
          })
        }
      ),
    /Failed to send alert email: Invalid sender domain\./
  );
});

test("sends alert email using existing alert payload", async () => {
  const sentPayloads = [];
  const requestedDates = [];
  const runtimeConfig = {
    resendApiKey: "re_test_key",
    alertEmailTo: "ops@example.com,manager@example.com",
    alertEmailFrom: "alerts@example.com"
  };

  const result = await sendDailyAlertEmail(
    {
      date: "2026-04-12"
    },
    {
      runtimeConfig,
      alertService: ({ date }) => {
        requestedDates.push(date);
        return getSampleAlert();
      },
      createResendClient: (apiKey) => {
        assert.equal(apiKey, runtimeConfig.resendApiKey);

        return {
          emails: {
            send: async (payload) => {
              sentPayloads.push(payload);
              return {
                data: {
                  id: "email_123"
                },
                error: null
              };
            }
          }
        };
      }
    }
  );

  assert.deepEqual(requestedDates, ["2026-04-12"]);
  assert.equal(sentPayloads.length, 1);
  assert.deepEqual(sentPayloads[0], {
    from: "alerts@example.com",
    to: ["ops@example.com", "manager@example.com"],
    subject: ALERT_EMAIL_SUBJECT,
    text: buildAlertEmailText(getSampleAlert())
  });

  assert.deepEqual(result, {
    message: "Alert email sent successfully.",
    date: "2026-04-12",
    status: "ACTION_NEEDED"
  });
});

test("manual email sending works independently when auto schedule is disabled", async () => {
  updateAlertSettings({
    enabled: false
  });

  let sendCount = 0;

  const result = await sendDailyAlertEmail(
    {
      date: "2026-04-12"
    },
    {
      runtimeConfig: {
        resendApiKey: "re_test_key",
        alertEmailTo: "ops@example.com",
        alertEmailFrom: "alerts@example.com"
      },
      alertService: () => getSampleAlert(),
      createResendClient: () => ({
        emails: {
          send: async () => {
            sendCount += 1;
            return {
              data: {
                id: "email_456"
              },
              error: null
            };
          }
        }
      })
    }
  );

  assert.equal(sendCount, 1);
  assert.deepEqual(result, {
    message: "Alert email sent successfully.",
    date: "2026-04-12",
    status: "ACTION_NEEDED"
  });
});
