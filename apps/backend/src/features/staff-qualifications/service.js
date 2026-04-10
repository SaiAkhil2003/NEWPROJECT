const { listStaff, getStaffById, hasStaffId, updateStaff } = require("../staff/service");
const { getTodayDateString, requireValidDate, toUtcTimestamp } = require("../../utils/schedule");
const { deleteStore, readStore, writeStore } = require("../../utils/persistent-store");

const STORE_FILE_NAME = "staff-qualifications.json";
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const TONE_PRIORITY = Object.freeze({
  NONE: 0,
  GREEN: 1,
  AMBER: 2,
  RED: 3
});
const QUALIFICATION_TYPES = Object.freeze([
  {
    key: "police_check",
    legacyField: "policeCheckExpiry",
    label: "Police Check"
  },
  {
    key: "visa",
    legacyField: "visaExpiry",
    label: "Visa"
  },
  {
    key: "ahpra",
    legacyField: "ahpraExpiry",
    label: "AHPRA"
  },
  {
    key: "first_aid",
    legacyField: "firstAidExpiry",
    label: "First Aid"
  },
  {
    key: "manual_handling",
    legacyField: "manualHandlingExpiry",
    label: "Manual Handling"
  },
  {
    key: "infection_control",
    legacyField: "infectionControlExpiry",
    label: "Infection Control"
  }
]);
const QUALIFICATION_TYPE_LOOKUP = QUALIFICATION_TYPES.reduce((lookup, type) => {
  lookup.set(type.key, type);
  lookup.set(type.legacyField.toLowerCase(), type);
  return lookup;
}, new Map());

function normalizeOptionalString(value) {
  return String(value || "").trim();
}

function cloneQualificationRecord(record) {
  return {
    ...record
  };
}

function compareTone(leftTone, rightTone) {
  return (TONE_PRIORITY[leftTone] || 0) - (TONE_PRIORITY[rightTone] || 0);
}

function getReferenceDate(referenceDate = new Date()) {
  if (referenceDate instanceof Date) {
    return getTodayDateString(referenceDate);
  }

  return requireValidDate(referenceDate, "referenceDate");
}

function toOptionalExpiryDate(value, fieldName = "expiryDate") {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = normalizeOptionalString(value);
  if (!normalized) {
    return null;
  }

  return requireValidDate(normalized, fieldName);
}

function normalizeQualificationType(qualificationType) {
  const normalized = normalizeOptionalString(qualificationType).toLowerCase();
  const type = QUALIFICATION_TYPE_LOOKUP.get(normalized);
  if (!type) {
    throw new Error("qualificationType must be a supported tracked qualification.");
  }

  return type;
}

function getDaysUntilExpiry(expiryDate, referenceDate) {
  return Math.floor((toUtcTimestamp(expiryDate) - toUtcTimestamp(referenceDate)) / MILLISECONDS_PER_DAY);
}

function getQualificationStatus(expiryDate, referenceDate) {
  if (!expiryDate) {
    return {
      expiryDate: null,
      tone: "NONE",
      stage: "NOT_RECORDED",
      daysUntilExpiry: null,
      isExpired: false,
      isExpiringSoon: false,
      label: "Not recorded"
    };
  }

  const normalizedExpiryDate = requireValidDate(expiryDate, "expiryDate");
  const daysUntilExpiry = getDaysUntilExpiry(normalizedExpiryDate, referenceDate);

  if (daysUntilExpiry < 0) {
    return {
      expiryDate: normalizedExpiryDate,
      tone: "RED",
      stage: "EXPIRED",
      daysUntilExpiry,
      isExpired: true,
      isExpiringSoon: false,
      label: `Expired ${Math.abs(daysUntilExpiry)} day${Math.abs(daysUntilExpiry) === 1 ? "" : "s"} ago`
    };
  }

  if (daysUntilExpiry <= 7) {
    return {
      expiryDate: normalizedExpiryDate,
      tone: "RED",
      stage: "7_DAYS",
      daysUntilExpiry,
      isExpired: false,
      isExpiringSoon: true,
      label:
        daysUntilExpiry === 0
          ? "Expires today"
          : `Expires in ${daysUntilExpiry} day${daysUntilExpiry === 1 ? "" : "s"}`
    };
  }

  if (daysUntilExpiry <= 30) {
    return {
      expiryDate: normalizedExpiryDate,
      tone: "AMBER",
      stage: "30_DAYS",
      daysUntilExpiry,
      isExpired: false,
      isExpiringSoon: true,
      label: `Expires in ${daysUntilExpiry} days`
    };
  }

  if (daysUntilExpiry <= 60) {
    return {
      expiryDate: normalizedExpiryDate,
      tone: "AMBER",
      stage: "60_DAYS",
      daysUntilExpiry,
      isExpired: false,
      isExpiringSoon: true,
      label: `Expires in ${daysUntilExpiry} days`
    };
  }

  if (daysUntilExpiry <= 90) {
    return {
      expiryDate: normalizedExpiryDate,
      tone: "AMBER",
      stage: "90_DAYS",
      daysUntilExpiry,
      isExpired: false,
      isExpiringSoon: true,
      label: `Expires in ${daysUntilExpiry} days`
    };
  }

  return {
    expiryDate: normalizedExpiryDate,
    tone: "GREEN",
    stage: "VALID",
    daysUntilExpiry,
    isExpired: false,
    isExpiringSoon: false,
    label: `Valid for ${daysUntilExpiry} days`
  };
}

