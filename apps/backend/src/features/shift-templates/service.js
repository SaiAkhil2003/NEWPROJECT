const { getFacility } = require("../facilities/service");
const { getStaffById, hasStaffId, isStaffActive } = require("../staff/service");
const { createShift, listShifts, listShiftsByDateRange } = require("../shifts/service");
const { getDateByOffset, getDayDifference, requireValidDate } = require("../../utils/schedule");
const { deleteStore, readStore, writeStore } = require("../../utils/persistent-store");

const STORE_FILE_NAME = "shift-templates.json";
const DEFAULT_TEMPLATE_STATE = Object.freeze({
  nextSequence: 1,
  templates: []
});

function normalizeOptionalString(value) {
  return String(value || "").trim();
}

function cloneTemplate(template) {
  return {
    ...template,
    shifts: template.shifts.map((shift) => ({
      ...shift
    }))
  };
}

function cloneTemplateState(state) {
  return {
    nextSequence: Number(state?.nextSequence) || 1,
    templates: Array.isArray(state?.templates) ? state.templates.map(cloneTemplate) : []
  };
}

function loadTemplateState() {
  return cloneTemplateState(readStore(STORE_FILE_NAME, DEFAULT_TEMPLATE_STATE));
}

function persistTemplateState() {
  writeStore(STORE_FILE_NAME, {
    nextSequence: templateSequence,
    templates: templateRecords
  });
}

let {
  templates: templateRecords,
  nextSequence: templateSequence
} = loadTemplateState();

function createTemplateId() {
  const id = `shift-template-${templateSequence}`;
  templateSequence += 1;
  return id;
}

function findTemplateIndexById(templateId) {
  const normalizedTemplateId = normalizeOptionalString(templateId);
  if (!normalizedTemplateId) {
    throw new Error("templateId is required.");
  }

  const templateIndex = templateRecords.findIndex((template) => template.id === normalizedTemplateId);
  if (templateIndex === -1) {
    throw new Error("templateId must reference an existing shift template.");
  }

  return templateIndex;
}

function listShiftTemplates() {
  return templateRecords.map(cloneTemplate);
}

function buildTemplateShiftRecords(sourceShifts, weekStartDate) {
  return sourceShifts
    .map((shift) => ({
      day: getDayDifference(weekStartDate, shift.shiftDate),
      staffId: shift.staffId,
      staffName: getStaffById(shift.staffId)?.name || shift.staffId,
      role: shift.role,
      isAgency: Boolean(shift.isAgency),
      startTime: shift.startTime,
      endTime: shift.endTime
    }))
    .sort((left, right) => {
      if (left.day !== right.day) {
        return left.day - right.day;
      }

      if (left.startTime !== right.startTime) {
        return left.startTime.localeCompare(right.startTime);
      }

      return left.staffId.localeCompare(right.staffId);
    });
}

function saveWeekAsTemplate(input = {}, options = {}) {
  const templateName = normalizeOptionalString(input.templateName);
  if (!templateName) {
    throw new Error("templateName is required.");
  }

  const weekStartDate = requireValidDate(input.weekStartDate, "weekStartDate");
  const weekEndDate = getDateByOffset(weekStartDate, 6);
  const sourceShifts = listShiftsByDateRange(weekStartDate, weekEndDate);
  if (sourceShifts.length === 0) {
    throw new Error("No shifts found for the selected week.");
  }

  const facilityId = normalizeOptionalString(input.facilityId) || options.facilityId || getFacility().id;
  const template = {
    id: createTemplateId(),
    templateName,
    facilityId,
    sourceStartDate: weekStartDate,
    createdAt: new Date().toISOString(),
    shifts: buildTemplateShiftRecords(sourceShifts, weekStartDate)
  };

  templateRecords.push(template);
  persistTemplateState();
  return cloneTemplate(template);
}

function isDuplicateShift(existingShift, candidateShift) {
  return (
    existingShift.shiftDate === candidateShift.shiftDate &&
    existingShift.staffId === candidateShift.staffId &&
    existingShift.startTime === candidateShift.startTime &&
    existingShift.endTime === candidateShift.endTime &&
    existingShift.role === candidateShift.role
  );
}

