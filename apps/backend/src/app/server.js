const express = require("express");
const cors = require("cors");

const { getRuntimeConfig } = require("../config/runtime");
const { getDashboardData, getDashboardTrendData } = require("../features/dashboard/service");
const {
  listStaff,
  getStaffById,
  createStaff,
  updateStaff,
  deleteStaff,
  hasStaffId
} = require("../features/staff/service");
const {
  listShifts,
  listShiftsByDate,
  createShift,
  updateShift,
  deleteShift,
  deleteShiftsByStaffId
} = require("../features/shifts/service");
const { getQuarterForecastData } = require("../features/forecast/service");
const { getDailyAlert } = require("../features/alerts/service");
const { getRnCoverage } = require("../features/rn-coverage/service");
const { getStaffExpiryData } = require("../features/staff-expiry/service");
const {
  listShiftTemplates,
  saveWeekAsTemplate,
  previewShiftTemplateApply,
  applyShiftTemplate
} = require("../features/shift-templates/service");
const {
  listQualificationTypes,
  listEffectiveStaffQualifications,
  saveStaffQualifications,
  upsertLegacyQualificationsForStaff,
  deleteStaffQualificationsByStaffId
} = require("../features/staff-qualifications/service");
const { sendDailyAlertEmail } = require("../features/alerts/email-service");
const {
  getAlertSettings,
  updateAlertSettings
} = require("../features/alerts/settings-service");
const { createAlertScheduler } = require("../features/alerts/scheduler");
const {
  getSettings,
  updateSettings,
  getRecipients,
  updateRecipients,
  getActiveEmailRecipientAddresses
} = require("../features/settings/service");
const { generateAuditPdfReport } = require("../features/pdf-reports/service");

const app = express();
const runtimeConfig = getRuntimeConfig();
const alertScheduler = createAlertScheduler({
  sendEmail: ({ date, recipientEmail, recipientEmails }) =>
    sendDailyAlertEmail(
      {
        date,
        recipientEmails:
          Array.isArray(recipientEmails) && recipientEmails.length > 0
            ? recipientEmails
            : recipientEmail
              ? [recipientEmail]
              : undefined
      },
      {
        runtimeConfig
      }
    ),
  onTickError: (error) => {
    // Keep scheduler failures visible without crashing the API process.
    console.error(`Alert scheduler error: ${error?.message || "Unknown error."}`);
  }
});

app.use(cors());
app.use(express.json());

function sendBadRequest(res, error) {
  res.status(400).json({
    error: error?.message || "Request failed."
  });
}

function runSafely(res, handler) {
  try {
    handler();
  } catch (error) {
    sendBadRequest(res, error);
  }
}

async function runSafelyAsync(res, handler) {
  try {
    await handler();
  } catch (error) {
    sendBadRequest(res, error);
  }
}

function toSettingsResponse(settingsPayload) {
  return {
    facility: settingsPayload.facility,
    manager: settingsPayload.manager,
    alertPreferences: settingsPayload.alertPreferences,
    anacc: settingsPayload.anacc
  };
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    frontendBaseUrl: runtimeConfig.frontendBaseUrl
  });
});

app.get("/api/dashboard", (req, res) => {
  runSafely(res, () => {
    res.json(
      getDashboardData({
        date: req.query.date
      })
    );
  });
});

app.get("/api/dashboard/trend", (req, res) => {
  runSafely(res, () => {
    res.json(
      getDashboardTrendData({
        endDate: req.query.endDate,
        days: req.query.days
      })
    );
  });
});

app.get("/api/forecast", (req, res) => {
  runSafely(res, () => {
    res.json(
      getQuarterForecastData({
        date: req.query.date
      })
    );
  });
});

app.get("/api/alerts", (req, res) => {
  runSafely(res, () => {
    res.json(
      getDailyAlert({
        date: req.query.date
      })
    );
  });
});

app.get("/api/rn-coverage", (req, res) => {
  runSafely(res, () => {
    res.json(
      getRnCoverage({
        date: req.query.date
      })
    );
  });
});

app.get("/api/staff/expiries", (req, res) => {
  runSafely(res, () => {
    res.json(
      getStaffExpiryData({
        filter: req.query.filter,
        referenceDate: req.query.referenceDate
      })
    );
  });
});

app.get("/api/settings", (req, res) => {
  runSafely(res, () => {
    res.json(toSettingsResponse(getSettings()));
  });
});

app.put("/api/settings", (req, res) => {
  runSafely(res, () => {
    const updatedSettings = updateSettings(req.body || {});
    res.json(toSettingsResponse(updatedSettings));
  });
});

app.get("/api/settings/recipients", (req, res) => {
  runSafely(res, () => {
    res.json(getRecipients());
  });
});

app.put("/api/settings/recipients", (req, res) => {
  runSafely(res, () => {
    res.json(updateRecipients(req.body || {}));
  });
});

app.get("/api/alert-settings", (req, res) => {
  runSafely(res, () => {
    res.json(getAlertSettings());
  });
});