function createSeedState() {
  const records = [];
  let nextSequence = 1;
  const timestamp = new Date().toISOString();

  listStaff().forEach((staffMember) => {
    QUALIFICATION_TYPES.forEach((qualificationType) => {
      const expiryDate = toOptionalExpiryDate(
        staffMember[qualificationType.legacyField],
        qualificationType.legacyField
      );
      if (!expiryDate) {
        return;
      }

      records.push({
        id: `staff-qualification-${nextSequence}`,
        staffId: staffMember.id,
        qualificationType: qualificationType.key,
        expiryDate,
        documentName: "",
        createdAt: timestamp,
        updatedAt: timestamp
      });
      nextSequence += 1;
    });
  });

  return {
    nextSequence,
    records
  };
}

function normalizeStoredState(storedState) {
  return {
    nextSequence: Number(storedState.nextSequence) || 1,
    records: Array.isArray(storedState.records)
      ? storedState.records.map((record) => ({
          id: record.id,
          staffId: record.staffId,
          qualificationType: normalizeQualificationType(record.qualificationType).key,
          expiryDate: toOptionalExpiryDate(record.expiryDate),
          documentName: normalizeOptionalString(record.documentName),
          createdAt: record.createdAt || new Date().toISOString(),
          updatedAt: record.updatedAt || new Date().toISOString()
        }))
      : []
  };
}

function loadQualificationState() {
  const storedState = readStore(STORE_FILE_NAME, null);
  if (storedState) {
    return normalizeStoredState(storedState);
  }

  const seedState = createSeedState();
  writeStore(STORE_FILE_NAME, seedState);
  return seedState;
}

let { records: qualificationRecords, nextSequence } = loadQualificationState();

function persistQualificationState() {
  writeStore(STORE_FILE_NAME, {
    nextSequence,
    records: qualificationRecords
  });
}

function createQualificationId() {
  const id = `staff-qualification-${nextSequence}`;
  nextSequence += 1;
  return id;
}

function syncStaffLegacyField(staffId, qualificationType, expiryDate) {
  const qualificationDefinition = normalizeQualificationType(qualificationType);
  updateStaff(staffId, {
    [qualificationDefinition.legacyField]: expiryDate ?? null
  });
}

function findQualificationIndexById(qualificationId) {
  const normalizedQualificationId = normalizeOptionalString(qualificationId);
  if (!normalizedQualificationId) {
    throw new Error("qualificationId is required.");
  }

  const qualificationIndex = qualificationRecords.findIndex(
    (record) => record.id === normalizedQualificationId
  );
  if (qualificationIndex === -1) {
    throw new Error("qualificationId must reference an existing qualification.");
  }

  return qualificationIndex;
}

function getStoredQualificationByType(staffId, qualificationType) {
  return qualificationRecords.find(
    (record) =>
      record.staffId === staffId &&
      record.qualificationType === normalizeQualificationType(qualificationType).key
  );
}

function listQualificationTypes() {
  return QUALIFICATION_TYPES.map((qualificationType) => ({
    ...qualificationType
  }));
}

function listStoredStaffQualifications(staffId) {
  return qualificationRecords
    .filter((record) => record.staffId === normalizeOptionalString(staffId))
    .map(cloneQualificationRecord);
}