function buildTemplateApplicationPlan(templateId, input = {}) {
  const template = templateRecords[findTemplateIndexById(templateId)];
  const targetDate = requireValidDate(input.targetDate, "targetDate");
  if (!Array.isArray(template.shifts) || template.shifts.length === 0) {
    throw new Error("Selected template does not contain any shifts.");
  }

  const existingShifts = listShifts();
  const warnings = new Set();
  const previewItems = [];
  let skippedDuplicateCount = 0;
  let skippedInactiveStaffCount = 0;
  let skippedMissingStaffCount = 0;

  template.shifts.forEach((templateShift) => {
    const staffMember = getStaffById(templateShift.staffId);
    const shiftDate = getDateByOffset(targetDate, templateShift.day);

    if (!hasStaffId(templateShift.staffId)) {
      skippedMissingStaffCount += 1;
      warnings.add(`Skipped missing staff assignment: ${templateShift.staffName || templateShift.staffId}.`);
      previewItems.push({
        staffId: templateShift.staffId,
        staffName: templateShift.staffName || templateShift.staffId,
        shiftDate,
        role: templateShift.role,
        isAgency: Boolean(templateShift.isAgency),
        startTime: templateShift.startTime,
        endTime: templateShift.endTime,
        status: "missing_staff"
      });
      return;
    }

    if (!isStaffActive(templateShift.staffId)) {
      skippedInactiveStaffCount += 1;
      warnings.add(`Skipped inactive staff: ${staffMember?.name || templateShift.staffId}.`);
      previewItems.push({
        staffId: templateShift.staffId,
        staffName: staffMember?.name || templateShift.staffName || templateShift.staffId,
        shiftDate,
        role: templateShift.role,
        isAgency: Boolean(templateShift.isAgency),
        startTime: templateShift.startTime,
        endTime: templateShift.endTime,
        status: "inactive_staff"
      });
      return;
    }

    const shiftInput = {
      staffId: templateShift.staffId,
      shiftDate,
      startTime: templateShift.startTime,
      endTime: templateShift.endTime,
      role: templateShift.role,
      isAgency: Boolean(templateShift.isAgency)
    };

    if (existingShifts.some((existingShift) => isDuplicateShift(existingShift, shiftInput))) {
      skippedDuplicateCount += 1;
      previewItems.push({
        ...shiftInput,
        staffName: staffMember?.name || templateShift.staffName || templateShift.staffId,
        status: "duplicate"
      });
      return;
    }

    previewItems.push({
      ...shiftInput,
      staffName: staffMember?.name || templateShift.staffName || templateShift.staffId,
      status: "ready"
    });
  });

  return {
    templateId: template.id,
    templateName: template.templateName,
    targetDate,
    totalTemplateShiftCount: template.shifts.length,
    appliedCount: previewItems.filter((item) => item.status === "ready").length,
    skippedDuplicateCount,
    skippedInactiveStaffCount,
    skippedMissingStaffCount,
    warnings: Array.from(warnings),
    previewItems
  };
}

function previewShiftTemplateApply(templateId, input = {}) {
  return buildTemplateApplicationPlan(templateId, input);
}

function applyShiftTemplate(templateId, input = {}) {
  const plan = buildTemplateApplicationPlan(templateId, input);
  const createdShifts = [];

  plan.previewItems.forEach((item) => {
    if (item.status !== "ready") {
      return;
    }

    const createdShift = createShift(
      {
        staffId: item.staffId,
        shiftDate: item.shiftDate,
        startTime: item.startTime,
        endTime: item.endTime,
        role: item.role,
        isAgency: item.isAgency
      },
      {
        staffExists: hasStaffId,
        getStaffSnapshot: getStaffById
      }
    );

    createdShifts.push(createdShift);
  });

  return {
    ...plan,
    appliedCount: createdShifts.length,
    createdShiftIds: createdShifts.map((shift) => shift.id)
  };
}

function resetShiftTemplateDataForTests() {
  templateRecords = [];
  templateSequence = 1;
  deleteStore(STORE_FILE_NAME);
}

module.exports = {
  listShiftTemplates,
  saveWeekAsTemplate,
  previewShiftTemplateApply,
  applyShiftTemplate,
  resetShiftTemplateDataForTests
};
