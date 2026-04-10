import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ComplianceTrendChart,
  DailyMinutesBarChart,
  ForecastProgressDonutChart,
  RoleDistributionDonutChart,
  StaffBreakdownDonutChart
} from "./components/dashboard-charts";
import { RnCoverageBar, ToneBadge } from "./components/phase-two/widgets";
import {
  buildTemplateApplyMessage,
  buildTemplatePreviewMessage,
  formatShiftWindow,
  getExpiryFilterOptions,
  summarizeRnCoverageWeek
} from "./utils/phase-two";
import {
  buildForecastModel,
  buildWhatIfScenario,
  getInclusiveDayCount
} from "./utils/forecast";

const DEFAULT_API_BASE_URL = "http://localhost:3001";
const EXPANDED_DEFAULT_MEDIA_QUERY = "(min-width: 768px)";
const DESKTOP_SIDEBAR_MEDIA_QUERY = "(min-width: 1024px)";
const DEFAULT_FORECAST_EXTRA_RN_SHIFTS_PER_WEEK = "3";
const DEFAULT_TEMPLATE_TARGET_MODE = "nextWeek";
const SECTION_KEYS = ["today", "care", "rn", "staff"];
const ROLE_OPTIONS = ["RN", "EN", "PCW"];
const DEFAULT_ALERT_TIME = "07:00";
const EXPIRY_FILTER_OPTIONS = getExpiryFilterOptions();
const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "staff", label: "Staff" },
  { id: "shifts", label: "Shifts" },
  { id: "forecast", label: "Forecast" },
  { id: "alerts", label: "Alerts" },
  { id: "reports", label: "Reports" },
  { id: "settings", label: "Settings" }
];

