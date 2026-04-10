const { listStaff } = require("../staff/service");
const { getTodayDateString, requireValidDate } = require("../../utils/schedule");
const {
  QUALIFICATION_TYPES,
  buildStaffQualificationSummary,
  getQualificationStatus
} = require("../staff-qualifications/service");

const EXPIRY_FIELDS = Object.freeze(
  QUALIFICATION_TYPES.map((qualificationType) => ({
    key: qualificationType.legacyField,
    label: qualificationType.label
  }))
);
const FILTERS = new Set(["all", "expiringSoon", "expired"]);

function normalizeFilter(filter) {
  const normalizedFilter = String(filter || "all").trim() || "all";
  if (!FILTERS.has(normalizedFilter)) {
    throw new Error("filter must be all, expiringSoon, or expired.");
  }

  return normalizedFilter;
}

function getReferenceDate(referenceDate = new Date()) {
  if (referenceDate instanceof Date) {
    return getTodayDateString(referenceDate);
  }

  return requireValidDate(referenceDate, "referenceDate");
}

function getDocumentExpiryStatus(expiryDate, referenceDate) {
  return getQualificationStatus(expiryDate, referenceDate);
}

function buildSummary(staffExpiryRecords) {
  const thresholdBuckets = {
    days90: 0,
    days60: 0,
    days30: 0,
    days7: 0,
    expired: 0
  };

  staffExpiryRecords.forEach((staffRecord) => {
    staffRecord.documents.forEach((document) => {
      switch (document.stage) {
        case "90_DAYS":
          thresholdBuckets.days90 += 1;
          break;
        case "60_DAYS":
          thresholdBuckets.days60 += 1;
          break;
        case "30_DAYS":
          thresholdBuckets.days30 += 1;
          break;
        case "7_DAYS":
          thresholdBuckets.days7 += 1;
          break;
        case "EXPIRED":
          thresholdBuckets.expired += 1;
          break;
        default:
          break;
      }
    });
  });

  return {
    totalStaff: staffExpiryRecords.length,
    greenCount: staffExpiryRecords.filter((record) => record.overallTone === "GREEN").length,
    amberCount: staffExpiryRecords.filter((record) => record.overallTone === "AMBER").length,
    redCount: staffExpiryRecords.filter((record) => record.overallTone === "RED").length,
    expiringSoonStaffCount: staffExpiryRecords.filter((record) => record.expiringSoonCount > 0).length,
    expiredStaffCount: staffExpiryRecords.filter((record) => record.expiredCount > 0).length,
    thresholdBuckets
  };
}

function getFilteredStaff(staffExpiryRecords, filter) {
  if (filter === "expired") {
    return staffExpiryRecords.filter((record) => record.expiredCount > 0);
  }

  if (filter === "expiringSoon") {
    return staffExpiryRecords.filter((record) => record.expiringSoonCount > 0);
  }

  return staffExpiryRecords;
}

function getStaffExpiryData(options = {}) {
  const referenceDate = getReferenceDate(options.referenceDate ?? options.now);
  const filter = normalizeFilter(options.filter);
  const staffExpiryRecords = listStaff()
    .map((staffMember) => {
      const summary = buildStaffQualificationSummary(staffMember, referenceDate);

      return {
        ...summary,
        documents: summary.qualifications.map((qualification) => ({
          key: qualification.legacyField,
          recordId: qualification.id,
          qualificationType: qualification.qualificationType,
          documentLabel: qualification.qualificationLabel,
          expiryDate: qualification.expiryDate,
          documentName: qualification.documentName,
          source: qualification.source,
          tone: qualification.tone,
          stage: qualification.stage,
          daysUntilExpiry: qualification.daysUntilExpiry,
          isExpired: qualification.isExpired,
          isExpiringSoon: qualification.isExpiringSoon,
          statusLabel: qualification.statusLabel
        })),
        nextAlertDocument: summary.nextAlertQualification
          ? {
              key: summary.nextAlertQualification.legacyField,
              recordId: summary.nextAlertQualification.id,
              qualificationType: summary.nextAlertQualification.qualificationType,
              documentLabel: summary.nextAlertQualification.qualificationLabel,
              expiryDate: summary.nextAlertQualification.expiryDate,
              documentName: summary.nextAlertQualification.documentName,
              tone: summary.nextAlertQualification.tone,
              stage: summary.nextAlertQualification.stage,
              daysUntilExpiry: summary.nextAlertQualification.daysUntilExpiry,
              isExpired: summary.nextAlertQualification.isExpired,
              isExpiringSoon: summary.nextAlertQualification.isExpiringSoon,
              statusLabel: summary.nextAlertQualification.statusLabel
            }
          : null
      };
    })
    .sort((left, right) => {
      if (left.overallTone !== right.overallTone) {
        const toneOrder = {
          RED: 3,
          AMBER: 2,
          GREEN: 1
        };
        return (toneOrder[right.overallTone] || 0) - (toneOrder[left.overallTone] || 0);
      }

      const leftDays = left.nextAlertQualification?.daysUntilExpiry ?? Number.POSITIVE_INFINITY;
      const rightDays = right.nextAlertQualification?.daysUntilExpiry ?? Number.POSITIVE_INFINITY;
      if (leftDays !== rightDays) {
        return leftDays - rightDays;
      }

      return left.name.localeCompare(right.name);
    });

  return {
    referenceDate,
    filter,
    summary: buildSummary(staffExpiryRecords),
    staff: getFilteredStaff(staffExpiryRecords, filter),
    topAlerts: staffExpiryRecords.filter((record) => record.overallTone !== "GREEN").slice(0, 5)
  };
}

module.exports = {
  EXPIRY_FIELDS,
  getDocumentExpiryStatus,
  getStaffExpiryData,
  normalizeFilter
};