function createStaffQualification(input = {}) {
  const staffId = normalizeOptionalString(input.staffId);
  if (!staffId) {
    throw new Error("staffId is required.");
  }

  if (!hasStaffId(staffId)) {
    throw new Error("staffId must reference an existing staff member.");
  }

  const qualificationType = normalizeQualificationType(input.qualificationType);
  if (getStoredQualificationByType(staffId, qualificationType.key)) {
    throw new Error("qualificationType must be unique per staff member.");
  }

  const timestamp = new Date().toISOString();
  const record = {
    id: createQualificationId(),
    staffId,
    qualificationType: qualificationType.key,
    expiryDate: toOptionalExpiryDate(input.expiryDate),
    documentName: normalizeOptionalString(input.documentName),
    createdAt: timestamp,
    updatedAt: timestamp
  };

  qualificationRecords.push(record);
  persistQualificationState();
  syncStaffLegacyField(staffId, qualificationType.key, record.expiryDate);
  return cloneQualificationRecord(record);
}

function updateStaffQualification(qualificationId, input = {}) {
  const qualificationIndex = findQualificationIndexById(qualificationId);
  const nextRecord = cloneQualificationRecord(qualificationRecords[qualificationIndex]);
  const previousQualificationType = nextRecord.qualificationType;

  if (Object.prototype.hasOwnProperty.call(input, "qualificationType")) {
    const qualificationType = normalizeQualificationType(input.qualificationType);
    const existingRecord = getStoredQualificationByType(nextRecord.staffId, qualificationType.key);
    if (existingRecord && existingRecord.id !== nextRecord.id) {
      throw new Error("qualificationType must be unique per staff member.");
    }

    nextRecord.qualificationType = qualificationType.key;
  }

  if (Object.prototype.hasOwnProperty.call(input, "expiryDate")) {
    nextRecord.expiryDate = toOptionalExpiryDate(input.expiryDate);
  }

  if (Object.prototype.hasOwnProperty.call(input, "documentName")) {
    nextRecord.documentName = normalizeOptionalString(input.documentName);
  }

  nextRecord.updatedAt = new Date().toISOString();
  qualificationRecords[qualificationIndex] = nextRecord;
  persistQualificationState();
  if (previousQualificationType !== nextRecord.qualificationType) {
    syncStaffLegacyField(nextRecord.staffId, previousQualificationType, null);
  }
  syncStaffLegacyField(nextRecord.staffId, nextRecord.qualificationType, nextRecord.expiryDate);
  return cloneQualificationRecord(nextRecord);
}

function deleteStaffQualification(qualificationId) {
  const qualificationIndex = findQualificationIndexById(qualificationId);
  const [removedRecord] = qualificationRecords.splice(qualificationIndex, 1);
  persistQualificationState();
  syncStaffLegacyField(removedRecord.staffId, removedRecord.qualificationType, null);
  return cloneQualificationRecord(removedRecord);
}

function deleteStaffQualificationsByStaffId(staffId) {
  const normalizedStaffId = normalizeOptionalString(staffId);
  if (!normalizedStaffId) {
    return 0;
  }

  const initialCount = qualificationRecords.length;
  qualificationRecords = qualificationRecords.filter((record) => record.staffId !== normalizedStaffId);
  persistQualificationState();
  return initialCount - qualificationRecords.length;
}

function buildQualificationView(record, qualificationType, referenceDate, source) {
  const status = getQualificationStatus(record?.expiryDate || null, referenceDate);

  return {
    id: record?.id || null,
    staffId: record?.staffId || "",
    qualificationType: qualificationType.key,
    legacyField: qualificationType.legacyField,
    qualificationLabel: qualificationType.label,
    expiryDate: status.expiryDate,
    documentName: normalizeOptionalString(record?.documentName),
    source,
    tone: status.tone,
    stage: status.stage,
    daysUntilExpiry: status.daysUntilExpiry,
    isExpired: status.isExpired,
    isExpiringSoon: status.isExpiringSoon,
    statusLabel: status.label
  };
}

function listEffectiveStaffQualifications(staffId, options = {}) {
  const normalizedStaffId = normalizeOptionalString(staffId);
  if (!normalizedStaffId) {
    throw new Error("staffId is required.");
  }

  const staffMember = getStaffById(normalizedStaffId);
  if (!staffMember) {
    throw new Error("staffId must reference an existing staff member.");
  }

  const referenceDate = getReferenceDate(options.referenceDate ?? options.now);
  const storedByType = listStoredStaffQualifications(normalizedStaffId).reduce((lookup, record) => {
    lookup.set(record.qualificationType, record);
    return lookup;
  }, new Map());

  return QUALIFICATION_TYPES.map((qualificationType) => {
    const storedRecord = storedByType.get(qualificationType.key);
    if (storedRecord) {
      return buildQualificationView(storedRecord, qualificationType, referenceDate, "record");
    }

    return buildQualificationView(
      {
        staffId: staffMember.id,
        expiryDate: staffMember[qualificationType.legacyField],
        documentName: ""
      },
      qualificationType,
      referenceDate,
      staffMember[qualificationType.legacyField] ? "legacy" : "missing"
    );
  });
}