function getApiBaseUrl() {
  const value = import.meta.env.VITE_API_BASE_URL;
  if (!value) {
    return DEFAULT_API_BASE_URL;
  }

  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function getInitialExpandedSections() {
  const isExpandedDefault =
    typeof window !== "undefined" && window.matchMedia(EXPANDED_DEFAULT_MEDIA_QUERY).matches;

  return SECTION_KEYS.reduce((acc, key) => {
    acc[key] = isExpandedDefault;
    return acc;
  }, {});
}

function getTodayDateString(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, "0");
  const day = String(referenceDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateStringToLocalDate(dateString) {
  const [year, month, day] = String(dateString || "")
    .split("-")
    .map((part) => Number(part));
  return new Date(year, (month || 1) - 1, day || 1);
}

function getWeekStartDateString(dateString) {
  const date = parseDateStringToLocalDate(dateString);
  const dayOfWeek = date.getDay();
  const mondayOffset = (dayOfWeek + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDateRangeFromStartDate(startDate, length) {
  const dates = [];
  const cursor = parseDateStringToLocalDate(startDate);

  for (let index = 0; index < length; index += 1) {
    const year = cursor.getFullYear();
    const month = String(cursor.getMonth() + 1).padStart(2, "0");
    const day = String(cursor.getDate()).padStart(2, "0");
    dates.push(`${year}-${month}-${day}`);
    cursor.setDate(cursor.getDate() + 1);
  }

  return dates;
}

function getDateWithOffset(dateString, offsetDays) {
  const cursor = parseDateStringToLocalDate(dateString);
  cursor.setDate(cursor.getDate() + Number(offsetDays || 0));

  const year = cursor.getFullYear();
  const month = String(cursor.getMonth() + 1).padStart(2, "0");
  const day = String(cursor.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getWeekDateRange(dateString) {
  const startDate = getWeekStartDateString(dateString);
  const dates = getDateRangeFromStartDate(startDate, 7);

  return {
    startDate,
    endDate: dates.at(-1) || startDate,
    dates
  };
}

function toStringValue(value) {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value);
}

function createDefaultSettingsForm() {
  return {
    facility: {
      name: "",
      abn: "",
      state: "",
      streetAddress: "",
      postcode: "",
      residentCount: "100"
    },
    manager: {
      name: "",
      email: "",
      phone: ""
    },
    alertPreferences: {
      dailyAlertTime: DEFAULT_ALERT_TIME,
      emailAlertsEnabled: true,
      smsAlertsEnabled: false,
      automatedDailyAlertEnabled: true,
      timezoneLabel: "AEST"
    },
    anacc: {
      ratePerResidentPerDay: "240"
    }
  };
}

function createDefaultRecipientsForm() {
  return {
    email: [],
    sms: []
  };
}

function createDefaultAdminStaffEditor() {
  return {
    id: "",
    name: "",
    role: ROLE_OPTIONS[0],
    isAgency: false,
    isActive: true,
    phone: "",
    policeCheckExpiry: "",
    visaExpiry: "",
    ahpraExpiry: "",
    firstAidExpiry: "",
    manualHandlingExpiry: "",
    infectionControlExpiry: ""
  };
}

function mapStaffPayloadToAdminEditor(staffMember = {}) {
  return {
    id: staffMember.id || "",
    name: staffMember.name || "",
    role: staffMember.role || ROLE_OPTIONS[0],
    isAgency: Boolean(staffMember.isAgency),
    isActive: staffMember.isActive !== false,
    phone: staffMember.phone || "",
    policeCheckExpiry: toStringValue(staffMember.policeCheckExpiry),
    visaExpiry: toStringValue(staffMember.visaExpiry),
    ahpraExpiry: toStringValue(staffMember.ahpraExpiry),
    firstAidExpiry: toStringValue(staffMember.firstAidExpiry),
    manualHandlingExpiry: toStringValue(staffMember.manualHandlingExpiry),
    infectionControlExpiry: toStringValue(staffMember.infectionControlExpiry)
  };
}

function createDefaultAdminShiftEditor(referenceDate = getTodayDateString()) {
  return {
    id: "",
    staffId: "",
    date: referenceDate,
    startTime: "07:00",
    endTime: "15:00"
  };
}

function createDefaultShiftForm(referenceDate = getTodayDateString()) {
  return {
    staffId: "",
    date: referenceDate,
    startTime: "07:00",
    endTime: "15:00"
  };
}

function mapShiftPayloadToAdminEditor(shift = {}, fallbackStaffId = "") {
  return {
    id: shift.id || "",
    staffId: shift.staffId || fallbackStaffId,
    date: shift.date || shift.shiftDate || getTodayDateString(),
    startTime: shift.startTime || "07:00",
    endTime: shift.endTime || "15:00"
  };
}

function mapSettingsPayloadToForm(payload = {}) {
  return {
    facility: {
      name: payload?.facility?.name || "",
      abn: payload?.facility?.abn || "",
      state: payload?.facility?.state || "",
      streetAddress: payload?.facility?.streetAddress || "",
      postcode: payload?.facility?.postcode || "",
      residentCount: toStringValue(payload?.facility?.residentCount)
    },
    manager: {
      name: payload?.manager?.name || "",
      email: payload?.manager?.email || "",
      phone: payload?.manager?.phone || ""
    },
    alertPreferences: {
      dailyAlertTime: payload?.alertPreferences?.dailyAlertTime || DEFAULT_ALERT_TIME,
      emailAlertsEnabled: Boolean(payload?.alertPreferences?.emailAlertsEnabled),
      smsAlertsEnabled: Boolean(payload?.alertPreferences?.smsAlertsEnabled),
      automatedDailyAlertEnabled: Boolean(payload?.alertPreferences?.automatedDailyAlertEnabled),
      timezoneLabel: payload?.alertPreferences?.timezoneLabel || "AEST"
    },
    anacc: {
      ratePerResidentPerDay: toStringValue(payload?.anacc?.ratePerResidentPerDay)
    }
  };
}

function mapRecipientsPayloadToForm(payload = {}) {
  return {
    email: Array.isArray(payload?.email)
      ? payload.email.map((entry) => ({
          id: entry.id || `email-${entry.email || ""}`,
          email: entry.email || "",
          active: Boolean(entry.active)
        }))
      : [],
    sms: Array.isArray(payload?.sms)
      ? payload.sms.map((entry) => ({
          id: entry.id || `sms-${entry.phone || ""}`,
          phone: entry.phone || "",
          active: Boolean(entry.active)
        }))
      : []
  };
}

function createTempRecipientId(prefix) {
  return `tmp-${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function getTelephoneHref(phoneNumber) {
  const normalized = String(phoneNumber || "").trim();
  if (!normalized) {
    return "tel:";
  }

  if (normalized.startsWith("+")) {
    return `tel:+${normalized.slice(1).replace(/\D/g, "")}`;
  }

  return `tel:${normalized.replace(/\D/g, "")}`;
}

function getExpiryToneLabel(tone) {
  switch (String(tone || "").toUpperCase()) {
    case "RED":
      return "Urgent";
    case "AMBER":
      return "Watch";
    case "GREEN":
      return "Current";
    default:
      return "Not recorded";
  }
}

function getExpiryHeadline(expiryData) {
  if (!expiryData?.summary) {
    return "No expiry data available.";
  }

  if (expiryData.summary.expiredStaffCount > 0) {
    return `${expiryData.summary.expiredStaffCount} staff with expired qualifications`;
  }

  if (expiryData.summary.expiringSoonStaffCount > 0) {
    return `${expiryData.summary.expiringSoonStaffCount} expiring soon`;
  }

  return "All tracked qualifications are current.";
}

function App() {
  const apiBaseUrl = useMemo(() => getApiBaseUrl(), []);
  const todayDate = useMemo(() => getTodayDateString(), []);

  const [activeView, setActiveView] = useState("dashboard");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [dashboardTrend, setDashboardTrend] = useState(null);
  const [dashboardTrendError, setDashboardTrendError] = useState("");
  const [isDashboardTrendLoading, setIsDashboardTrendLoading] = useState(true);
  const [expandedSections, setExpandedSections] = useState(() => getInitialExpandedSections());

  const [staff, setStaff] = useState([]);
  const [staffError, setStaffError] = useState("");
  const [isStaffLoading, setIsStaffLoading] = useState(true);
  const [staffForm, setStaffForm] = useState({
    name: "",
    role: ROLE_OPTIONS[0],
    isAgency: false
  });
  const [isCreatingStaff, setIsCreatingStaff] = useState(false);
  const [staffActionError, setStaffActionError] = useState("");
  const [staffActionMessage, setStaffActionMessage] = useState("");

  const [shiftDate, setShiftDate] = useState(() => getTodayDateString());
  const [shiftFilterMode, setShiftFilterMode] = useState("day");
  const [shifts, setShifts] = useState([]);
  const [shiftsError, setShiftsError] = useState("");
  const [isShiftsLoading, setIsShiftsLoading] = useState(true);
  const [shiftForm, setShiftForm] = useState(() => createDefaultShiftForm(getTodayDateString()));
  const [isCreatingShift, setIsCreatingShift] = useState(false);
  const [shiftActionError, setShiftActionError] = useState("");
  const [shiftActionMessage, setShiftActionMessage] = useState("");
  const [currentRnCoverage, setCurrentRnCoverage] = useState(null);
  const [currentRnCoverageError, setCurrentRnCoverageError] = useState("");
  const [isCurrentRnCoverageLoading, setIsCurrentRnCoverageLoading] = useState(true);
  const [shiftRnCoverage, setShiftRnCoverage] = useState(null);
  const [shiftRnCoverageError, setShiftRnCoverageError] = useState("");
  const [isShiftRnCoverageLoading, setIsShiftRnCoverageLoading] = useState(true);
  const [shiftTemplates, setShiftTemplates] = useState([]);
  const [shiftTemplatesError, setShiftTemplatesError] = useState("");
  const [isShiftTemplatesLoading, setIsShiftTemplatesLoading] = useState(true);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [isSavingShiftTemplate, setIsSavingShiftTemplate] = useState(false);
  const [isApplyingShiftTemplate, setIsApplyingShiftTemplate] = useState(false);
  const [shiftTemplateActionError, setShiftTemplateActionError] = useState("");
  const [shiftTemplateActionMessage, setShiftTemplateActionMessage] = useState("");
  const [shiftTemplatePreview, setShiftTemplatePreview] = useState(null);
  const [shiftTemplatePreviewError, setShiftTemplatePreviewError] = useState("");
  const [isShiftTemplatePreviewLoading, setIsShiftTemplatePreviewLoading] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templateTargetMode, setTemplateTargetMode] = useState(DEFAULT_TEMPLATE_TARGET_MODE);
  const [templateCustomDate, setTemplateCustomDate] = useState(() =>
    getDateWithOffset(getWeekStartDateString(getTodayDateString()), 7)
  );

  const [forecast, setForecast] = useState(null);
  const [forecastError, setForecastError] = useState("");
  const [isForecastLoading, setIsForecastLoading] = useState(true);
  const [forecastExtraRnShiftsPerWeek, setForecastExtraRnShiftsPerWeek] = useState(
    DEFAULT_FORECAST_EXTRA_RN_SHIFTS_PER_WEEK
  );

  const [alert, setAlert] = useState(null);
  const [alertError, setAlertError] = useState("");
  const [isAlertLoading, setIsAlertLoading] = useState(true);
  const [isSendingAlertEmail, setIsSendingAlertEmail] = useState(false);
  const [alertEmailError, setAlertEmailError] = useState("");
  const [alertEmailMessage, setAlertEmailMessage] = useState("");
  const [settingsForm, setSettingsForm] = useState(() => createDefaultSettingsForm());
  const [settingsLoadError, setSettingsLoadError] = useState("");
  const [isSettingsLoading, setIsSettingsLoading] = useState(true);
  const [isSavingFacilitySettings, setIsSavingFacilitySettings] = useState(false);
  const [facilitySettingsError, setFacilitySettingsError] = useState("");
  const [facilitySettingsMessage, setFacilitySettingsMessage] = useState("");
  const [isSavingManagerSettings, setIsSavingManagerSettings] = useState(false);
  const [managerSettingsError, setManagerSettingsError] = useState("");
  const [managerSettingsMessage, setManagerSettingsMessage] = useState("");
  const [isSavingAlertPreferences, setIsSavingAlertPreferences] = useState(false);
  const [alertPreferencesError, setAlertPreferencesError] = useState("");
  const [alertPreferencesMessage, setAlertPreferencesMessage] = useState("");
  const [isSavingAnaccSettings, setIsSavingAnaccSettings] = useState(false);
  const [anaccSettingsError, setAnaccSettingsError] = useState("");
  const [anaccSettingsMessage, setAnaccSettingsMessage] = useState("");

  const [recipientsForm, setRecipientsForm] = useState(() => createDefaultRecipientsForm());
  const [isRecipientsLoading, setIsRecipientsLoading] = useState(true);
  const [recipientsLoadError, setRecipientsLoadError] = useState("");
  const [isSavingRecipients, setIsSavingRecipients] = useState(false);
  const [recipientSettingsError, setRecipientSettingsError] = useState("");
  const [recipientSettingsMessage, setRecipientSettingsMessage] = useState("");
  const [newEmailRecipient, setNewEmailRecipient] = useState("");
  const [newSmsRecipient, setNewSmsRecipient] = useState("");
  const [staffExpiryFilter, setStaffExpiryFilter] = useState("all");
  const [staffExpiryData, setStaffExpiryData] = useState(null);
  const [staffExpiryError, setStaffExpiryError] = useState("");
  const [isStaffExpiryLoading, setIsStaffExpiryLoading] = useState(true);
  const [isQualificationEditorOpen, setIsQualificationEditorOpen] = useState(false);
  const [qualificationEditorStaffName, setQualificationEditorStaffName] = useState("");
  const [qualificationEditorStaffId, setQualificationEditorStaffId] = useState("");
  const [qualificationEditorTypes, setQualificationEditorTypes] = useState([]);
  const [qualificationEditorRows, setQualificationEditorRows] = useState([]);
  const [qualificationEditorError, setQualificationEditorError] = useState("");
  const [qualificationEditorMessage, setQualificationEditorMessage] = useState("");
  const [isQualificationEditorLoading, setIsQualificationEditorLoading] = useState(false);
  const [isQualificationEditorSaving, setIsQualificationEditorSaving] = useState(false);

  const [reportStartDate, setReportStartDate] = useState(() => getTodayDateString());
  const [reportEndDate, setReportEndDate] = useState(() => getTodayDateString());
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [isAdminRefreshing, setIsAdminRefreshing] = useState(false);
  const [adminActionError, setAdminActionError] = useState("");
  const [adminActionMessage, setAdminActionMessage] = useState("");
  const [allShifts, setAllShifts] = useState([]);
  const [allShiftsError, setAllShiftsError] = useState("");
  const [isAllShiftsLoading, setIsAllShiftsLoading] = useState(true);
  const [adminCrudError, setAdminCrudError] = useState("");
  const [adminCrudMessage, setAdminCrudMessage] = useState("");
  const [isAdminCrudSubmitting, setIsAdminCrudSubmitting] = useState(false);
  const [adminStaffEditor, setAdminStaffEditor] = useState(() => createDefaultAdminStaffEditor());
  const [adminShiftEditor, setAdminShiftEditor] = useState(() =>
    createDefaultAdminShiftEditor(getTodayDateString())
  );

  const staffById = useMemo(() => {
    return staff.reduce((lookup, staffMember) => {
      lookup.set(staffMember.id, staffMember);
      return lookup;
    }, new Map());
  }, [staff]);

  const allShiftsSorted = useMemo(() => {
    return [...allShifts].sort((left, right) => {
      if (left.date === right.date) {
        if (left.startTime === right.startTime) {
          return left.id.localeCompare(right.id);
        }

        return String(left.startTime || "").localeCompare(String(right.startTime || ""));
      }

      return right.date.localeCompare(left.date);
    });
  }, [allShifts]);

  const isAdminView = activeView === "admin";
  const topbarTitle = useMemo(() => {
    if (activeView === "admin") {
      return "Admin";
    }

    const activeNavItem = NAV_ITEMS.find((item) => item.id === activeView);
    return activeNavItem ? activeNavItem.label : "Workspace";
  }, [activeView]);

  useEffect(() => {
    if (!isDrawerOpen) {
      return;
    }

    function handleEscape(event) {
      if (event.key === "Escape") {
        setIsDrawerOpen(false);
      }
    }

    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isDrawerOpen]);

  useEffect(() => {
    document.body.classList.toggle("is-drawer-open", isDrawerOpen);
    return () => {
      document.body.classList.remove("is-drawer-open");
    };
  }, [isDrawerOpen]);

  useEffect(() => {
    const mediaQuery = window.matchMedia(DESKTOP_SIDEBAR_MEDIA_QUERY);
    function handleDesktopChange(event) {
      if (event.matches) {
        setIsDrawerOpen(false);
      }
    }

    handleDesktopChange(mediaQuery);
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleDesktopChange);
    } else {
      mediaQuery.addListener(handleDesktopChange);
    }

    return () => {
      if (typeof mediaQuery.removeEventListener === "function") {
        mediaQuery.removeEventListener("change", handleDesktopChange);
      } else {
        mediaQuery.removeListener(handleDesktopChange);
      }
    };
  }, []);

  const requestJson = useCallback(
    async (path, options = {}) => {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        ...options,
        headers: {
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...(options.headers || {})
        }
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(payload?.error || `Request failed with status ${response.status}`);
      }

      return payload;
    },
    [apiBaseUrl]
  );

  const fetchDashboardData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsLoading(true);
      }

      try {
        const payload = await requestJson("/api/dashboard");
        setData(payload);
        setError("");
      } catch (fetchError) {
        setError(fetchError.message || "Failed to fetch dashboard data");
      } finally {
        if (showLoading) {
          setIsLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchDashboardTrendData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsDashboardTrendLoading(true);
      }

      try {
        const payload = await requestJson("/api/dashboard/trend?days=14");
        setDashboardTrend(payload);
        setDashboardTrendError("");
      } catch (fetchError) {
        setDashboardTrendError(fetchError.message || "Failed to fetch dashboard trend");
      } finally {
        if (showLoading) {
          setIsDashboardTrendLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchStaffData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsStaffLoading(true);
      }

      try {
        const payload = await requestJson("/api/staff");
        setStaff(payload);
        setStaffError("");
      } catch (fetchError) {
        setStaffError(fetchError.message || "Failed to fetch staff");
      } finally {
        if (showLoading) {
          setIsStaffLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchShiftData = useCallback(
    async (date, { showLoading = false, mode = "day" } = {}) => {
      if (showLoading) {
        setIsShiftsLoading(true);
      }

      try {
        if (mode === "week") {
          const weekRange = getWeekDateRange(date);
          const weekPayloads = await Promise.all(
            weekRange.dates.map((dayDate) =>
              requestJson(`/api/shifts?date=${encodeURIComponent(dayDate)}`)
            )
          );

          const payload = weekPayloads
            .flat()
            .sort((left, right) => {
              if (left.date === right.date) {
                return left.id.localeCompare(right.id);
              }

              return left.date.localeCompare(right.date);
            });

          setShifts(payload);
        } else {
          const payload = await requestJson(`/api/shifts?date=${encodeURIComponent(date)}`);
          setShifts(payload);
        }

        setShiftsError("");
      } catch (fetchError) {
        setShiftsError(fetchError.message || "Failed to fetch shifts");
      } finally {
        if (showLoading) {
          setIsShiftsLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchAllShiftData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsAllShiftsLoading(true);
      }

      try {
        const payload = await requestJson("/api/shifts?scope=all");
        setAllShifts(payload);
        setAllShiftsError("");
      } catch (fetchError) {
        setAllShiftsError(fetchError.message || "Failed to fetch shifts");
      } finally {
        if (showLoading) {
          setIsAllShiftsLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchForecastData = useCallback(
    async (date, { showLoading = false } = {}) => {
      if (showLoading) {
        setIsForecastLoading(true);
      }

      try {
        const payload = await requestJson(`/api/forecast?date=${encodeURIComponent(date)}`);
        setForecast(payload);
        setForecastError("");
      } catch (fetchError) {
        setForecastError(fetchError.message || "Failed to fetch forecast");
      } finally {
        if (showLoading) {
          setIsForecastLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchAlertData = useCallback(
    async (date, { showLoading = false } = {}) => {
      if (showLoading) {
        setIsAlertLoading(true);
      }

      try {
        const payload = await requestJson(`/api/alerts?date=${encodeURIComponent(date)}`);
        setAlert(payload);
        setAlertError("");
      } catch (fetchError) {
        setAlertError(fetchError.message || "Failed to fetch alerts");
      } finally {
        if (showLoading) {
          setIsAlertLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchSettingsData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsSettingsLoading(true);
      }

      try {
        const payload = await requestJson("/api/settings");
        setSettingsForm(mapSettingsPayloadToForm(payload));
        setSettingsLoadError("");
      } catch (fetchError) {
        setSettingsLoadError(fetchError.message || "Failed to load settings");
      } finally {
        if (showLoading) {
          setIsSettingsLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchRecipientsData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsRecipientsLoading(true);
      }

      try {
        const payload = await requestJson("/api/settings/recipients");
        setRecipientsForm(mapRecipientsPayloadToForm(payload));
        setRecipientsLoadError("");
      } catch (fetchError) {
        setRecipientsLoadError(fetchError.message || "Failed to load recipients");
      } finally {
        if (showLoading) {
          setIsRecipientsLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchCurrentRnCoverageData = useCallback(
    async (date, { showLoading = false } = {}) => {
      if (showLoading) {
        setIsCurrentRnCoverageLoading(true);
      }

      try {
        const payload = await requestJson(`/api/rn-coverage?date=${encodeURIComponent(date)}`);
        setCurrentRnCoverage(payload);
        setCurrentRnCoverageError("");
      } catch (fetchError) {
        setCurrentRnCoverageError(fetchError.message || "Failed to fetch RN coverage");
      } finally {
        if (showLoading) {
          setIsCurrentRnCoverageLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchShiftRnCoverageData = useCallback(
    async (date, { showLoading = false } = {}) => {
      if (showLoading) {
        setIsShiftRnCoverageLoading(true);
      }

      try {
        const payload = await requestJson(`/api/rn-coverage?date=${encodeURIComponent(date)}`);
        setShiftRnCoverage(payload);
        setShiftRnCoverageError("");
      } catch (fetchError) {
        setShiftRnCoverageError(fetchError.message || "Failed to fetch RN coverage");
      } finally {
        if (showLoading) {
          setIsShiftRnCoverageLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchStaffExpiryData = useCallback(
    async ({ filter = "all", showLoading = false } = {}) => {
      if (showLoading) {
        setIsStaffExpiryLoading(true);
      }

      try {
        const query = new URLSearchParams({
          filter,
          referenceDate: todayDate
        });
        const payload = await requestJson(`/api/staff/expiries?${query.toString()}`);
        setStaffExpiryData(payload);
        setStaffExpiryError("");
      } catch (fetchError) {
        setStaffExpiryError(fetchError.message || "Failed to fetch qualification expiry data");
      } finally {
        if (showLoading) {
          setIsStaffExpiryLoading(false);
        }
      }
    },
    [requestJson, todayDate]
  );

  const fetchShiftTemplatesData = useCallback(
    async ({ showLoading = false } = {}) => {
      if (showLoading) {
        setIsShiftTemplatesLoading(true);
      }

      try {
        const payload = await requestJson("/api/shift-templates");
        setShiftTemplates(Array.isArray(payload) ? payload : []);
        setShiftTemplatesError("");
      } catch (fetchError) {
        setShiftTemplatesError(fetchError.message || "Failed to fetch shift templates");
      } finally {
        if (showLoading) {
          setIsShiftTemplatesLoading(false);
        }
      }
    },
    [requestJson]
  );

  const fetchShiftTemplatePreview = useCallback(
    async (templateId, targetDate, { showLoading = false } = {}) => {
      if (!templateId || !targetDate) {
        setShiftTemplatePreview(null);
        setShiftTemplatePreviewError("");
        return;
      }

      if (showLoading) {
        setIsShiftTemplatePreviewLoading(true);
      }

      try {
        setShiftTemplatePreview(null);
        const payload = await requestJson(
          `/api/shift-templates/${encodeURIComponent(templateId)}/preview`,
          {
            method: "POST",
            body: JSON.stringify({
              targetDate
            })
          }
        );
        setShiftTemplatePreview(payload);
        setShiftTemplatePreviewError("");
      } catch (fetchError) {
        setShiftTemplatePreview(null);
        setShiftTemplatePreviewError(fetchError.message || "Failed to preview shift template");
      } finally {
        if (showLoading) {
          setIsShiftTemplatePreviewLoading(false);
        }
      }
    },
    [requestJson]
  );

  useEffect(() => {
    fetchDashboardData({ showLoading: true });
    fetchDashboardTrendData({ showLoading: true });
    fetchStaffData({ showLoading: true });
  }, [fetchDashboardData, fetchDashboardTrendData, fetchStaffData]);

  useEffect(() => {
    fetchShiftData(shiftDate, { showLoading: true, mode: shiftFilterMode });
  }, [fetchShiftData, shiftDate, shiftFilterMode]);

  useEffect(() => {
    fetchAllShiftData({ showLoading: true });
  }, [fetchAllShiftData]);

  useEffect(() => {
    fetchForecastData(todayDate, { showLoading: true });
  }, [fetchForecastData, todayDate]);

  useEffect(() => {
    fetchAlertData(todayDate, { showLoading: true });
  }, [fetchAlertData, todayDate]);

  useEffect(() => {
    fetchSettingsData({ showLoading: true });
    fetchRecipientsData({ showLoading: true });
  }, [fetchSettingsData, fetchRecipientsData]);

  useEffect(() => {
    fetchCurrentRnCoverageData(todayDate, { showLoading: true });
  }, [fetchCurrentRnCoverageData, todayDate]);

  useEffect(() => {
    fetchShiftRnCoverageData(shiftDate, { showLoading: true });
  }, [fetchShiftRnCoverageData, shiftDate]);

  useEffect(() => {
    fetchStaffExpiryData({
      filter: staffExpiryFilter,
      showLoading: true
    });
  }, [fetchStaffExpiryData, staffExpiryFilter]);

  useEffect(() => {
    fetchShiftTemplatesData({ showLoading: true });
  }, [fetchShiftTemplatesData]);

  useEffect(() => {
    setShiftForm((previousState) => {
      if (staff.length === 0) {
        if (!previousState.staffId) {
          return previousState;
        }

        return {
          ...previousState,
          staffId: ""
        };
      }

      const hasCurrentSelection = staff.some((staffMember) => staffMember.id === previousState.staffId);
      if (hasCurrentSelection) {
        return previousState;
      }

      return {
        ...previousState,
        staffId: staff[0].id
      };
    });
  }, [staff]);

  useEffect(() => {
    setShiftForm((previousState) => {
      if (shiftFilterMode !== "day" && previousState.date) {
        return previousState;
      }

      if (previousState.date === shiftDate) {
        return previousState;
      }

      return {
        ...previousState,
        date: shiftDate
      };
    });
  }, [shiftDate, shiftFilterMode]);

  useEffect(() => {
    if (staff.length === 0) {
      setAdminStaffEditor(createDefaultAdminStaffEditor());
      return;
    }

    const selectedStaff =
      staff.find((staffMember) => staffMember.id === adminStaffEditor.id) || staff[0];

    setAdminStaffEditor(mapStaffPayloadToAdminEditor(selectedStaff));
  }, [staff]);

  useEffect(() => {
    if (allShiftsSorted.length === 0) {
      setAdminShiftEditor((previousState) =>
        mapShiftPayloadToAdminEditor(
          {
            date: previousState.date || getTodayDateString(),
            startTime: previousState.startTime,
            endTime: previousState.endTime
          },
          staff[0]?.id || ""
        )
      );
      return;
    }

    const selectedShift =
      allShiftsSorted.find((shift) => shift.id === adminShiftEditor.id) || allShiftsSorted[0];

    setAdminShiftEditor(mapShiftPayloadToAdminEditor(selectedShift, staff[0]?.id || ""));
  }, [allShiftsSorted, staff]);

  useEffect(() => {
    if (shiftTemplates.length === 0) {
      setSelectedTemplateId("");
      return;
    }

    if (shiftTemplates.some((template) => template.id === selectedTemplateId)) {
      return;
    }

    setSelectedTemplateId(shiftTemplates[0].id);
  }, [shiftTemplates, selectedTemplateId]);

  useEffect(() => {
    if (!isTemplateModalOpen) {
      setShiftTemplatePreview(null);
      setShiftTemplatePreviewError("");
    }
  }, [isTemplateModalOpen]);

  useEffect(() => {
    if (!staffActionMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setStaffActionMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [staffActionMessage]);

  useEffect(() => {
    if (!shiftActionMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setShiftActionMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [shiftActionMessage]);

  useEffect(() => {
    if (!shiftTemplateActionMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setShiftTemplateActionMessage("");
    }, 4000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [shiftTemplateActionMessage]);

  useEffect(() => {
    if (!reportMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setReportMessage("");
    }, 4000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [reportMessage]);

  useEffect(() => {
    if (!alertEmailMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setAlertEmailMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [alertEmailMessage]);

  useEffect(() => {
    if (!facilitySettingsMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setFacilitySettingsMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [facilitySettingsMessage]);

  useEffect(() => {
    if (!managerSettingsMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setManagerSettingsMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [managerSettingsMessage]);

  useEffect(() => {
    if (!alertPreferencesMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setAlertPreferencesMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [alertPreferencesMessage]);

  useEffect(() => {
    if (!anaccSettingsMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setAnaccSettingsMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [anaccSettingsMessage]);

  useEffect(() => {
    if (!recipientSettingsMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setRecipientSettingsMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [recipientSettingsMessage]);

  useEffect(() => {
    if (!adminActionMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setAdminActionMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [adminActionMessage]);

  useEffect(() => {
    if (!adminCrudMessage) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setAdminCrudMessage("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [adminCrudMessage]);

  function formatMinutes(minutes) {
    const value = Number(minutes);
    if (!Number.isFinite(value)) {
      return "-";
    }

    return `${Math.round(value).toLocaleString()} min`;
  }

  function formatPercentage(percentage) {
    const value = Number(percentage);
    if (!Number.isFinite(value)) {
      return "-";
    }

    return `${value.toFixed(1)}%`;
  }

  function formatCurrency(amount, currency = "USD", maximumFractionDigits = 0) {
    const value = Number(amount);
    if (!Number.isFinite(value)) {
      return "-";
    }

    return value.toLocaleString(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits
    });
  }

  function formatStaffCount(count) {
    const value = Number(count);
    if (!Number.isFinite(value)) {
      return "-";
    }

    const rounded = Math.round(value);
    return `${rounded.toLocaleString()} staff`;
  }

  function formatGeneratedAt(generatedAt) {
    const parsed = Date.parse(generatedAt);
    if (Number.isNaN(parsed)) {
      return "-";
    }

    return new Date(parsed).toLocaleString();
  }

  const ragStatus = data?.ragStatus || "-";
  const ragClassName = `rag-badge rag-${String(ragStatus).toLowerCase()}`;
  const activeEmailRecipientCount = useMemo(() => {
    return recipientsForm.email.filter((recipient) => recipient.active).length;
  }, [recipientsForm.email]);
  const scheduleSummary = useMemo(() => {
    const { alertPreferences } = settingsForm;
    const isActive =
      alertPreferences.automatedDailyAlertEnabled &&
      alertPreferences.emailAlertsEnabled &&
      activeEmailRecipientCount > 0;

    if (!isActive) {
      return "Paused - automated email alerts are currently inactive.";
    }

    return `Active - sends daily at ${alertPreferences.dailyAlertTime || DEFAULT_ALERT_TIME} ${
      alertPreferences.timezoneLabel || "AEST"
    }`;
  }, [settingsForm, activeEmailRecipientCount]);

  const staffRoleBreakdown = useMemo(() => {
    return staff.reduce(
      (acc, staffMember) => {
        if (staffMember?.isAgency) {
          acc.Agency += 1;
          return acc;
        }

        const role = staffMember?.role;
        if (ROLE_OPTIONS.includes(role)) {
          acc[role] += 1;
        } else {
          acc.Other += 1;
        }

        return acc;
      },
      { RN: 0, EN: 0, PCW: 0, Agency: 0, Other: 0 }
    );
  }, [staff]);

  const shiftRoleMinutes = useMemo(() => {
    return shifts.reduce(
      (acc, shift) => {
        const minutes = Number(shift?.minutes);
        if (!Number.isFinite(minutes) || minutes <= 0) {
          return acc;
        }

        if (shift?.isAgency) {
          acc.Agency += minutes;
          return acc;
        }

        const role = shift?.role;
        if (ROLE_OPTIONS.includes(role)) {
          acc[role] += minutes;
        } else {
          acc.Other += minutes;
        }

        return acc;
      },
      { RN: 0, EN: 0, PCW: 0, Agency: 0, Other: 0 }
    );
  }, [shifts, staffById]);
  const dailySubsidyPreview = useMemo(() => {
    const residentCount = Number(settingsForm.facility.residentCount);
    const rate = Number(settingsForm.anacc.ratePerResidentPerDay);

    if (!Number.isFinite(residentCount) || !Number.isFinite(rate)) {
      return 0;
    }

    return residentCount * rate;
  }, [settingsForm.facility.residentCount, settingsForm.anacc.ratePerResidentPerDay]);
  const forecastModel = useMemo(() => {
    return buildForecastModel(forecast, {
      selectedDate: todayDate,
      todayDate
    });
  }, [forecast, todayDate]);
  const forecastWhatIfScenario = useMemo(() => {
    return buildWhatIfScenario(forecastModel, forecastExtraRnShiftsPerWeek);
  }, [forecastModel, forecastExtraRnShiftsPerWeek]);
  const schedulerIsActive = useMemo(() => {
    const { alertPreferences } = settingsForm;

    return (
      alertPreferences.automatedDailyAlertEnabled &&
      alertPreferences.emailAlertsEnabled &&
      activeEmailRecipientCount > 0
    );
  }, [settingsForm, activeEmailRecipientCount]);
  const selectedWeekStartDate = useMemo(() => getWeekStartDateString(shiftDate), [shiftDate]);
  const nextWeekStartDate = useMemo(
    () => getDateWithOffset(selectedWeekStartDate, 7),
    [selectedWeekStartDate]
  );
  const templateTargetDate =
    templateTargetMode === "nextWeek" ? nextWeekStartDate : templateCustomDate || nextWeekStartDate;
  const staffExpirySummary = staffExpiryData?.summary || null;
  const staffExpiryRecords = staffExpiryData?.staff || [];
  const currentRnCoverageDaysWithGaps = currentRnCoverage?.sevenDaySummary?.daysWithGaps || [];
  const shiftRnCoverageDaysWithGaps = shiftRnCoverage?.sevenDaySummary?.daysWithGaps || [];
  const shiftTemplatePreviewSummary = buildTemplatePreviewMessage(shiftTemplatePreview);
  const currentRnCoverageSummary = useMemo(
    () => summarizeRnCoverageWeek(currentRnCoverage),
    [currentRnCoverage]
  );
  const shiftRnCoverageSummary = useMemo(
    () => summarizeRnCoverageWeek(shiftRnCoverage),
    [shiftRnCoverage]
  );
  const reportRangeDayCount = useMemo(
    () => getInclusiveDayCount(reportStartDate, reportEndDate),
    [reportEndDate, reportStartDate]
  );
  const reportRangeSummary =
    reportRangeDayCount > 0
      ? `${reportStartDate} to ${reportEndDate} (${reportRangeDayCount} days inclusive)`
      : "choose a valid date range";

  useEffect(() => {
    if (!isTemplateModalOpen || !selectedTemplateId || !templateTargetDate) {
      return;
    }

    fetchShiftTemplatePreview(selectedTemplateId, templateTargetDate, {
      showLoading: true
    });
  }, [
    fetchShiftTemplatePreview,
    isTemplateModalOpen,
    selectedTemplateId,
    templateTargetDate
  ]);

  function toggleSection(sectionKey) {
    setExpandedSections((previousState) => ({
      ...previousState,
      [sectionKey]: !previousState[sectionKey]
    }));
  }

  function handleNavigate(nextViewId) {
    setActiveView(nextViewId);
    setIsDrawerOpen(false);
  }

  function handleOpenAdmin() {
    setActiveView("admin");
    setIsDrawerOpen(false);
  }

  function getFileNameFromDisposition(dispositionHeader) {
    if (!dispositionHeader) {
      return "";
    }

    const fileNameMatch =
      dispositionHeader.match(/filename\*=UTF-8''([^;]+)/i) ||
      dispositionHeader.match(/filename="?([^";]+)"?/i);

    if (!fileNameMatch) {
      return "";
    }

    try {
      return decodeURIComponent(fileNameMatch[1]);
    } catch {
      return fileNameMatch[1];
    }
  }

  async function handleCreateStaff(event) {
    event.preventDefault();
    setIsCreatingStaff(true);
    setStaffActionError("");
    setStaffActionMessage("");

    try {
      const createdStaff = await requestJson("/api/staff", {
        method: "POST",
        body: JSON.stringify(staffForm)
      });

      setStaffForm((previousState) => ({
        ...previousState,
        name: "",
        isAgency: false
      }));
      setStaffActionMessage(`Added ${createdStaff.name}.`);
      await fetchStaffData();
    } catch (requestError) {
      setStaffActionError(requestError.message || "Failed to add staff");
    } finally {
      setIsCreatingStaff(false);
    }
  }

  async function handleCreateShift(event) {
    event.preventDefault();
    setIsCreatingShift(true);
    setShiftActionError("");
    setShiftActionMessage("");

    try {
      if (!shiftForm.staffId) {
        throw new Error("Select a staff member.");
      }

      if (!shiftForm.date) {
        throw new Error("Shift date is required.");
      }

      if (!shiftForm.startTime || !shiftForm.endTime) {
        throw new Error("Shift start and end times are required.");
      }

      const createdShift = await requestJson("/api/shifts", {
        method: "POST",
        body: JSON.stringify({
          staffId: shiftForm.staffId,
          date: shiftForm.date,
          startTime: shiftForm.startTime,
          endTime: shiftForm.endTime
        })
      });

      setShiftActionMessage(
        `Shift ${createdShift.id} added for ${shiftForm.date} (${shiftForm.startTime}-${shiftForm.endTime}).`
      );

      await Promise.all([
        fetchDashboardData(),
        fetchDashboardTrendData(),
        fetchShiftData(shiftDate, { mode: shiftFilterMode }),
        fetchAllShiftData(),
        fetchShiftRnCoverageData(shiftDate),
        fetchCurrentRnCoverageData(todayDate),
        fetchForecastData(todayDate),
        fetchAlertData(todayDate)
      ]);
    } catch (requestError) {
      setShiftActionError(requestError.message || "Failed to add shift");
    } finally {
      setIsCreatingShift(false);
    }
  }

  async function handleGeneratePdf(event) {
    event.preventDefault();
    setIsGeneratingReport(true);
    setReportError("");
    setReportMessage("");

    try {
      if (reportRangeDayCount === 0) {
        throw new Error("Select an inclusive date range with an end date on or after the start date.");
      }

      const query = new URLSearchParams({
        startDate: reportStartDate,
        endDate: reportEndDate
      });

      const response = await fetch(`${apiBaseUrl}/api/reports/pdf?${query.toString()}`);
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || `Request failed with status ${response.status}`);
      }

      const blob = await response.blob();
      const fileName =
        getFileNameFromDisposition(response.headers.get("content-disposition")) ||
        `audit-report-${reportStartDate}-to-${reportEndDate}.pdf`;

      const fileUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = fileUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(fileUrl);

      setReportMessage(`PDF generated: ${fileName} (${reportRangeSummary})`);
    } catch (requestError) {
      setReportError(requestError.message || "Failed to generate PDF report");
    } finally {
      setIsGeneratingReport(false);
    }
  }

  async function handleSendAlertEmail() {
    setIsSendingAlertEmail(true);
    setAlertEmailError("");
    setAlertEmailMessage("");

    try {
      const payload = await requestJson("/api/alerts/send-email", {
        method: "POST",
        body: JSON.stringify({
          date: todayDate
        })
      });

      setAlertEmailMessage(payload?.message || "Alert email sent successfully.");
    } catch (requestError) {
      setAlertEmailError(requestError.message || "Failed to send alert email");
    } finally {
      setIsSendingAlertEmail(false);
    }
  }

  async function handleSaveFacilitySettings(event) {
    event.preventDefault();
    setIsSavingFacilitySettings(true);
    setFacilitySettingsError("");
    setFacilitySettingsMessage("");

    try {
      const payload = await requestJson("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          facility: {
            ...settingsForm.facility,
            residentCount: Number(settingsForm.facility.residentCount)
          }
        })
      });

      const nextForm = mapSettingsPayloadToForm(payload);
      setSettingsForm((previousState) => ({
        ...previousState,
        facility: nextForm.facility
      }));
      setFacilitySettingsMessage("Facility details saved.");

      await Promise.all([
        fetchDashboardData(),
        fetchDashboardTrendData(),
        fetchForecastData(todayDate),
        fetchAlertData(todayDate),
        fetchCurrentRnCoverageData(todayDate)
      ]);
    } catch (requestError) {
      setFacilitySettingsError(requestError.message || "Failed to save facility details");
    } finally {
      setIsSavingFacilitySettings(false);
    }
  }

  async function handleSaveManagerSettings(event) {
    event.preventDefault();
    setIsSavingManagerSettings(true);
    setManagerSettingsError("");
    setManagerSettingsMessage("");

    try {
      const payload = await requestJson("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          manager: {
            ...settingsForm.manager
          }
        })
      });

      const nextForm = mapSettingsPayloadToForm(payload);
      setSettingsForm((previousState) => ({
        ...previousState,
        manager: nextForm.manager
      }));
      setManagerSettingsMessage("Manager details saved.");
    } catch (requestError) {
      setManagerSettingsError(requestError.message || "Failed to save manager details");
    } finally {
      setIsSavingManagerSettings(false);
    }
  }

  async function handleSaveAlertPreferences(event) {
    event.preventDefault();
    setIsSavingAlertPreferences(true);
    setAlertPreferencesError("");
    setAlertPreferencesMessage("");

    try {
      const payload = await requestJson("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          alertPreferences: {
            ...settingsForm.alertPreferences
          }
        })
      });

      const nextForm = mapSettingsPayloadToForm(payload);
      setSettingsForm((previousState) => ({
        ...previousState,
        alertPreferences: nextForm.alertPreferences
      }));
      setAlertPreferencesMessage("Alert preferences saved.");
    } catch (requestError) {
      setAlertPreferencesError(requestError.message || "Failed to save alert preferences");
    } finally {
      setIsSavingAlertPreferences(false);
    }
  }

  async function handleSaveAnaccSettings(event) {
    event.preventDefault();
    setIsSavingAnaccSettings(true);
    setAnaccSettingsError("");
    setAnaccSettingsMessage("");

    try {
      const payload = await requestJson("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          anacc: {
            ratePerResidentPerDay: Number(settingsForm.anacc.ratePerResidentPerDay)
          }
        })
      });

      const nextForm = mapSettingsPayloadToForm(payload);
      setSettingsForm((previousState) => ({
        ...previousState,
        anacc: nextForm.anacc
      }));
      setAnaccSettingsMessage("AN-ACC settings saved.");
    } catch (requestError) {
      setAnaccSettingsError(requestError.message || "Failed to save AN-ACC settings");
    } finally {
      setIsSavingAnaccSettings(false);
    }
  }

  function handleAddEmailRecipient() {
    const email = newEmailRecipient.trim();
    if (!email) {
      return;
    }

    setRecipientsForm((previousState) => ({
      ...previousState,
      email: [
        ...previousState.email,
        {
          id: createTempRecipientId("email"),
          email,
          active: true
        }
      ]
    }));
    setNewEmailRecipient("");
  }

  function handleRemoveEmailRecipient(recipientId) {
    setRecipientsForm((previousState) => ({
      ...previousState,
      email: previousState.email.filter((recipient) => recipient.id !== recipientId)
    }));
  }

  function handleAddSmsRecipient() {
    const phone = newSmsRecipient.trim();
    if (!phone) {
      return;
    }

    setRecipientsForm((previousState) => ({
      ...previousState,
      sms: [
        ...previousState.sms,
        {
          id: createTempRecipientId("sms"),
          phone,
          active: false
        }
      ]
    }));
    setNewSmsRecipient("");
  }

  function handleRemoveSmsRecipient(recipientId) {
    setRecipientsForm((previousState) => ({
      ...previousState,
      sms: previousState.sms.filter((recipient) => recipient.id !== recipientId)
    }));
  }

  async function handleSaveRecipients(event) {
    event.preventDefault();
    setIsSavingRecipients(true);
    setRecipientSettingsError("");
    setRecipientSettingsMessage("");

    try {
      const payload = await requestJson("/api/settings/recipients", {
        method: "PUT",
        body: JSON.stringify({
          email: recipientsForm.email.map((recipient) => ({
            id: recipient.id,
            email: recipient.email.trim(),
            active: Boolean(recipient.active)
          })),
          sms: recipientsForm.sms.map((recipient) => ({
            id: recipient.id,
            phone: recipient.phone.trim(),
            active: Boolean(recipient.active)
          }))
        })
      });

      setRecipientsForm(mapRecipientsPayloadToForm(payload));
      setRecipientSettingsMessage("Recipients saved.");
    } catch (requestError) {
      setRecipientSettingsError(requestError.message || "Failed to save recipients");
    } finally {
      setIsSavingRecipients(false);
    }
  }

  async function handleRefreshAdminData() {
    setIsAdminRefreshing(true);
    setAdminActionError("");
    setAdminActionMessage("");

    try {
      await Promise.all([
        fetchDashboardData(),
        fetchDashboardTrendData(),
        fetchStaffData(),
        fetchShiftData(shiftDate, { mode: shiftFilterMode }),
        fetchAllShiftData(),
        fetchShiftRnCoverageData(shiftDate),
        fetchCurrentRnCoverageData(todayDate),
        fetchForecastData(todayDate),
        fetchAlertData(todayDate),
        fetchStaffExpiryData({ filter: staffExpiryFilter }),
        fetchSettingsData(),
        fetchRecipientsData(),
        fetchShiftTemplatesData()
      ]);

      setAdminActionMessage("Workspace data refreshed.");
    } catch (requestError) {
      setAdminActionError(requestError.message || "Failed to refresh data");
    } finally {
      setIsAdminRefreshing(false);
    }
  }

  async function refreshAdminDataAfterMutation() {
    await Promise.all([
      fetchDashboardData(),
      fetchDashboardTrendData(),
      fetchStaffData(),
      fetchShiftData(shiftDate, { mode: shiftFilterMode }),
      fetchAllShiftData(),
      fetchShiftRnCoverageData(shiftDate),
      fetchCurrentRnCoverageData(todayDate),
      fetchForecastData(todayDate),
      fetchAlertData(todayDate),
      fetchStaffExpiryData({ filter: staffExpiryFilter })
    ]);
  }

  function handleAdminSelectStaff(staffId) {
    const selectedStaff = staff.find((staffMember) => staffMember.id === staffId);
    if (!selectedStaff) {
      return;
    }

    setAdminStaffEditor(mapStaffPayloadToAdminEditor(selectedStaff));
  }

  async function handleAdminCreateStaff() {
    const name = String(adminStaffEditor.name || "").trim();
    if (!name) {
      setAdminCrudError("Staff name is required.");
      setAdminCrudMessage("");
      return;
    }

    setIsAdminCrudSubmitting(true);
    setAdminCrudError("");
    setAdminCrudMessage("");

    try {
      const payload = await requestJson("/api/staff", {
        method: "POST",
        body: JSON.stringify({
          name,
          role: adminStaffEditor.role,
          isAgency: Boolean(adminStaffEditor.isAgency),
          isActive: Boolean(adminStaffEditor.isActive),
          phone: String(adminStaffEditor.phone || "").trim(),
          policeCheckExpiry: adminStaffEditor.policeCheckExpiry || null,
          visaExpiry: adminStaffEditor.visaExpiry || null,
          ahpraExpiry: adminStaffEditor.ahpraExpiry || null,
          firstAidExpiry: adminStaffEditor.firstAidExpiry || null,
          manualHandlingExpiry: adminStaffEditor.manualHandlingExpiry || null,
          infectionControlExpiry: adminStaffEditor.infectionControlExpiry || null
        })
      });

      setAdminCrudMessage(`Added staff: ${payload.name}.`);
      await refreshAdminDataAfterMutation();
    } catch (requestError) {
      setAdminCrudError(requestError.message || "Failed to add staff");
    } finally {
      setIsAdminCrudSubmitting(false);
    }
  }

  async function handleAdminUpdateStaff() {
    if (!adminStaffEditor.id) {
      setAdminCrudError("Select a staff member to update.");
      setAdminCrudMessage("");
      return;
    }

    const name = String(adminStaffEditor.name || "").trim();
    if (!name) {
      setAdminCrudError("Staff name is required.");
      setAdminCrudMessage("");
      return;
    }

    setIsAdminCrudSubmitting(true);
    setAdminCrudError("");
    setAdminCrudMessage("");

    try {
      const payload = await requestJson(`/api/staff/${encodeURIComponent(adminStaffEditor.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          name,
          role: adminStaffEditor.role,
          isAgency: Boolean(adminStaffEditor.isAgency),
          isActive: Boolean(adminStaffEditor.isActive),
          phone: String(adminStaffEditor.phone || "").trim(),
          policeCheckExpiry: adminStaffEditor.policeCheckExpiry || null,
          visaExpiry: adminStaffEditor.visaExpiry || null,
          ahpraExpiry: adminStaffEditor.ahpraExpiry || null,
          firstAidExpiry: adminStaffEditor.firstAidExpiry || null,
          manualHandlingExpiry: adminStaffEditor.manualHandlingExpiry || null,
          infectionControlExpiry: adminStaffEditor.infectionControlExpiry || null
        })
      });

      setAdminCrudMessage(`Updated staff: ${payload.name}.`);
      await refreshAdminDataAfterMutation();
    } catch (requestError) {
      setAdminCrudError(requestError.message || "Failed to update staff");
    } finally {
      setIsAdminCrudSubmitting(false);
    }
  }

  async function handleAdminDeleteStaff() {
    if (!adminStaffEditor.id) {
      setAdminCrudError("Select a staff member to delete.");
      setAdminCrudMessage("");
      return;
    }

    const isConfirmed = window.confirm(
      `Delete ${adminStaffEditor.name || adminStaffEditor.id}? Linked shifts will also be removed.`
    );
    if (!isConfirmed) {
      return;
    }

    setIsAdminCrudSubmitting(true);
    setAdminCrudError("");
    setAdminCrudMessage("");

    try {
      const payload = await requestJson(`/api/staff/${encodeURIComponent(adminStaffEditor.id)}`, {
        method: "DELETE"
      });

      setAdminCrudMessage(
        `Deleted staff: ${payload?.staff?.name || adminStaffEditor.id}. Removed ${payload?.removedShiftCount || 0} linked shifts.`
      );
      await refreshAdminDataAfterMutation();
    } catch (requestError) {
      setAdminCrudError(requestError.message || "Failed to delete staff");
    } finally {
      setIsAdminCrudSubmitting(false);
    }
  }

  function handleAdminSelectShift(shiftId) {
    const selectedShift = allShiftsSorted.find((shift) => shift.id === shiftId);
    if (!selectedShift) {
      return;
    }

    setAdminShiftEditor(mapShiftPayloadToAdminEditor(selectedShift, selectedShift.staffId));
  }

  async function handleAdminCreateShift() {
    if (!adminShiftEditor.staffId) {
      setAdminCrudError("Select a staff member for the shift.");
      setAdminCrudMessage("");
      return;
    }

    if (!adminShiftEditor.date) {
      setAdminCrudError("Shift date is required.");
      setAdminCrudMessage("");
      return;
    }

    if (!adminShiftEditor.startTime || !adminShiftEditor.endTime) {
      setAdminCrudError("Shift start and end times are required.");
      setAdminCrudMessage("");
      return;
    }

    setIsAdminCrudSubmitting(true);
    setAdminCrudError("");
    setAdminCrudMessage("");

    try {
      const payload = await requestJson("/api/shifts", {
        method: "POST",
        body: JSON.stringify({
          staffId: adminShiftEditor.staffId,
          date: adminShiftEditor.date,
          startTime: adminShiftEditor.startTime,
          endTime: adminShiftEditor.endTime
        })
      });

      setAdminCrudMessage(`Added shift: ${payload.id}.`);
      await refreshAdminDataAfterMutation();
    } catch (requestError) {
      setAdminCrudError(requestError.message || "Failed to add shift");
    } finally {
      setIsAdminCrudSubmitting(false);
    }
  }

  async function handleAdminUpdateShift() {
    if (!adminShiftEditor.id) {
      setAdminCrudError("Select a shift to update.");
      setAdminCrudMessage("");
      return;
    }

    if (!adminShiftEditor.staffId) {
      setAdminCrudError("Select a staff member for the shift.");
      setAdminCrudMessage("");
      return;
    }

    if (!adminShiftEditor.date) {
      setAdminCrudError("Shift date is required.");
      setAdminCrudMessage("");
      return;
    }

    if (!adminShiftEditor.startTime || !adminShiftEditor.endTime) {
      setAdminCrudError("Shift start and end times are required.");
      setAdminCrudMessage("");
      return;
    }

    setIsAdminCrudSubmitting(true);
    setAdminCrudError("");
    setAdminCrudMessage("");

    try {
      const payload = await requestJson(`/api/shifts/${encodeURIComponent(adminShiftEditor.id)}`, {
        method: "PUT",
        body: JSON.stringify({
          staffId: adminShiftEditor.staffId,
          date: adminShiftEditor.date,
          startTime: adminShiftEditor.startTime,
          endTime: adminShiftEditor.endTime
        })
      });

      setAdminCrudMessage(`Updated shift: ${payload.id}.`);
      await refreshAdminDataAfterMutation();
    } catch (requestError) {
      setAdminCrudError(requestError.message || "Failed to update shift");
    } finally {
      setIsAdminCrudSubmitting(false);
    }
  }

  async function handleAdminDeleteShift() {
    if (!adminShiftEditor.id) {
      setAdminCrudError("Select a shift to delete.");
      setAdminCrudMessage("");
      return;
    }

    const isConfirmed = window.confirm(`Delete shift ${adminShiftEditor.id}?`);
    if (!isConfirmed) {
      return;
    }

    setIsAdminCrudSubmitting(true);
    setAdminCrudError("");
    setAdminCrudMessage("");

    try {
      const payload = await requestJson(`/api/shifts/${encodeURIComponent(adminShiftEditor.id)}`, {
        method: "DELETE"
      });

      setAdminCrudMessage(`Deleted shift: ${payload.id}.`);
      await refreshAdminDataAfterMutation();
    } catch (requestError) {
      setAdminCrudError(requestError.message || "Failed to delete shift");
    } finally {
      setIsAdminCrudSubmitting(false);
    }
  }

  async function handleSaveWeekAsTemplate() {
    const templateName = String(newTemplateName || "").trim();
    if (!templateName) {
      setShiftTemplateActionError("Template name is required.");
      setShiftTemplateActionMessage("");
      return;
    }

    setIsSavingShiftTemplate(true);
    setShiftTemplateActionError("");
    setShiftTemplateActionMessage("");

    try {
      const payload = await requestJson("/api/shift-templates", {
        method: "POST",
        body: JSON.stringify({
          templateName,
          weekStartDate: selectedWeekStartDate
        })
      });

      setNewTemplateName("");
      setSelectedTemplateId(payload.id);
      setShiftTemplateActionMessage(`Saved template: ${payload.templateName}.`);
      await fetchShiftTemplatesData();
    } catch (requestError) {
      setShiftTemplateActionError(requestError.message || "Failed to save shift template");
    } finally {
      setIsSavingShiftTemplate(false);
    }
  }

  function handleOpenTemplateModal() {
    if (shiftTemplates.length === 0) {
      setShiftTemplateActionError("Save a template before applying one.");
      setShiftTemplateActionMessage("");
      return;
    }

    setSelectedTemplateId((previousState) => previousState || shiftTemplates[0]?.id || "");
    setTemplateTargetMode(DEFAULT_TEMPLATE_TARGET_MODE);
    setTemplateCustomDate(nextWeekStartDate);
    setShiftTemplateActionError("");
    setShiftTemplatePreview(null);
    setShiftTemplatePreviewError("");
    setIsTemplateModalOpen(true);
  }

  async function handleApplyShiftTemplate() {
    if (!selectedTemplateId) {
      setShiftTemplateActionError("Select a template to apply.");
      setShiftTemplateActionMessage("");
      return;
    }

    if (!templateTargetDate) {
      setShiftTemplateActionError("Target date is required.");
      setShiftTemplateActionMessage("");
      return;
    }

    setIsApplyingShiftTemplate(true);
    setShiftTemplateActionError("");
    setShiftTemplateActionMessage("");

    try {
      const payload = await requestJson(
        `/api/shift-templates/${encodeURIComponent(selectedTemplateId)}/apply`,
        {
          method: "POST",
          body: JSON.stringify({
            targetDate: templateTargetDate
          })
        }
      );

      setShiftFilterMode("week");
      setShiftDate(templateTargetDate);
      setIsTemplateModalOpen(false);
      setShiftTemplateActionMessage(
        `${buildTemplateApplyMessage(payload)}${payload.warnings?.length ? ` ${payload.warnings.join(" ")}` : ""}`
      );
      await Promise.all([
        fetchAllShiftData(),
        fetchShiftTemplatesData(),
        fetchShiftData(templateTargetDate, { mode: "week" }),
        fetchShiftRnCoverageData(templateTargetDate),
        fetchDashboardData(),
        fetchDashboardTrendData(),
        fetchCurrentRnCoverageData(todayDate),
        fetchForecastData(todayDate),
        fetchAlertData(todayDate)
      ]);
    } catch (requestError) {
      setShiftTemplateActionError(requestError.message || "Failed to apply shift template");
    } finally {
      setIsApplyingShiftTemplate(false);
    }
  }

  async function handleOpenQualificationEditor(staffMember) {
    if (!staffMember?.id) {
      return;
    }

    setIsQualificationEditorOpen(true);
    setQualificationEditorStaffId(staffMember.id);
    setQualificationEditorStaffName(staffMember.name || staffMember.id);
    setQualificationEditorTypes([]);
    setQualificationEditorRows([]);
    setQualificationEditorError("");
    setQualificationEditorMessage("");
    setIsQualificationEditorLoading(true);

    try {
      const payload = await requestJson(
        `/api/staff/${encodeURIComponent(staffMember.id)}/qualifications?referenceDate=${encodeURIComponent(
          todayDate
        )}`
      );
      setQualificationEditorTypes(Array.isArray(payload.qualificationTypes) ? payload.qualificationTypes : []);
      setQualificationEditorRows(Array.isArray(payload.qualifications) ? payload.qualifications : []);
    } catch (requestError) {
      setQualificationEditorError(requestError.message || "Failed to load qualifications");
    } finally {
      setIsQualificationEditorLoading(false);
    }
  }

  async function handleSaveQualificationEditor() {
    if (!qualificationEditorStaffId) {
      setQualificationEditorError("Select a staff member.");
      return;
    }

    setIsQualificationEditorSaving(true);
    setQualificationEditorError("");
    setQualificationEditorMessage("");

    try {
      const payload = await requestJson(
        `/api/staff/${encodeURIComponent(qualificationEditorStaffId)}/qualifications`,
        {
          method: "PUT",
          body: JSON.stringify({
            referenceDate: todayDate,
            qualifications: qualificationEditorRows.map((qualification) => ({
              qualificationType: qualification.qualificationType,
              expiryDate: qualification.expiryDate || null,
              documentName: qualification.documentName || ""
            }))
          })
        }
      );

      setQualificationEditorRows(Array.isArray(payload.qualifications) ? payload.qualifications : []);
      setQualificationEditorTypes(Array.isArray(payload.qualificationTypes) ? payload.qualificationTypes : []);
      setQualificationEditorMessage("Qualification dates saved.");
      await fetchStaffExpiryData({
        filter: staffExpiryFilter
      });
    } catch (requestError) {
      setQualificationEditorError(requestError.message || "Failed to save qualifications");
    } finally {
      setIsQualificationEditorSaving(false);
    }
  }

  function renderDashboardView() {
    if (isLoading) {
      return (
        <section className="card state-card">
          <p>Loading dashboard data...</p>
        </section>
      );
    }

    if (!isLoading && error) {
      return (
        <section className="card state-card error-card">
          <h2>Unable to load dashboard</h2>
          <p>{error}</p>
        </section>
      );
    }

    if (!data) {
      return (
        <section className="card state-card">
          <p>No dashboard data available yet.</p>
        </section>
      );
    }

    const trendPoints = dashboardTrend?.points || [];

    return (
      <>
        <section className="dashboard-summary-grid">
          <article className="card summary-card">
            <span className="summary-label">Today Compliance</span>
            <strong className="summary-value">{formatPercentage(data?.compliancePercentage)}</strong>
            <p className="summary-meta">RAG: {ragStatus}</p>
          </article>

          <article className="card summary-card">
            <span className="summary-label">RN Compliance</span>
            <strong className="summary-value">{formatPercentage(data?.rnCompliancePercentage)}</strong>
            <p className="summary-meta">
              {formatMinutes(data?.rnMinutes)} / {formatMinutes(data?.rnMinimum)}
            </p>
          </article>

          <article className="card summary-card">
            <span className="summary-label">Total Minutes</span>
            <strong className="summary-value">{formatMinutes(data?.totalCareMinutes)}</strong>
            <p className="summary-meta">Target: {formatMinutes(data?.dailyTotalTarget)}</p>
          </article>

          <article className="card summary-card">
            <span className="summary-label">Agency Minutes</span>
            <strong className="summary-value">{formatMinutes(data?.agencyMinutes)}</strong>
            <p className="summary-meta">Included in total care minutes</p>
          </article>

          <article className="card summary-card">
            <span className="summary-label">Quarter Forecast</span>
            {isForecastLoading && <strong className="summary-value">Loading...</strong>}
            {!isForecastLoading && forecastError && <strong className="summary-value summary-error">Unavailable</strong>}
            {!isForecastLoading && !forecastError && forecastModel && (
              <>
                <strong className="summary-value">
                  {formatPercentage(forecastModel.projectedCompliancePercentage)}
                </strong>
                <div className="summary-meta-stack">
                  <ToneBadge tone={forecastModel.status} label={forecastModel.status} />
                  {forecastModel.lowDataMessage ? (
                    <p className="summary-meta warning-text">{forecastModel.lowDataMessage}</p>
                  ) : null}
                  <p className="summary-meta">
                    Penalty accrued: {formatCurrency(forecastModel.penaltyAccruedAmount, "AUD", 2)}
                  </p>
                  <p className="summary-meta">
                    Projected penalty: {formatCurrency(forecastModel.projectedPenaltyAmount, "AUD", 2)}
                  </p>
                  <p className="summary-meta">{forecastModel.recoveryStory}</p>
                </div>
              </>
            )}
            {!isForecastLoading && !forecastError && !forecastModel && (
              <>
                <strong className="summary-value">-</strong>
                <p className="summary-meta">Forecast data not available yet</p>
              </>
            )}
          </article>

          <article className="card summary-card">
            <span className="summary-label">Alert Status</span>
            {isAlertLoading && <strong className="summary-value">Loading...</strong>}
            {!isAlertLoading && alertError && <strong className="summary-value summary-error">Unavailable</strong>}
            {!isAlertLoading && !alertError && alert && (
              <>
                <strong
                  className={`summary-value ${
                    alert.status === "ON_TRACK" ? "summary-status-ok" : "summary-status-action"
                  }`}
                >
                  {alert.status}
                </strong>
                <p className="summary-meta">{alert.message}</p>
              </>
            )}
            {!isAlertLoading && !alertError && !alert && (
              <>
                <strong className="summary-value">-</strong>
                <p className="summary-meta">No alert data available for today</p>
              </>
            )}
          </article>

          <article className="card summary-card">
            <span className="summary-label">24/7 RN Coverage</span>
            {isCurrentRnCoverageLoading && <strong className="summary-value">Loading...</strong>}
            {!isCurrentRnCoverageLoading && currentRnCoverageError && (
              <strong className="summary-value summary-error">Unavailable</strong>
            )}
            {!isCurrentRnCoverageLoading && !currentRnCoverageError && currentRnCoverage?.today && (
              <>
                <strong
                  className={`summary-value ${
                    currentRnCoverage.today.hasFullCoverage
                      ? "summary-status-ok"
                      : "summary-status-action"
                  }`}
                >
                  {currentRnCoverage.today.hasFullCoverage ? "Covered" : "Gaps"}
                </strong>
                <div className="summary-meta-stack">
                  <p className="summary-meta">{currentRnCoverage.today.alertMessage}</p>
                  <p className="summary-meta">
                    First gap: {currentRnCoverage.today.firstGap?.rangeLabel || "None"}
                  </p>
                  <p className="summary-meta">
                    Full coverage days: {currentRnCoverageSummary.fullCoverageDays} • Days with gaps:{" "}
                    {currentRnCoverageSummary.daysWithGaps}
                  </p>
                </div>
              </>
            )}
          </article>

          <article className="card summary-card">
            <span className="summary-label">Qualification Expiry</span>
            {isStaffExpiryLoading && <strong className="summary-value">Loading...</strong>}
            {!isStaffExpiryLoading && staffExpiryError && (
              <strong className="summary-value summary-error">Unavailable</strong>
            )}
            {!isStaffExpiryLoading && !staffExpiryError && staffExpirySummary && (
              <>
                <strong
                  className={`summary-value ${
                    staffExpirySummary.expiredStaffCount > 0 ||
                    staffExpirySummary.expiringSoonStaffCount > 0
                      ? "summary-status-action"
                      : "summary-status-ok"
                  }`}
                >
                  {staffExpirySummary.expiredStaffCount + staffExpirySummary.expiringSoonStaffCount}
                </strong>
                <div className="summary-meta-stack">
                  <p className="summary-meta">{getExpiryHeadline(staffExpiryData)}</p>
                  <p className="summary-meta">
                    Expired: {staffExpirySummary.expiredStaffCount} • Soon:{" "}
                    {staffExpirySummary.expiringSoonStaffCount}
                  </p>
                </div>
              </>
            )}
          </article>
        </section>

        <section className="dashboard-analytics-grid">
          <article className="card chart-card chart-card-wide">
            <div className="chart-header">
              <h2>14-Day Compliance Trend</h2>
              <span className="chart-caption">
                {dashboardTrend?.startDate || "-"} to {dashboardTrend?.endDate || "-"}
              </span>
            </div>
            {isDashboardTrendLoading && <p>Loading trend data...</p>}
            {!isDashboardTrendLoading && dashboardTrendError && (
              <p className="error-text">{dashboardTrendError}</p>
            )}
            {!isDashboardTrendLoading && !dashboardTrendError && (
              <ComplianceTrendChart points={trendPoints} />
            )}
          </article>

          <article className="card chart-card">
            <div className="chart-header">
              <h2>Staff Type Minutes</h2>
              <span className="chart-caption">RN / EN / PCW split for today</span>
            </div>
            <StaffBreakdownDonutChart staffBreakdown={data?.staffBreakdown} />
          </article>

          <article className="card chart-card chart-card-wide">
            <div className="chart-header">
              <h2>Daily Total Minutes</h2>
              <span className="chart-caption">Last 14 days</span>
            </div>
            {isDashboardTrendLoading && <p>Loading daily totals...</p>}
            {!isDashboardTrendLoading && dashboardTrendError && (
              <p className="error-text">{dashboardTrendError}</p>
            )}
            {!isDashboardTrendLoading && !dashboardTrendError && (
              <DailyMinutesBarChart points={trendPoints} />
            )}
          </article>

          <article className="card chart-card chart-card-wide">
            <div className="chart-header">
              <h2>24/7 RN Coverage</h2>
              <span className="chart-caption">Snapshot date: {currentRnCoverage?.date || todayDate}</span>
            </div>
            {isCurrentRnCoverageLoading && <p>Loading RN coverage...</p>}
            {!isCurrentRnCoverageLoading && currentRnCoverageError && (
              <p className="error-text">{currentRnCoverageError}</p>
            )}
            {!isCurrentRnCoverageLoading && !currentRnCoverageError && currentRnCoverage?.today && (
              <div className="phase-panel-stack">
                <RnCoverageBar hourlyCoverage={currentRnCoverage.today.hourlyCoverage} />
                <p
                  className={`phase-note ${
                    currentRnCoverage.today.hasFullCoverage
                      ? "phase-note-success"
                      : "phase-note-warning"
                  }`}
                >
                  {currentRnCoverage.today.alertMessage}
                </p>
                <div className="alert-metrics">
                  <div className="metric-row">
                    <span>Full Coverage days</span>
                    <strong>{currentRnCoverageSummary.fullCoverageDays}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Days with gaps</span>
                    <strong>{currentRnCoverageSummary.daysWithGaps}</strong>
                  </div>
                  <div className="metric-row">
                    <span>First gap today</span>
                    <strong>{currentRnCoverage.today.firstGap?.rangeLabel || "None"}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Worst gap this week</span>
                    <strong>{currentRnCoverageSummary.worstGapLabel}</strong>
                  </div>
                </div>
                <div className="phase-summary-list">
                  <h3>7-Day Gap View</h3>
                  {currentRnCoverageDaysWithGaps.length === 0 && (
                    <p className="empty-state">No RN gaps recorded in the next 7 days.</p>
                  )}
                  {currentRnCoverageDaysWithGaps.length > 0 && (
                    <ul className="simple-list">
                      {currentRnCoverageDaysWithGaps.map((day) => (
                        <li key={day.date}>
                          <strong>{day.date}</strong>
                          <span>{day.alertMessage}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </article>
        </section>

        <section className="dashboard-grid">
          <article className="card management-card">
            <h2>Qualification Alert Summary</h2>
            {isStaffExpiryLoading && <p>Loading expiry summary...</p>}
            {!isStaffExpiryLoading && staffExpiryError && <p className="error-text">{staffExpiryError}</p>}
            {!isStaffExpiryLoading && !staffExpiryError && staffExpirySummary && (
              <div className="phase-panel-stack">
                <div className="phase-kpi-row">
                  <ToneBadge tone="GREEN" label={`${staffExpirySummary.greenCount} current`} />
                  <ToneBadge tone="AMBER" label={`${staffExpirySummary.amberCount} watch`} />
                  <ToneBadge tone="RED" label={`${staffExpirySummary.redCount} urgent`} />
                </div>
                <div className="phase-kpi-row">
                  <span className="settings-caption">
                    90d: {staffExpirySummary.thresholdBuckets.days90} • 60d:{" "}
                    {staffExpirySummary.thresholdBuckets.days60} • 30d:{" "}
                    {staffExpirySummary.thresholdBuckets.days30} • 7d:{" "}
                    {staffExpirySummary.thresholdBuckets.days7} • expired:{" "}
                    {staffExpirySummary.thresholdBuckets.expired}
                  </span>
                </div>
                {staffExpiryData?.topAlerts?.length > 0 ? (
                  <ul className="simple-list">
                    {staffExpiryData.topAlerts.map((staffMember) => (
                        <li key={staffMember.id}>
                          <strong>{staffMember.name}</strong>
                          <span>
                            {staffMember.nextAlertDocument
                              ? `${staffMember.nextAlertDocument.documentLabel}: ${staffMember.nextAlertDocument.statusLabel}`
                              : "Tracked qualifications current"}
                          </span>
                        </li>
                      ))}
                    </ul>
                ) : (
                  <p className="empty-state">No qualification alerts.</p>
                )}
              </div>
            )}
          </article>

          <article className="card collapsible-card">
            <h2 className="section-heading">
              <button
                type="button"
                className="section-toggle"
                onClick={() => toggleSection("today")}
                aria-expanded={expandedSections.today}
                aria-controls="today-status-content"
              >
                <span>Today&apos;s Status</span>
                <span className="section-arrow" aria-hidden="true">
                  {expandedSections.today ? "▲" : "▼"}
                </span>
              </button>
            </h2>
            <div
              id="today-status-content"
              className={`section-content ${expandedSections.today ? "is-open" : "is-collapsed"}`}
            >
              <div className="section-content-inner">
                <div className="metric-row">
                  <span>RAG Status</span>
                  <span className={ragClassName}>{ragStatus}</span>
                </div>
                <div className="metric-row">
                  <span>Compliance</span>
                  <strong>{formatPercentage(data?.compliancePercentage)}</strong>
                </div>
                <div className="metric-row">
                  <span>Today's Penalty Risk</span>
                  <strong>{formatCurrency(data?.dailyPenaltyAmount, "AUD", 2)}</strong>
                </div>
                <div className="metric-row">
                  <span>Updated</span>
                  <strong>{formatGeneratedAt(data?.generatedAt)}</strong>
                </div>
              </div>
            </div>
          </article>

          <article className="card collapsible-card">
            <h2 className="section-heading">
              <button
                type="button"
                className="section-toggle"
                onClick={() => toggleSection("care")}
                aria-expanded={expandedSections.care}
                aria-controls="care-minutes-content"
              >
                <span>Care Minutes</span>
                <span className="section-arrow" aria-hidden="true">
                  {expandedSections.care ? "▲" : "▼"}
                </span>
              </button>
            </h2>
            <div
              id="care-minutes-content"
              className={`section-content ${expandedSections.care ? "is-open" : "is-collapsed"}`}
            >
              <div className="section-content-inner">
                <div className="metric-row">
                  <span>Total vs Target</span>
                  <strong>
                    {formatMinutes(data?.totalCareMinutes)} / {formatMinutes(data?.dailyTotalTarget)}
                  </strong>
                </div>
                <div className="metric-row">
                  <span>Compliance %</span>
                  <strong>{formatPercentage(data?.compliancePercentage)}</strong>
                </div>
                <div className="metric-row">
                  <span>Total Pace %</span>
                  <strong>{formatPercentage(data?.totalCompliancePercentage)}</strong>
                </div>
                <div className="metric-row">
                  <span>Agency Minutes</span>
                  <strong>{formatMinutes(data?.agencyMinutes)}</strong>
                </div>
                <div className="metric-row">
                  <span>Shortfall Minutes</span>
                  <strong>{formatMinutes(data?.shortfallMinutes)}</strong>
                </div>
              </div>
            </div>
          </article>

          <article className="card collapsible-card">
            <h2 className="section-heading">
              <button
                type="button"
                className="section-toggle"
                onClick={() => toggleSection("rn")}
                aria-expanded={expandedSections.rn}
                aria-controls="rn-coverage-content"
              >
                <span>RN Coverage</span>
                <span className="section-arrow" aria-hidden="true">
                  {expandedSections.rn ? "▲" : "▼"}
                </span>
              </button>
            </h2>
            <div
              id="rn-coverage-content"
              className={`section-content ${expandedSections.rn ? "is-open" : "is-collapsed"}`}
            >
              <div className="section-content-inner">
                <div className="metric-row">
                  <span>RN vs Minimum</span>
                  <strong>
                    {formatMinutes(data?.rnMinutes)} / {formatMinutes(data?.rnMinimum)}
                  </strong>
                </div>
                <div className="metric-row">
                  <span>RN Compliance %</span>
                  <strong>{formatPercentage(data?.rnCompliancePercentage)}</strong>
                </div>
                <div className="metric-row">
                  <span>24/7 Coverage</span>
                  <strong>{currentRnCoverage?.today?.hasFullCoverage ? "Covered" : "Gap detected"}</strong>
                </div>
                <div className="metric-row">
                  <span>Coverage Alert</span>
                  <strong>{currentRnCoverage?.today?.alertMessage || "-"}</strong>
                </div>
              </div>
            </div>
          </article>

          <article className="card collapsible-card">
            <h2 className="section-heading">
              <button
                type="button"
                className="section-toggle"
                onClick={() => toggleSection("staff")}
                aria-expanded={expandedSections.staff}
                aria-controls="staff-breakdown-content"
              >
                <span>Staff Breakdown</span>
                <span className="section-arrow" aria-hidden="true">
                  {expandedSections.staff ? "▲" : "▼"}
                </span>
              </button>
            </h2>
            <div
              id="staff-breakdown-content"
              className={`section-content ${expandedSections.staff ? "is-open" : "is-collapsed"}`}
            >
              <div className="section-content-inner">
                <div className="metric-row">
                  <span>RN</span>
                  <strong>{formatMinutes(data?.staffBreakdown?.RN)}</strong>
                </div>
                <div className="metric-row">
                  <span>EN</span>
                  <strong>{formatMinutes(data?.staffBreakdown?.EN)}</strong>
                </div>
                <div className="metric-row">
                  <span>PCW</span>
                  <strong>{formatMinutes(data?.staffBreakdown?.PCW)}</strong>
                </div>
                <div className="metric-row">
                  <span>Agency</span>
                  <strong>{formatMinutes(data?.staffBreakdown?.Agency)}</strong>
                </div>
              </div>
            </div>
          </article>
        </section>
      </>
    );
  }

  function renderStaffView() {
    return (
      <section className="view-grid view-grid-stacked">
        <article className="card management-card">
          <div className="phase-header-row">
            <div>
              <h2>Qualification Expiry Tracker</h2>
              <p className="settings-caption">
                Screening and qualification records are assessed against today&apos;s thresholds:
                90, 60, 30, 7 days, and expired.
              </p>
            </div>
            <label className="field phase-inline-filter">
              <span>Filter</span>
              <select
                value={staffExpiryFilter}
                onChange={(event) => setStaffExpiryFilter(event.target.value)}
              >
                {EXPIRY_FILTER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!isStaffExpiryLoading && !staffExpiryError && staffExpirySummary && (
            <div className="phase-kpi-row">
              <ToneBadge tone="GREEN" label={`${staffExpirySummary.greenCount} current`} />
              <ToneBadge tone="AMBER" label={`${staffExpirySummary.amberCount} watch`} />
              <ToneBadge tone="RED" label={`${staffExpirySummary.redCount} urgent`} />
            </div>
          )}
        </article>

        <article className="card chart-card">
          <div className="chart-header">
            <h2>Staff Role Mix</h2>
            <span className="chart-caption">Distribution across current staff records</span>
          </div>
          {isStaffLoading && <p>Loading staff distribution...</p>}
          {!isStaffLoading && staffError && <p className="error-text">{staffError}</p>}
          {!isStaffLoading && !staffError && (
            <RoleDistributionDonutChart
              breakdown={staffRoleBreakdown}
              totalLabel="Total staff"
              valueFormatter={formatStaffCount}
              ariaLabel="Staff distribution by role"
              emptyStateLabel="No staff distribution data available."
            />
          )}
        </article>

        <article className="card management-card">
          <h2>Staff Detail</h2>
          {isStaffExpiryLoading && <p>Loading staff qualification status...</p>}
          {!isStaffExpiryLoading && staffExpiryError && <p className="error-text">{staffExpiryError}</p>}
          {!isStaffExpiryLoading && !staffExpiryError && staffExpiryRecords.length === 0 && (
            <p className="empty-state">No staff records match this filter.</p>
          )}
          {!isStaffExpiryLoading && !staffExpiryError && staffExpiryRecords.length > 0 && (
            <div className="phase-staff-grid">
              {staffExpiryRecords.map((staffMember) => (
                <article key={staffMember.id} className="phase-staff-card">
                  <div className="phase-staff-card-header">
                    <div>
                      <h3>{staffMember.name}</h3>
                      <p className="settings-caption">
                        {staffMember.role}
                        {staffMember.isAgency ? " • Agency" : ""}
                        {staffMember.isActive ? "" : " • Inactive"}
                        {staffMember.phone ? (
                          <>
                            {" • "}
                            <a className="inline-link" href={getTelephoneHref(staffMember.phone)}>
                              Call {staffMember.phone}
                            </a>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <ToneBadge
                      tone={staffMember.overallTone}
                      label={getExpiryToneLabel(staffMember.overallTone)}
                    />
                  </div>

                  <div className="phase-inline-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => handleOpenQualificationEditor(staffMember)}
                    >
                      Update qualifications
                    </button>
                  </div>

                  <div className="phase-document-list">
                    {staffMember.documents.map((document) => (
                      <div key={document.key} className="phase-document-row">
                        <div className="phase-document-copy">
                          <span>{document.documentLabel}</span>
                          {document.documentName ? (
                            <span className="settings-caption">{document.documentName}</span>
                          ) : null}
                        </div>
                        <div className="phase-document-meta">
                          {document.tone === "NONE" ? (
                            <span className="settings-caption">{document.statusLabel}</span>
                          ) : (
                            <ToneBadge tone={document.tone} label={document.statusLabel} />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </article>

        {isQualificationEditorOpen && (
          <div
            className="phase-modal-backdrop"
            role="presentation"
            onClick={() => setIsQualificationEditorOpen(false)}
          >
            <div
              className="phase-modal phase-modal-wide"
              role="dialog"
              aria-modal="true"
              aria-labelledby="qualification-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="chart-header">
                <div>
                  <h2 id="qualification-modal-title">Qualification Details</h2>
                  <span className="chart-caption">{qualificationEditorStaffName}</span>
                </div>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setIsQualificationEditorOpen(false)}
                >
                  Close
                </button>
              </div>

              {isQualificationEditorLoading && <p>Loading qualifications...</p>}
              {!isQualificationEditorLoading && qualificationEditorError && (
                <p className="form-message error-text">{qualificationEditorError}</p>
              )}
              {!isQualificationEditorLoading && qualificationEditorMessage && (
                <p className="form-message success-text">{qualificationEditorMessage}</p>
              )}
              {!isQualificationEditorLoading &&
                !qualificationEditorError &&
                qualificationEditorRows.length === 0 && (
                  <p className="empty-state">No tracked qualification types available.</p>
                )}
              {!isQualificationEditorLoading && qualificationEditorRows.length > 0 && (
                <div className="phase-panel-stack">
                  <p className="settings-caption">
                    Track expiry dates for the configured screening and qualification types. Leave a
                    date blank to remove a stored record.
                  </p>

                  <div className="qualification-editor-grid">
                    {qualificationEditorRows.map((qualification) => (
                      <article key={qualification.qualificationType} className="phase-staff-card">
                        <div className="phase-staff-card-header">
                          <div>
                            <h3>{qualification.qualificationLabel}</h3>
                            <p className="settings-caption">
                              Source: {qualification.source === "record" ? "Saved record" : "Legacy field"}
                            </p>
                          </div>
                          {qualification.tone === "NONE" ? (
                            <span className="settings-caption">{qualification.statusLabel}</span>
                          ) : (
                            <ToneBadge tone={qualification.tone} label={qualification.statusLabel} />
                          )}
                        </div>

                        <div className="entry-form">
                          <label className="field">
                            <span>Expiry Date</span>
                            <input
                              type="date"
                              value={qualification.expiryDate || ""}
                              onChange={(event) =>
                                setQualificationEditorRows((previousState) =>
                                  previousState.map((entry) =>
                                    entry.qualificationType === qualification.qualificationType
                                      ? {
                                          ...entry,
                                          expiryDate: event.target.value
                                        }
                                      : entry
                                  )
                                )
                              }
                              disabled={isQualificationEditorSaving}
                            />
                          </label>

                          <label className="field">
                            <span>Document Note</span>
                            <input
                              type="text"
                              value={qualification.documentName || ""}
                              onChange={(event) =>
                                setQualificationEditorRows((previousState) =>
                                  previousState.map((entry) =>
                                    entry.qualificationType === qualification.qualificationType
                                      ? {
                                          ...entry,
                                          documentName: event.target.value
                                        }
                                      : entry
                                  )
                                )
                              }
                              placeholder="Optional note or file name"
                              disabled={isQualificationEditorSaving}
                            />
                          </label>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="phase-modal-actions">
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => setIsQualificationEditorOpen(false)}
                      disabled={isQualificationEditorSaving}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="submit-button"
                      onClick={handleSaveQualificationEditor}
                      disabled={isQualificationEditorSaving}
                    >
                      {isQualificationEditorSaving ? "Saving..." : "Save qualifications"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  function renderShiftsView() {
    const weekRange = getWeekDateRange(shiftDate);

    return (
      <>
        <section className="view-grid view-grid-stacked">
          <article className="card management-card">
            <h2>Shift Filters</h2>
            <div className="entry-form">
              <label className="field">
                <span>Filter Mode</span>
                <select
                  value={shiftFilterMode}
                  onChange={(event) => setShiftFilterMode(event.target.value)}
                >
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                </select>
              </label>

              <label className="field">
                <span>Date Filter</span>
                <input
                  type="date"
                  value={shiftDate}
                  onChange={(event) => {
                    setShiftFilterMode("day");
                    setShiftDate(event.target.value);
                  }}
                  required
                />
              </label>

              <label className="field">
                <span>Week Filter</span>
                <input
                  type="date"
                  value={selectedWeekStartDate}
                  onChange={(event) => {
                    setShiftFilterMode("week");
                    setShiftDate(getWeekStartDateString(event.target.value));
                  }}
                  required
                />
              </label>
            </div>
            <p className="settings-caption">
              Active filter: {shiftFilterMode === "week" ? "Week" : "Date"}. Week mode rolls up the
              full Monday to Sunday block.
            </p>
            <p className="settings-caption">
              Shift templates use the selected week and can be applied to next week or any custom
              start date.
            </p>
          </article>

          <article className="card management-card">
            <h2>Add Shift</h2>
            <form className="entry-form" onSubmit={handleCreateShift}>
              <label className="field">
                <span>Staff</span>
                <select
                  value={shiftForm.staffId}
                  onChange={(event) =>
                    setShiftForm((previousState) => ({
                      ...previousState,
                      staffId: event.target.value
                    }))
                  }
                  disabled={isCreatingShift || staff.length === 0}
                >
                  {staff.length === 0 && <option value="">No staff available</option>}
                  {staff.map((staffMember) => (
                    <option key={staffMember.id} value={staffMember.id}>
                      {staffMember.name} ({staffMember.role})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Shift Date</span>
                <input
                  type="date"
                  value={shiftForm.date}
                  onChange={(event) =>
                    setShiftForm((previousState) => ({
                      ...previousState,
                      date: event.target.value
                    }))
                  }
                  disabled={isCreatingShift}
                  required
                />
              </label>

              <label className="field">
                <span>Start Time</span>
                <input
                  type="time"
                  value={shiftForm.startTime}
                  onChange={(event) =>
                    setShiftForm((previousState) => ({
                      ...previousState,
                      startTime: event.target.value
                    }))
                  }
                  disabled={isCreatingShift}
                  required
                />
              </label>

              <label className="field">
                <span>End Time</span>
                <input
                  type="time"
                  value={shiftForm.endTime}
                  onChange={(event) =>
                    setShiftForm((previousState) => ({
                      ...previousState,
                      endTime: event.target.value
                    }))
                  }
                  disabled={isCreatingShift}
                  required
                />
              </label>

              <button type="submit" className="submit-button" disabled={isCreatingShift || staff.length === 0}>
                {isCreatingShift ? "Saving..." : "Save shift"}
              </button>
            </form>
            <p className="settings-caption">
              RN coverage, daily alerts, and templates use these saved times directly, including
              overnight shifts.
            </p>
            {shiftActionError && <p className="form-message error-text">{shiftActionError}</p>}
            {shiftActionMessage && <p className="form-message success-text">{shiftActionMessage}</p>}
          </article>

          <article className="card chart-card">
            <div className="chart-header">
              <h2>Shift Minutes by Role</h2>
              <span className="chart-caption">
                {shiftFilterMode === "week"
                  ? `Week of ${weekRange.startDate} to ${weekRange.endDate}`
                  : `Selected date: ${shiftDate || "-"}`}
              </span>
            </div>
            {isShiftsLoading && <p>Loading shift distribution...</p>}
            {!isShiftsLoading && shiftsError && <p className="error-text">{shiftsError}</p>}
            {!isShiftsLoading && !shiftsError && (
              <RoleDistributionDonutChart
                breakdown={shiftRoleMinutes}
                totalLabel="Total minutes"
                valueFormatter={formatMinutes}
                ariaLabel="Shift minutes distribution by role"
                emptyStateLabel="No shift minutes data available."
              />
            )}
          </article>

          <article className="card chart-card">
            <div className="chart-header">
              <h2>24/7 RN Coverage</h2>
              <span className="chart-caption">Selected date: {shiftRnCoverage?.date || shiftDate}</span>
            </div>
            {isShiftRnCoverageLoading && <p>Loading RN coverage...</p>}
            {!isShiftRnCoverageLoading && shiftRnCoverageError && (
              <p className="error-text">{shiftRnCoverageError}</p>
            )}
            {!isShiftRnCoverageLoading && !shiftRnCoverageError && shiftRnCoverage?.today && (
              <div className="phase-panel-stack">
                <RnCoverageBar hourlyCoverage={shiftRnCoverage.today.hourlyCoverage} />
                <p
                  className={`phase-note ${
                    shiftRnCoverage.today.hasFullCoverage
                      ? "phase-note-success"
                      : "phase-note-warning"
                  }`}
                >
                  {shiftRnCoverage.today.alertMessage}
                </p>
                <div className="alert-metrics">
                  <div className="metric-row">
                    <span>Full Coverage days</span>
                    <strong>{shiftRnCoverageSummary.fullCoverageDays}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Days with gaps</span>
                    <strong>{shiftRnCoverageSummary.daysWithGaps}</strong>
                  </div>
                  <div className="metric-row">
                    <span>First gap on selected day</span>
                    <strong>{shiftRnCoverage.today.firstGap?.rangeLabel || "None"}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Worst gap this week</span>
                    <strong>{shiftRnCoverageSummary.worstGapLabel}</strong>
                  </div>
                </div>
                <div className="phase-summary-list">
                  <h3>7-Day Gap View</h3>
                  {shiftRnCoverageDaysWithGaps.length === 0 && (
                    <p className="empty-state">No RN gaps recorded in the next 7 days.</p>
                  )}
                  {shiftRnCoverageDaysWithGaps.length > 0 && (
                    <ul className="simple-list">
                      {shiftRnCoverageDaysWithGaps.map((day) => (
                        <li key={day.date}>
                          <strong>{day.date}</strong>
                          <span>{day.alertMessage}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </article>

          <article className="card management-card">
            <h2>Shift Templates</h2>
            <div className="entry-form">
              <label className="field">
                <span>Template Name</span>
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(event) => setNewTemplateName(event.target.value)}
                  placeholder="e.g. Standard RN Week"
                  disabled={isSavingShiftTemplate}
                />
              </label>

              <div className="phase-template-actions">
                <button
                  type="button"
                  className="submit-button"
                  onClick={handleSaveWeekAsTemplate}
                  disabled={isSavingShiftTemplate}
                >
                  {isSavingShiftTemplate ? "Saving..." : "Save week as template"}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handleOpenTemplateModal}
                  disabled={isShiftTemplatesLoading || shiftTemplates.length === 0}
                >
                  Apply template
                </button>
              </div>
            </div>
            <p className="settings-caption">Current week start: {selectedWeekStartDate}</p>
            {shiftTemplateActionError && <p className="form-message error-text">{shiftTemplateActionError}</p>}
            {shiftTemplateActionMessage && (
              <p className="form-message success-text">{shiftTemplateActionMessage}</p>
            )}
            {isShiftTemplatesLoading && <p>Loading templates...</p>}
            {!isShiftTemplatesLoading && shiftTemplatesError && (
              <p className="error-text">{shiftTemplatesError}</p>
            )}
            {!isShiftTemplatesLoading && !shiftTemplatesError && shiftTemplates.length === 0 && (
              <p className="empty-state">No saved templates yet.</p>
            )}
            {!isShiftTemplatesLoading && !shiftTemplatesError && shiftTemplates.length > 0 && (
              <ul className="simple-list">
                {shiftTemplates.map((template) => (
                  <li key={template.id}>
                    <strong>{template.templateName}</strong>
                    <span>
                      {template.shifts.length} shifts • source week {template.sourceStartDate}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className="card management-card">
            <h2>
              {shiftFilterMode === "week"
                ? `Shifts for Week ${weekRange.startDate} to ${weekRange.endDate}`
                : `Shifts for ${shiftDate || "-"}`}
            </h2>
            {isShiftsLoading && <p>Loading shifts...</p>}
            {!isShiftsLoading && shiftsError && <p className="error-text">{shiftsError}</p>}
            {!isShiftsLoading && !shiftsError && shifts.length === 0 && (
              <p>{shiftFilterMode === "week" ? "No shifts for this week." : "No shifts for this date."}</p>
            )}
            {!isShiftsLoading && !shiftsError && shifts.length > 0 && (
              <ul className="simple-list">
                {shifts.map((shift) => {
                  const staffMember = staffById.get(shift.staffId);
                  const secondaryText = `${shiftFilterMode === "week" ? `${shift.date} • ` : ""}${
                    shift.role || staffMember?.role || shift.staffId
                  }${shift.isAgency ? " (Agency)" : ""} • ${formatShiftWindow(shift)}`;

                  return (
                    <li key={shift.id}>
                      <strong>{staffMember?.name || shift.staffId}</strong>
                      <span>{secondaryText}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        </section>

        {isTemplateModalOpen && (
          <div className="phase-modal-backdrop" role="presentation" onClick={() => setIsTemplateModalOpen(false)}>
            <div
              className="phase-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="template-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="chart-header">
                <h2 id="template-modal-title">Apply Template</h2>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setIsTemplateModalOpen(false)}
                >
                  Close
                </button>
              </div>

              <div className="entry-form">
                <label className="field">
                  <span>Template</span>
                  <select
                    value={selectedTemplateId}
                    onChange={(event) => setSelectedTemplateId(event.target.value)}
                  >
                    {shiftTemplates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.templateName}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="phase-segmented-control">
                  <button
                    type="button"
                    className={`ghost-button ${
                      templateTargetMode === "nextWeek" ? "is-segment-active" : ""
                    }`}
                    onClick={() => setTemplateTargetMode("nextWeek")}
                  >
                    Next week
                  </button>
                  <button
                    type="button"
                    className={`ghost-button ${
                      templateTargetMode === "custom" ? "is-segment-active" : ""
                    }`}
                    onClick={() => setTemplateTargetMode("custom")}
                  >
                    Custom date
                  </button>
                </div>

                {templateTargetMode === "custom" && (
                  <label className="field">
                    <span>Custom Start Date</span>
                    <input
                      type="date"
                      value={templateCustomDate}
                      onChange={(event) => setTemplateCustomDate(event.target.value)}
                    />
                  </label>
                )}

                <p className="settings-caption">Template will start on {templateTargetDate}.</p>
                {isShiftTemplatePreviewLoading && <p>Loading template preview...</p>}
                {!isShiftTemplatePreviewLoading && shiftTemplatePreviewError && (
                  <p className="form-message error-text">{shiftTemplatePreviewError}</p>
                )}
                {!isShiftTemplatePreviewLoading && !shiftTemplatePreviewError && shiftTemplatePreview && (
                  <div className="phase-panel-stack">
                    <div className="alert-metrics">
                      <div className="metric-row">
                        <span>Preview</span>
                        <strong>{shiftTemplatePreviewSummary}</strong>
                      </div>
                      <div className="metric-row">
                        <span>Warnings</span>
                        <strong>{shiftTemplatePreview.warnings?.length || 0}</strong>
                      </div>
                    </div>

                    {shiftTemplatePreview.warnings?.length > 0 && (
                      <ul className="simple-list">
                        {shiftTemplatePreview.warnings.map((warning) => (
                          <li key={warning}>
                            <span>{warning}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {shiftTemplatePreview.previewItems?.length > 0 && (
                      <div className="template-preview-list">
                        {shiftTemplatePreview.previewItems.slice(0, 8).map((item, index) => (
                          <div key={`${item.staffId}-${item.shiftDate}-${index}`} className="template-preview-item">
                            <strong>
                              {item.staffName || item.staffId} • {item.shiftDate}
                            </strong>
                            <span>
                              {item.startTime}-{item.endTime} • {item.role}
                              {item.isAgency ? " • Agency" : ""} • {item.status.replace(/_/g, " ")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="submit-button"
                  onClick={handleApplyShiftTemplate}
                  disabled={isApplyingShiftTemplate || isShiftTemplatePreviewLoading}
                >
                  {isApplyingShiftTemplate ? "Applying..." : "Apply template"}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  function renderForecastView() {
    return (
      <section className="view-grid single-view">
        <article className="card management-card">
          <h2>Quarter Forecast</h2>
          <p className="forecast-caption">
            {forecastModel ? forecastModel.quarterCaption : "Quarter"} • Reference date: {todayDate}
          </p>
          {isForecastLoading && <p>Loading forecast...</p>}
          {!isForecastLoading && forecastError && <p className="error-text">{forecastError}</p>}
          {!isForecastLoading && !forecastError && !forecastModel && (
            <p className="empty-state">Forecast data is not available yet.</p>
          )}
          {!isForecastLoading && !forecastError && forecastModel && (
            <div className="forecast-stack">
              <section className="forecast-section">
                <div className="forecast-section-header">
                  <h3>Actuals to Date</h3>
                  <ToneBadge tone={forecastModel.currentStatus} label={forecastModel.currentStatus} />
                </div>
                <div className="forecast-metrics">
                  <div className="metric-row">
                    <span>Total Minutes So Far</span>
                    <strong>{formatMinutes(forecastModel.totalMinutesSoFar)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Daily Avg Actual</span>
                    <strong>{formatMinutes(forecastModel.dailyAverageActualMinutes)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Current Quarter Compliance</span>
                    <strong>{formatPercentage(forecastModel.currentCompliancePercentage)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Non-compliant Days So Far</span>
                    <strong>{forecastModel.nonCompliantDaysSoFar}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Days Elapsed / Remaining</span>
                    <strong>
                      {forecastModel.daysElapsed} / {forecastModel.daysRemaining}
                    </strong>
                  </div>
                  <div className="metric-row">
                    <span>Penalty Accrued · {forecastModel.actualRangeLabel}</span>
                    <strong>{formatCurrency(forecastModel.penaltyAccruedAmount, "AUD", 2)}</strong>
                  </div>
                </div>
              </section>

              <section className="forecast-section">
                <div className="forecast-section-header">
                  <h3>Recovery Plan</h3>
                  <ToneBadge tone={forecastModel.status} label={forecastModel.status} />
                </div>
                {forecastModel.lowDataMessage ? (
                  <p className="forecast-note forecast-note-warning">{forecastModel.lowDataMessage}</p>
                ) : null}
                <div className="forecast-metrics">
                  <div className="metric-row">
                    <span>Projected Quarter-End Pace</span>
                    <strong>{formatPercentage(forecastModel.projectedCompliancePercentage)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Projected Total Minutes</span>
                    <strong>{formatMinutes(forecastModel.projectedTotalMinutes)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Projected Target Minutes</span>
                    <strong>{formatMinutes(forecastModel.projectedTargetMinutes)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Shortfall Minutes</span>
                    <strong>{formatMinutes(forecastModel.projectedShortfallMinutes)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Projected Penalty · {forecastModel.projectedRangeLabel}</span>
                    <strong>{formatCurrency(forecastModel.projectedPenaltyAmount, "AUD", 2)}</strong>
                  </div>
                  <div className="metric-row">
                    <span>Extra Minutes / Day Needed</span>
                    <strong>{formatMinutes(forecastModel.extraMinutesPerDayNeeded)}</strong>
                  </div>
                </div>
                <p
                  className={`settings-caption ${
                    forecastModel.isOnTrack
                      ? "success-text"
                      : forecastModel.status === "RED"
                        ? "warning-text"
                        : ""
                  }`}
                >
                  {forecastModel.isOnTrack
                    ? forecastModel.statusMessage
                    : forecastModel.recoveryStory}
                </p>
              </section>

              <section className="forecast-section">
                <div className="forecast-section-header">
                  <h3>What If Scenario</h3>
                  {forecastWhatIfScenario ? (
                    <ToneBadge tone={forecastWhatIfScenario.status} label={forecastWhatIfScenario.status} />
                  ) : null}
                </div>
                {forecastModel.lowDataMessage ? (
                  <p className="forecast-note forecast-note-warning">{forecastModel.lowDataMessage}</p>
                ) : null}
                <div className="entry-form forecast-entry-form">
                  <label className="field">
                    <span>Extra RN Shifts / Week</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={forecastExtraRnShiftsPerWeek}
                      onChange={(event) => setForecastExtraRnShiftsPerWeek(event.target.value)}
                      disabled={!forecastModel}
                    />
                  </label>
                </div>
                {forecastWhatIfScenario && (
                  <div className="forecast-metrics">
                    <div className="metric-row">
                      <span>Extra Minutes / Week</span>
                      <strong>{formatMinutes(forecastWhatIfScenario.extraMinutesPerWeek)}</strong>
                    </div>
                    <div className="metric-row">
                      <span>Days Remaining</span>
                      <strong>{forecastWhatIfScenario.daysRemaining}</strong>
                    </div>
                    <div className="metric-row">
                      <span>Extra Minutes Remaining</span>
                      <strong>{formatMinutes(forecastWhatIfScenario.extraMinutesRemaining)}</strong>
                    </div>
                    <div className="metric-row">
                      <span>New Projected Total</span>
                      <strong>{formatMinutes(forecastWhatIfScenario.projectedTotalMinutes)}</strong>
                    </div>
                    <div className="metric-row">
                      <span>New Projected Compliance</span>
                      <strong>
                        {formatPercentage(forecastWhatIfScenario.projectedCompliancePercentage)}
                      </strong>
                    </div>
                    <div className="metric-row">
                      <span>New Shortfall Minutes</span>
                      <strong>{formatMinutes(forecastWhatIfScenario.projectedShortfallMinutes)}</strong>
                    </div>
                    <div className="metric-row">
                      <span>New Projected Penalty · {forecastModel.projectedRangeLabel}</span>
                      <strong>
                        {formatCurrency(forecastWhatIfScenario.projectedPenaltyAmount, "AUD", 2)}
                      </strong>
                    </div>
                    <div className="metric-row">
                      <span>Penalty Saved</span>
                      <strong className="forecast-status forecast-status-ok">
                        {formatCurrency(forecastWhatIfScenario.penaltySaved, "AUD", 2)}
                      </strong>
                    </div>
                  </div>
                )}
                {forecastWhatIfScenario ? (
                  <p
                    className={`settings-caption ${
                      forecastWhatIfScenario.isOnTrack
                        ? "success-text"
                        : forecastWhatIfScenario.status === "RED"
                          ? "warning-text"
                          : ""
                    }`}
                  >
                    {forecastWhatIfScenario.isOnTrack
                      ? forecastWhatIfScenario.statusMessage
                      : forecastWhatIfScenario.recoveryStory}
                  </p>
                ) : null}
              </section>
            </div>
          )}
        </article>

        <article className="card chart-card">
          <div className="chart-header">
            <h2>Forecast Composition</h2>
            <span className="chart-caption">Projected compliance vs remaining gap</span>
          </div>
          {isForecastLoading && <p>Loading forecast chart...</p>}
          {!isForecastLoading && forecastError && <p className="error-text">{forecastError}</p>}
          {!isForecastLoading && !forecastError && !forecastModel && (
            <p className="empty-state">Forecast data is not available yet.</p>
          )}
          {!isForecastLoading && !forecastError && forecastModel?.lowDataMessage && (
            <p className="settings-caption warning-text">{forecastModel.lowDataMessage}</p>
          )}
          {!isForecastLoading && !forecastError && forecastModel && (
            <ForecastProgressDonutChart
              projectedCompliancePercentage={forecastModel.projectedCompliancePercentage}
            />
          )}
        </article>
      </section>
    );
  }

  function renderAlertsView() {
    return (
      <section className="view-grid single-view">
        <article className="card management-card">
          <h2>Daily Alert Delivery</h2>
          <p className="settings-caption">Reference date: {todayDate}</p>
          <div className="alert-metrics">
            <div className="metric-row">
              <span>Automated Daily Alert</span>
              <strong>
                {settingsForm.alertPreferences.automatedDailyAlertEnabled ? "Enabled" : "Disabled"}
              </strong>
            </div>
            <div className="metric-row">
              <span>Email Alerts</span>
              <strong>{settingsForm.alertPreferences.emailAlertsEnabled ? "Enabled" : "Disabled"}</strong>
            </div>
            <div className="metric-row">
              <span>Schedule</span>
              <strong className="alert-message">{scheduleSummary}</strong>
            </div>
            <div className="metric-row">
              <span>Active Email Recipients</span>
              <strong>{activeEmailRecipientCount}</strong>
            </div>
          </div>
          <p className="settings-caption">
            Manage facility, alert preferences, AN-ACC values, and recipients in the Settings page.
          </p>
          <button type="button" className="secondary-button" onClick={() => handleNavigate("settings")}>
            Open Settings
          </button>
        </article>

        <article className="card management-card">
          <h2>AI Shift Gap Alert</h2>
          <p className="settings-caption">Reference date: {todayDate}</p>
          <div className="alert-actions">
            <button
              type="button"
              className="submit-button"
              onClick={handleSendAlertEmail}
              disabled={isSendingAlertEmail}
            >
              {isSendingAlertEmail ? "Sending..." : "Send Alert Email"}
            </button>
          </div>
          {alertEmailError && <p className="form-message error-text">{alertEmailError}</p>}
          {alertEmailMessage && <p className="form-message success-text">{alertEmailMessage}</p>}
          {isAlertLoading && <p>Loading alert...</p>}
          {!isAlertLoading && alertError && <p className="error-text">{alertError}</p>}
          {!isAlertLoading && !alertError && !alert && (
            <p className="empty-state">No alert data available for today.</p>
          )}
          {!isAlertLoading && !alertError && alert && (
            <div className="alert-metrics">
              <div className="metric-row">
                <span>Status</span>
                <strong className={alert.status === "ON_TRACK" ? "alert-status-ok" : "alert-status-action"}>
                  {alert.status}
                </strong>
              </div>
              <div className="metric-row">
                <span>Message</span>
                <strong className="alert-message">{alert.message}</strong>
              </div>
              <div className="metric-row">
                <span>24/7 RN Coverage</span>
                <strong>{alert.hasRnCoverageGap ? alert.rnCoverageMessage : "Covered"}</strong>
              </div>
              <div className="metric-row">
                <span>Recommended Role</span>
                <strong>{alert.recommendedRole || "-"}</strong>
              </div>
              <div className="metric-row">
                <span>Extra Minutes Needed</span>
                <strong>{formatMinutes(alert.recommendedExtraMinutes)}</strong>
              </div>
            </div>
          )}
        </article>

        <article className="card management-card">
          <h2>Quarter Recovery Plan</h2>
          <p className="settings-caption">Reference date: {todayDate}</p>
          {isForecastLoading && <p>Loading recovery plan...</p>}
          {!isForecastLoading && forecastError && <p className="error-text">{forecastError}</p>}
          {!isForecastLoading && !forecastError && !forecastModel && (
            <p className="empty-state">Forecast data is not available yet.</p>
          )}
          {!isForecastLoading && !forecastError && forecastModel && (
            <>
              {forecastModel.lowDataMessage ? (
                <p className="forecast-note forecast-note-warning">{forecastModel.lowDataMessage}</p>
              ) : null}
              <div className="alert-metrics">
                <div className="metric-row">
                  <span>Status</span>
                  <ToneBadge tone={forecastModel.status} label={forecastModel.status} />
                </div>
                <div className="metric-row">
                  <span>Projected Pace</span>
                  <strong>{formatPercentage(forecastModel.projectedCompliancePercentage)}</strong>
                </div>
                <div className="metric-row">
                  <span>Penalty Accrued · {forecastModel.actualRangeLabel}</span>
                  <strong>{formatCurrency(forecastModel.penaltyAccruedAmount, "AUD", 2)}</strong>
                </div>
                <div className="metric-row">
                  <span>Projected Penalty · {forecastModel.projectedRangeLabel}</span>
                  <strong>{formatCurrency(forecastModel.projectedPenaltyAmount, "AUD", 2)}</strong>
                </div>
                <div className="metric-row">
                  <span>Extra Minutes / Day Needed</span>
                  <strong>{formatMinutes(forecastModel.extraMinutesPerDayNeeded)}</strong>
                </div>
                <div className="metric-row">
                  <span>Recovery Story</span>
                  <strong className="alert-message">
                    {forecastModel.isOnTrack
                      ? forecastModel.statusMessage
                      : forecastModel.recoveryStory}
                  </strong>
                </div>
              </div>
            </>
          )}
        </article>
      </section>
    );
  }

  function renderSettingsView() {
    if (isSettingsLoading) {
      return (
        <section className="view-grid single-view">
          <article className="card state-card">
            <p>Loading settings...</p>
          </article>
        </section>
      );
    }

    if (!isSettingsLoading && settingsLoadError) {
      return (
        <section className="view-grid single-view">
          <article className="card state-card error-card">
            <h2>Unable to load settings</h2>
            <p>{settingsLoadError}</p>
          </article>
        </section>
      );
    }

    return (
      <section className="view-grid settings-layout">
        <article className="card management-card settings-card">
          <h2>Facility Details</h2>
          <form className="entry-form" onSubmit={handleSaveFacilitySettings}>
            <label className="field">
              <span>Facility Name</span>
              <input
                type="text"
                value={settingsForm.facility.name}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    facility: {
                      ...previousState.facility,
                      name: value
                    }
                  }));
                }}
                required
                disabled={isSavingFacilitySettings}
              />
            </label>

            <label className="field">
              <span>ABN</span>
              <input
                type="text"
                value={settingsForm.facility.abn}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    facility: {
                      ...previousState.facility,
                      abn: value
                    }
                  }));
                }}
                disabled={isSavingFacilitySettings}
              />
            </label>

            <label className="field">
              <span>State</span>
              <input
                type="text"
                value={settingsForm.facility.state}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    facility: {
                      ...previousState.facility,
                      state: value
                    }
                  }));
                }}
                required
                disabled={isSavingFacilitySettings}
              />
            </label>

            <label className="field">
              <span>Street Address</span>
              <input
                type="text"
                value={settingsForm.facility.streetAddress}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    facility: {
                      ...previousState.facility,
                      streetAddress: value
                    }
                  }));
                }}
                required
                disabled={isSavingFacilitySettings}
              />
            </label>

            <label className="field">
              <span>Postcode</span>
              <input
                type="text"
                value={settingsForm.facility.postcode}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    facility: {
                      ...previousState.facility,
                      postcode: value
                    }
                  }));
                }}
                required
                disabled={isSavingFacilitySettings}
              />
            </label>

            <label className="field">
              <span>Number of Residents</span>
              <input
                type="number"
                min="1"
                step="1"
                value={settingsForm.facility.residentCount}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    facility: {
                      ...previousState.facility,
                      residentCount: value
                    }
                  }));
                }}
                required
                disabled={isSavingFacilitySettings}
              />
            </label>

            <button type="submit" className="submit-button" disabled={isSavingFacilitySettings}>
              {isSavingFacilitySettings ? "Saving..." : "Save Facility"}
            </button>
          </form>

          {facilitySettingsError && <p className="form-message error-text">{facilitySettingsError}</p>}
          {facilitySettingsMessage && (
            <p className="form-message success-text">{facilitySettingsMessage}</p>
          )}
        </article>

        <article className="card management-card settings-card">
          <h2>Manager Details</h2>
          <form className="entry-form" onSubmit={handleSaveManagerSettings}>
            <label className="field">
              <span>Manager Name</span>
              <input
                type="text"
                value={settingsForm.manager.name}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    manager: {
                      ...previousState.manager,
                      name: value
                    }
                  }));
                }}
                required
                disabled={isSavingManagerSettings}
              />
            </label>

            <label className="field">
              <span>Email Address</span>
              <input
                type="email"
                value={settingsForm.manager.email}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    manager: {
                      ...previousState.manager,
                      email: value
                    }
                  }));
                }}
                required
                disabled={isSavingManagerSettings}
              />
            </label>

            <label className="field">
              <span>Phone Number</span>
              <input
                type="tel"
                value={settingsForm.manager.phone}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    manager: {
                      ...previousState.manager,
                      phone: value
                    }
                  }));
                }}
                required
                disabled={isSavingManagerSettings}
              />
            </label>

            <button type="submit" className="submit-button" disabled={isSavingManagerSettings}>
              {isSavingManagerSettings ? "Saving..." : "Save Manager"}
            </button>
          </form>

          {managerSettingsError && <p className="form-message error-text">{managerSettingsError}</p>}
          {managerSettingsMessage && <p className="form-message success-text">{managerSettingsMessage}</p>}
        </article>

        <article className="card management-card settings-card">
          <h2>Alert Preferences</h2>
          <form className="entry-form" onSubmit={handleSaveAlertPreferences}>
            <label className="field">
              <span>Daily Alert Time</span>
              <input
                type="time"
                value={settingsForm.alertPreferences.dailyAlertTime}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    alertPreferences: {
                      ...previousState.alertPreferences,
                      dailyAlertTime: value
                    }
                  }));
                }}
                required
                disabled={isSavingAlertPreferences}
              />
            </label>

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={settingsForm.alertPreferences.emailAlertsEnabled}
                onChange={(event) => {
                  const { checked } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    alertPreferences: {
                      ...previousState.alertPreferences,
                      emailAlertsEnabled: checked
                    }
                  }));
                }}
                disabled={isSavingAlertPreferences}
              />
              <span>Email alerts enabled</span>
            </label>

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={settingsForm.alertPreferences.smsAlertsEnabled}
                onChange={(event) => {
                  const { checked } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    alertPreferences: {
                      ...previousState.alertPreferences,
                      smsAlertsEnabled: checked
                    }
                  }));
                }}
                disabled
              />
              <span>SMS alerts enabled (Growth plan only)</span>
            </label>

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={settingsForm.alertPreferences.automatedDailyAlertEnabled}
                onChange={(event) => {
                  const { checked } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    alertPreferences: {
                      ...previousState.alertPreferences,
                      automatedDailyAlertEnabled: checked
                    }
                  }));
                }}
                disabled={isSavingAlertPreferences}
              />
              <span>Automated Daily Alert enabled</span>
            </label>

            <div className="settings-summary">
              <div className="metric-row">
                <span>Current schedule</span>
                <strong className="alert-message">{scheduleSummary}</strong>
              </div>
              <div className="metric-row">
                <span>Active email recipients</span>
                <strong>{activeEmailRecipientCount}</strong>
              </div>
            </div>

            <button type="submit" className="submit-button" disabled={isSavingAlertPreferences}>
              {isSavingAlertPreferences ? "Saving..." : "Save Alert Preferences"}
            </button>
          </form>

          {alertPreferencesError && <p className="form-message error-text">{alertPreferencesError}</p>}
          {alertPreferencesMessage && (
            <p className="form-message success-text">{alertPreferencesMessage}</p>
          )}
        </article>

        <article className="card management-card settings-card">
          <h2>AN-ACC Settings</h2>
          <form className="entry-form" onSubmit={handleSaveAnaccSettings}>
            <label className="field">
              <span>AN-ACC Rate per Resident (AUD/day)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={settingsForm.anacc.ratePerResidentPerDay}
                onChange={(event) => {
                  const { value } = event.target;
                  setSettingsForm((previousState) => ({
                    ...previousState,
                    anacc: {
                      ...previousState.anacc,
                      ratePerResidentPerDay: value
                    }
                  }));
                }}
                required
                disabled={isSavingAnaccSettings}
              />
            </label>

            <div className="settings-summary">
              <div className="metric-row">
                <span>Daily subsidy preview</span>
                <strong>{formatCurrency(dailySubsidyPreview, "AUD", 2)}</strong>
              </div>
              <p className="settings-caption">
                {settingsForm.facility.residentCount || "0"} residents x{" "}
                {formatCurrency(settingsForm.anacc.ratePerResidentPerDay, "AUD", 2)} rate
              </p>
            </div>

            <button type="submit" className="submit-button" disabled={isSavingAnaccSettings}>
              {isSavingAnaccSettings ? "Saving..." : "Save AN-ACC"}
            </button>
          </form>

          {anaccSettingsError && <p className="form-message error-text">{anaccSettingsError}</p>}
          {anaccSettingsMessage && <p className="form-message success-text">{anaccSettingsMessage}</p>}
        </article>

        <article className="card management-card settings-card settings-card-wide">
          <h2>Alert Recipients</h2>
          {isRecipientsLoading && <p>Loading recipients...</p>}
          {!isRecipientsLoading && recipientsLoadError && <p className="error-text">{recipientsLoadError}</p>}
          {!isRecipientsLoading && !recipientsLoadError && (
            <form className="entry-form" onSubmit={handleSaveRecipients}>
              <section className="recipient-section">
                <h3>Email Recipients</h3>
                {recipientsForm.email.length === 0 && (
                  <p className="empty-state">No email recipients configured yet.</p>
                )}
                <div className="recipient-list">
                  {recipientsForm.email.map((recipient) => (
                    <div className="recipient-row" key={recipient.id}>
                      <input
                        type="email"
                        value={recipient.email}
                        onChange={(event) => {
                          const { value } = event.target;
                          setRecipientsForm((previousState) => ({
                            ...previousState,
                            email: previousState.email.map((entry) =>
                              entry.id === recipient.id
                                ? {
                                    ...entry,
                                    email: value
                                  }
                                : entry
                            )
                          }));
                        }}
                        required
                        disabled={isSavingRecipients}
                      />
                      <label className="checkbox-field">
                        <input
                          type="checkbox"
                          checked={recipient.active}
                          onChange={(event) => {
                            const { checked } = event.target;
                            setRecipientsForm((previousState) => ({
                              ...previousState,
                              email: previousState.email.map((entry) =>
                                entry.id === recipient.id
                                  ? {
                                      ...entry,
                                      active: checked
                                    }
                                  : entry
                              )
                            }));
                          }}
                          disabled={isSavingRecipients}
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => handleRemoveEmailRecipient(recipient.id)}
                        disabled={isSavingRecipients}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <div className="recipient-add-row">
                  <input
                    type="email"
                    value={newEmailRecipient}
                    onChange={(event) => setNewEmailRecipient(event.target.value)}
                    placeholder="new-recipient@example.com"
                    disabled={isSavingRecipients}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleAddEmailRecipient}
                    disabled={isSavingRecipients}
                  >
                    Add Email
                  </button>
                </div>
              </section>

              <section className="recipient-section">
                <h3>SMS Recipients</h3>
                <p className="settings-caption">
                  Growth plan placeholder: SMS sending is not active in this MVP.
                </p>
                {recipientsForm.sms.length === 0 && (
                  <p className="empty-state">No SMS recipients configured yet.</p>
                )}
                <div className="recipient-list">
                  {recipientsForm.sms.map((recipient) => (
                    <div className="recipient-row" key={recipient.id}>
                      <input
                        type="tel"
                        value={recipient.phone}
                        onChange={(event) => {
                          const { value } = event.target;
                          setRecipientsForm((previousState) => ({
                            ...previousState,
                            sms: previousState.sms.map((entry) =>
                              entry.id === recipient.id
                                ? {
                                    ...entry,
                                    phone: value
                                  }
                                : entry
                            )
                          }));
                        }}
                        required
                        disabled={isSavingRecipients}
                      />
                      <label className="checkbox-field">
                        <input
                          type="checkbox"
                          checked={recipient.active}
                          onChange={(event) => {
                            const { checked } = event.target;
                            setRecipientsForm((previousState) => ({
                              ...previousState,
                              sms: previousState.sms.map((entry) =>
                                entry.id === recipient.id
                                  ? {
                                      ...entry,
                                      active: checked
                                    }
                                  : entry
                              )
                            }));
                          }}
                          disabled={isSavingRecipients}
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => handleRemoveSmsRecipient(recipient.id)}
                        disabled={isSavingRecipients}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <div className="recipient-add-row">
                  <input
                    type="tel"
                    value={newSmsRecipient}
                    onChange={(event) => setNewSmsRecipient(event.target.value)}
                    placeholder="+61 411 222 333"
                    disabled={isSavingRecipients}
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleAddSmsRecipient}
                    disabled={isSavingRecipients}
                  >
                    Add Phone
                  </button>
                </div>
              </section>

              <button type="submit" className="submit-button" disabled={isSavingRecipients}>
                {isSavingRecipients ? "Saving..." : "Save Recipients"}
              </button>
            </form>
          )}

          {recipientSettingsError && <p className="form-message error-text">{recipientSettingsError}</p>}
          {recipientSettingsMessage && (
            <p className="form-message success-text">{recipientSettingsMessage}</p>
          )}
        </article>
      </section>
    );
  }

  function renderAdminView() {
    const weekRange = getWeekDateRange(shiftDate);
    const shiftScope =
      shiftFilterMode === "week"
        ? weekRange.startDate + " to " + weekRange.endDate
        : shiftDate || "-";

    return (
      <section className="view-grid admin-layout">
        <article className="card management-card admin-card">
          <h2>System Overview</h2>
          <p className="settings-caption">Operational snapshot for the current workspace data.</p>
          <div className="admin-stats-grid">
            <div className="admin-stat-card">
              <span className="summary-label">Total Staff</span>
              <strong className="summary-value">{staff.length}</strong>
              <p className="summary-meta">Current staff records loaded</p>
            </div>

            <div className="admin-stat-card">
              <span className="summary-label">Total Shifts</span>
              <strong className="summary-value">{allShifts.length}</strong>
              <p className="summary-meta">All dates in workspace</p>
            </div>

            <div className="admin-stat-card">
              <span className="summary-label">Active Alert Recipients</span>
              <strong className="summary-value">{activeEmailRecipientCount}</strong>
              <p className="summary-meta">Email recipients currently active</p>
            </div>
          </div>
        </article>

        <article className="card management-card admin-card">
          <h2>Data / Environment Overview</h2>
          <div className="admin-status-list">
            <div className="metric-row">
              <span>In-memory Mode</span>
              <strong className="status-chip status-chip-neutral">Enabled</strong>
            </div>
            <div className="metric-row">
              <span>Email Alerts</span>
              <strong
                className={
                  "status-chip " +
                  (settingsForm.alertPreferences.emailAlertsEnabled
                    ? "status-chip-success"
                    : "status-chip-warning")
                }
              >
                {settingsForm.alertPreferences.emailAlertsEnabled ? "Enabled" : "Disabled"}
              </strong>
            </div>
            <div className="metric-row">
              <span>Scheduler Status</span>
              <strong
                className={
                  "status-chip " +
                  (schedulerIsActive ? "status-chip-success" : "status-chip-warning")
                }
              >
                {schedulerIsActive ? "Active" : "Paused"}
              </strong>
            </div>
          </div>
          <p className="settings-caption">{scheduleSummary}</p>
          <p className="settings-caption">
            Last dashboard update: {formatGeneratedAt(data?.generatedAt)}
          </p>
          <p className="settings-caption">
            Current shift view scope: {shiftScope}
          </p>
        </article>

        <article className="card management-card admin-card admin-card-wide">
          <h2>Quick Actions</h2>
          <div className="admin-action-row">
            <button
              type="button"
              className="submit-button"
              onClick={handleRefreshAdminData}
              disabled={isAdminRefreshing}
            >
              {isAdminRefreshing ? "Refreshing..." : "Refresh Data"}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => handleNavigate("settings")}
            >
              Open Settings
            </button>
          </div>
          {adminActionError && <p className="form-message error-text">{adminActionError}</p>}
          {adminActionMessage && <p className="form-message success-text">{adminActionMessage}</p>}
        </article>

        <article className="card management-card admin-card admin-card-wide">
          <h2>Data Management</h2>
          <p className="settings-caption">
            Add, update, and delete records across the workspace.
          </p>
          <div className="admin-crud-grid">
            <section className="admin-crud-panel">
              <h3>Staff Data</h3>
              <div className="entry-form">
                <label className="field">
                  <span>Select Staff</span>
                  <select
                    value={adminStaffEditor.id}
                    onChange={(event) => handleAdminSelectStaff(event.target.value)}
                    disabled={isAdminCrudSubmitting || staff.length === 0}
                  >
                    {staff.length === 0 && <option value="">No staff available</option>}
                    {staff.map((staffMember) => (
                      <option key={staffMember.id} value={staffMember.id}>
                        {staffMember.name} ({staffMember.role})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Name</span>
                  <input
                    type="text"
                    value={adminStaffEditor.name}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        name: event.target.value
                      }))
                    }
                    placeholder="Staff name"
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>Role</span>
                  <select
                    value={adminStaffEditor.role}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        role: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  >
                    {ROLE_OPTIONS.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Phone</span>
                  <input
                    type="tel"
                    value={adminStaffEditor.phone}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        phone: event.target.value
                      }))
                    }
                    placeholder="+61 411 222 333"
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={adminStaffEditor.isAgency}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        isAgency: event.target.checked
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                  <span>Agency staff</span>
                </label>

                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={adminStaffEditor.isActive}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        isActive: event.target.checked
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                  <span>Active staff member</span>
                </label>

                <label className="field">
                  <span>Police Check Expiry</span>
                  <input
                    type="date"
                    value={adminStaffEditor.policeCheckExpiry}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        policeCheckExpiry: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>Visa Expiry</span>
                  <input
                    type="date"
                    value={adminStaffEditor.visaExpiry}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        visaExpiry: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>AHPRA Expiry</span>
                  <input
                    type="date"
                    value={adminStaffEditor.ahpraExpiry}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        ahpraExpiry: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>First Aid Expiry</span>
                  <input
                    type="date"
                    value={adminStaffEditor.firstAidExpiry}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        firstAidExpiry: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>Manual Handling Expiry</span>
                  <input
                    type="date"
                    value={adminStaffEditor.manualHandlingExpiry}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        manualHandlingExpiry: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>Infection Control Expiry</span>
                  <input
                    type="date"
                    value={adminStaffEditor.infectionControlExpiry}
                    onChange={(event) =>
                      setAdminStaffEditor((previousState) => ({
                        ...previousState,
                        infectionControlExpiry: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <div className="admin-crud-actions">
                  <button
                    type="button"
                    className="submit-button"
                    onClick={handleAdminCreateStaff}
                    disabled={isAdminCrudSubmitting}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleAdminUpdateStaff}
                    disabled={isAdminCrudSubmitting || staff.length === 0}
                  >
                    Update
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={handleAdminDeleteStaff}
                    disabled={isAdminCrudSubmitting || staff.length === 0}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </section>

            <section className="admin-crud-panel">
              <h3>Shift Data</h3>
              <div className="entry-form">
                <label className="field">
                  <span>Select Shift</span>
                  <select
                    value={adminShiftEditor.id}
                    onChange={(event) => handleAdminSelectShift(event.target.value)}
                    disabled={isAdminCrudSubmitting || isAllShiftsLoading || allShiftsSorted.length === 0}
                  >
                    {isAllShiftsLoading && <option value="">Loading shifts...</option>}
                    {!isAllShiftsLoading && allShiftsSorted.length === 0 && (
                      <option value="">No shifts available</option>
                    )}
                    {allShiftsSorted.map((shift) => {
                      const staffMember = staffById.get(shift.staffId);
                      const shiftLabel = staffMember ? staffMember.name : shift.staffId;
                      return (
                        <option key={shift.id} value={shift.id}>
                          {shift.id} • {shift.date} • {shift.startTime}-{shift.endTime} • {shiftLabel}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="field">
                  <span>Staff</span>
                  <select
                    value={adminShiftEditor.staffId}
                    onChange={(event) =>
                      setAdminShiftEditor((previousState) => ({
                        ...previousState,
                        staffId: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting || staff.length === 0}
                  >
                    {staff.length === 0 && <option value="">No staff available</option>}
                    {staff.map((staffMember) => (
                      <option key={staffMember.id} value={staffMember.id}>
                        {staffMember.name} ({staffMember.role})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Date</span>
                  <input
                    type="date"
                    value={adminShiftEditor.date}
                    onChange={(event) =>
                      setAdminShiftEditor((previousState) => ({
                        ...previousState,
                        date: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>Start Time</span>
                  <input
                    type="time"
                    value={adminShiftEditor.startTime}
                    onChange={(event) =>
                      setAdminShiftEditor((previousState) => ({
                        ...previousState,
                        startTime: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <label className="field">
                  <span>End Time</span>
                  <input
                    type="time"
                    value={adminShiftEditor.endTime}
                    onChange={(event) =>
                      setAdminShiftEditor((previousState) => ({
                        ...previousState,
                        endTime: event.target.value
                      }))
                    }
                    disabled={isAdminCrudSubmitting}
                  />
                </label>

                <p className="settings-caption">
                  Role and agency snapshots are captured from the selected staff member at save
                  time.
                </p>

                <div className="admin-crud-actions">
                  <button
                    type="button"
                    className="submit-button"
                    onClick={handleAdminCreateShift}
                    disabled={isAdminCrudSubmitting || staff.length === 0}
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleAdminUpdateShift}
                    disabled={isAdminCrudSubmitting || allShiftsSorted.length === 0}
                  >
                    Update
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={handleAdminDeleteShift}
                    disabled={isAdminCrudSubmitting || allShiftsSorted.length === 0}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </section>
          </div>
          {allShiftsError && <p className="form-message error-text">{allShiftsError}</p>}
          {adminCrudError && <p className="form-message error-text">{adminCrudError}</p>}
          {adminCrudMessage && <p className="form-message success-text">{adminCrudMessage}</p>}
          <div className="admin-notes">
            <h3>Maintenance Notes</h3>
            <p className="empty-state">
              Staff and shift changes are applied immediately to all dashboards and calculations.
            </p>
          </div>
        </article>
      </section>
    );
  }

  function renderReportsView() {
    return (
      <section className="view-grid single-view">
        <article className="card management-card">
          <h2>PDF Report</h2>
          <p className="settings-caption">Selected range: {reportRangeSummary}</p>
          <form className="entry-form" onSubmit={handleGeneratePdf}>
            <label className="field">
              <span>Start Date</span>
              <input
                type="date"
                value={reportStartDate}
                onChange={(event) => setReportStartDate(event.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>End Date</span>
              <input
                type="date"
                value={reportEndDate}
                onChange={(event) => setReportEndDate(event.target.value)}
                required
              />
            </label>

            <button type="submit" className="submit-button" disabled={isGeneratingReport}>
              {isGeneratingReport ? "Generating..." : "Generate PDF"}
            </button>
          </form>

          {reportError && <p className="form-message error-text">{reportError}</p>}
          {reportMessage && <p className="form-message success-text">{reportMessage}</p>}
        </article>
      </section>
    );
  }

  function renderActiveView() {
    if (activeView === "admin") {
      return renderAdminView();
    }

    switch (activeView) {
      case "dashboard":
        return renderDashboardView();
      case "staff":
        return renderStaffView();
      case "shifts":
        return renderShiftsView();
      case "forecast":
        return renderForecastView();
      case "alerts":
        return renderAlertsView();
      case "settings":
        return renderSettingsView();
      case "reports":
        return renderReportsView();
      default:
        return renderDashboardView();
    }
  }

  return (
    <main className="saas-shell">
      <aside id="app-sidebar" className={`app-sidebar ${isDrawerOpen ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <h1>CareMinutes AI</h1>
          <p>Care compliance workspace</p>
        </div>

        <nav aria-label="Primary">
          <ul className="sidebar-nav">
            {NAV_ITEMS.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`nav-item ${activeView === item.id ? "is-active" : ""}`}
                  onClick={() => handleNavigate(item.id)}
                  aria-current={activeView === item.id ? "page" : undefined}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <button
        type="button"
        className={`app-overlay ${isDrawerOpen ? "is-visible" : ""}`}
        aria-label="Close navigation menu"
        aria-hidden={!isDrawerOpen}
        tabIndex={isDrawerOpen ? 0 : -1}
        onClick={() => setIsDrawerOpen(false)}
      />

      <div className="app-main">
        <header className="app-topbar">
          <button
            type="button"
            className="menu-button"
            onClick={() => setIsDrawerOpen((open) => !open)}
          >
            ☰
          </button>

          <h1 className="topbar-title">{topbarTitle}</h1>

          <div className="topbar-right">
            {activeView === "dashboard" && (
              <span className="status-chip status-chip-neutral">Preview Mode</span>
            )}
            <button
              type="button"
              className="admin-button"
              onClick={handleOpenAdmin}
            >
              Admin
            </button>
          </div>
        </header>

        <section className="view-body">{renderActiveView()}</section>
      </div>
    </main>
  );
}

export default App;