app.put("/api/alert-settings", (req, res) => {
  runSafely(res, () => {
    res.json(updateAlertSettings(req.body || {}));
  });
});

app.post("/api/alerts/send-email", async (req, res) => {
  await runSafelyAsync(res, async () => {
    const activeRecipientEmails = getActiveEmailRecipientAddresses();
    const result = await sendDailyAlertEmail(
      {
        date: req.body?.date,
        recipientEmails: activeRecipientEmails.length > 0 ? activeRecipientEmails : undefined
      },
      {
        runtimeConfig
      }
    );

    res.json(result);
  });
});

app.get("/api/reports/pdf", (req, res) => {
  runSafely(res, () => {
    const report = generateAuditPdfReport({
      startDate: req.query.startDate,
      endDate: req.query.endDate
    });

    res.setHeader("Content-Type", report.contentType);
    res.setHeader("Content-Disposition", `attachment; filename=\"${report.fileName}\"`);
    res.send(report.buffer);
  });
});

app.get("/api/staff", (req, res) => {
  res.json(listStaff());
});

app.post("/api/staff", (req, res) => {
  runSafely(res, () => {
    const createdStaff = createStaff(req.body);
    upsertLegacyQualificationsForStaff(createdStaff.id, req.body || {});
    res.status(201).json(createdStaff);
  });
});

app.put("/api/staff/:staffId", (req, res) => {
  runSafely(res, () => {
    const updatedStaff = updateStaff(req.params.staffId, req.body || {});
    upsertLegacyQualificationsForStaff(updatedStaff.id, req.body || {});
    res.json(updatedStaff);
  });
});

app.delete("/api/staff/:staffId", (req, res) => {
  runSafely(res, () => {
    const deletedStaff = deleteStaff(req.params.staffId, {
        removeShiftsByStaffId: deleteShiftsByStaffId
      });
    deletedStaff.removedQualificationCount = deleteStaffQualificationsByStaffId(req.params.staffId);
    res.json(deletedStaff);
  });
});

app.get("/api/staff/:staffId/qualifications", (req, res) => {
  runSafely(res, () => {
    res.json({
      staffId: req.params.staffId,
      referenceDate: req.query.referenceDate,
      qualificationTypes: listQualificationTypes(),
      qualifications: listEffectiveStaffQualifications(req.params.staffId, {
        referenceDate: req.query.referenceDate
      })
    });
  });
});

app.put("/api/staff/:staffId/qualifications", (req, res) => {
  runSafely(res, () => {
    saveStaffQualifications(req.params.staffId, req.body?.qualifications || []);
    res.json({
      staffId: req.params.staffId,
      qualificationTypes: listQualificationTypes(),
      qualifications: listEffectiveStaffQualifications(req.params.staffId, {
        referenceDate: req.body?.referenceDate
      })
    });
  });
});

app.get("/api/shifts", (req, res) => {
  runSafely(res, () => {
    if (String(req.query.scope || "").trim().toLowerCase() === "all") {
      res.json(listShifts());
      return;
    }

    res.json(listShiftsByDate(req.query.date));
  });
});

app.post("/api/shifts", (req, res) => {
  runSafely(res, () => {
    res.status(201).json(
      createShift(req.body, {
        staffExists: hasStaffId,
        getStaffSnapshot: getStaffById
      })
    );
  });
});

app.put("/api/shifts/:shiftId", (req, res) => {
  runSafely(res, () => {
    res.json(
      updateShift(req.params.shiftId, req.body || {}, {
        staffExists: hasStaffId,
        getStaffSnapshot: getStaffById
      })
    );
  });
});

app.delete("/api/shifts/:shiftId", (req, res) => {
  runSafely(res, () => {
    res.json(deleteShift(req.params.shiftId));
  });
});

app.get("/api/shift-templates", (req, res) => {
  runSafely(res, () => {
    res.json(listShiftTemplates());
  });
});

app.post("/api/shift-templates", (req, res) => {
  runSafely(res, () => {
    res.status(201).json(saveWeekAsTemplate(req.body || {}));
  });
});

app.post("/api/shift-templates/:templateId/preview", (req, res) => {
  runSafely(res, () => {
    res.json(previewShiftTemplateApply(req.params.templateId, req.body || {}));
  });
});

app.post("/api/shift-templates/:templateId/apply", (req, res) => {
  runSafely(res, () => {
    res.json(applyShiftTemplate(req.params.templateId, req.body || {}));
  });
});

app.get("/api/dashboard/test", (req, res) => {
  runSafely(res, () => {
    res.json(
      getDashboardData({
        date: req.query.date
      })
    );
  });
});

if (require.main === module) {
  alertScheduler.start();
  app.listen(runtimeConfig.port, () => {
    // Minimal startup log for local debugging.
    console.log(`Backend running at http://localhost:${runtimeConfig.port}`);
  });
}

module.exports = {
  app
};