function upsertLegacyQualificationsForStaff(staffId, input = {}) {
  QUALIFICATION_TYPES.forEach((qualificationType) => {
    if (!Object.prototype.hasOwnProperty.call(input, qualificationType.legacyField)) {
      return;
    }

    const expiryDate = toOptionalExpiryDate(input[qualificationType.legacyField], qualificationType.legacyField);
    const existingRecord = getStoredQualificationByType(staffId, qualificationType.key);

    if (!expiryDate) {
      if (existingRecord) {
        deleteStaffQualification(existingRecord.id);
      } else {
        syncStaffLegacyField(normalizedStaffId, qualificationType.key, null);
      }
      return;
    }

    if (existingRecord) {
      updateStaffQualification(existingRecord.id, {
        expiryDate
      });
      return;
    }

    createStaffQualification({
      staffId,
      qualificationType: qualificationType.key,
      expiryDate
    });
  });

  return listStoredStaffQualifications(staffId);
}

function saveStaffQualifications(staffId, qualifications = []) {
  const normalizedStaffId = normalizeOptionalString(staffId);
  if (!normalizedStaffId) {
    throw new Error("staffId is required.");
  }

  if (!hasStaffId(normalizedStaffId)) {
    throw new Error("staffId must reference an existing staff member.");
  }

  if (!Array.isArray(qualifications)) {
    throw new Error("qualifications must be an array.");
  }

  qualifications.forEach((qualificationInput) => {
    const qualificationType = normalizeQualificationType(
      qualificationInput.qualificationType || qualificationInput.legacyField
    );
    const existingRecord = getStoredQualificationByType(normalizedStaffId, qualificationType.key);
    const expiryDate = toOptionalExpiryDate(qualificationInput.expiryDate, "expiryDate");
    const documentName = normalizeOptionalString(qualificationInput.documentName);

    if (!expiryDate) {
      if (existingRecord) {
        deleteStaffQualification(existingRecord.id);
      }
      return;
    }

    if (existingRecord) {
      updateStaffQualification(existingRecord.id, {
        expiryDate,
        documentName
      });
      return;
    }

    createStaffQualification({
      staffId: normalizedStaffId,
      qualificationType: qualificationType.key,
      expiryDate,
      documentName
    });
  });

  return listStoredStaffQualifications(normalizedStaffId);
}

function buildStaffQualificationSummary(staffMember, referenceDate) {
  const qualifications = listEffectiveStaffQualifications(staffMember.id, {
    referenceDate
  });
  const trackedQualifications = qualifications.filter((qualification) => qualification.tone !== "NONE");
  const expiredQualifications = trackedQualifications.filter((qualification) => qualification.isExpired);
  const expiringSoonQualifications = trackedQualifications.filter((qualification) => qualification.isExpiringSoon);
  const overallTone = trackedQualifications.reduce((worstTone, qualification) => {
    return compareTone(qualification.tone, worstTone) > 0 ? qualification.tone : worstTone;
  }, "GREEN");
  const nextAlertQualification =
    [...trackedQualifications].sort((left, right) => {
      if (compareTone(left.tone, right.tone) !== 0) {
        return compareTone(right.tone, left.tone);
      }

      return (left.daysUntilExpiry ?? Number.POSITIVE_INFINITY) - (right.daysUntilExpiry ?? Number.POSITIVE_INFINITY);
    })[0] || null;

  return {
    id: staffMember.id,
    name: staffMember.name,
    role: staffMember.role,
    isAgency: Boolean(staffMember.isAgency),
    isActive: Boolean(staffMember.isActive),
    phone: staffMember.phone || "",
    overallTone,
    expiredCount: expiredQualifications.length,
    expiringSoonCount: expiringSoonQualifications.length,
    qualifications,
    nextAlertQualification
  };
}

function resetStaffQualificationDataForTests() {
  const seedState = createSeedState();
  qualificationRecords = seedState.records;
  nextSequence = seedState.nextSequence;
  deleteStore(STORE_FILE_NAME);
}

module.exports = {
  QUALIFICATION_TYPES,
  compareTone,
  getQualificationStatus,
  listQualificationTypes,
  listStoredStaffQualifications,
  listEffectiveStaffQualifications,
  buildStaffQualificationSummary,
  createStaffQualification,
  updateStaffQualification,
  deleteStaffQualification,
  deleteStaffQualificationsByStaffId,
  saveStaffQualifications,
  upsertLegacyQualificationsForStaff,
  resetStaffQualificationDataForTests
};
