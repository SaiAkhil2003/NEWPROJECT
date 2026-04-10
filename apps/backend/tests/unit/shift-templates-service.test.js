const test = require("node:test");
const assert = require("node:assert/strict");

const { getStaffById, resetStaffDataForTests, updateStaff } = require("../../src/features/staff/service");
const { createShift, listShiftsByDate, resetShiftDataForTests } = require("../../src/features/shifts/service");
const SHIFT_TEMPLATE_SERVICE_MODULE = "../../src/features/shift-templates/service";
const shiftTemplateServicePath = require.resolve(SHIFT_TEMPLATE_SERVICE_MODULE);
const {
  applyShiftTemplate,
  listShiftTemplates,
  previewShiftTemplateApply,
  resetShiftTemplateDataForTests,
  saveWeekAsTemplate
} = require(SHIFT_TEMPLATE_SERVICE_MODULE);

function loadShiftTemplateService() {
  delete require.cache[shiftTemplateServicePath];
  return require(SHIFT_TEMPLATE_SERVICE_MODULE);
}

function addShift(input) {
  createShift(input, {
    staffExists: () => true,
    getStaffSnapshot: getStaffById
  });
}

test.beforeEach(() => {
  resetStaffDataForTests();
  resetShiftDataForTests();
  resetShiftTemplateDataForTests();
});

test("saves the selected week as a template", () => {
  const weekStartDate = "2099-04-06";

  addShift({ staffId: "staff-rn-1", date: "2099-04-06", startTime: "07:00", endTime: "15:00" });
  addShift({ staffId: "staff-en-1", date: "2099-04-08", startTime: "08:00", endTime: "16:00" });

  const template = saveWeekAsTemplate({
    templateName: "Week A",
    weekStartDate
  });

  assert.equal(template.templateName, "Week A");
  assert.equal(template.facilityId, "facility-1");
  assert.equal(template.shifts.length, 2);
  assert.deepEqual(template.shifts[0], {
    day: 0,
    staffId: "staff-rn-1",
    staffName: "Olivia Turner",
    role: "RN",
    isAgency: false,
    startTime: "07:00",
    endTime: "15:00"
  });
  assert.equal(template.shifts[1].day, 2);
  assert.equal(listShiftTemplates().length, 1);
});

test("applies a saved template to the next week", () => {
  const weekStartDate = "2099-04-06";

  addShift({ staffId: "staff-rn-1", date: "2099-04-06", startTime: "07:00", endTime: "15:00" });
  addShift({ staffId: "staff-pcw-1", date: "2099-04-09", startTime: "09:00", endTime: "17:00" });

  const template = saveWeekAsTemplate({
    templateName: "Week B",
    weekStartDate
  });

  const result = applyShiftTemplate(template.id, {
    targetDate: "2099-04-13"
  });

  assert.equal(result.appliedCount, 2);
  assert.equal(listShiftsByDate("2099-04-13").length, 1);
  assert.equal(listShiftsByDate("2099-04-16").length, 1);
  assert.equal(listShiftsByDate("2099-04-13")[0].role, "RN");
});

test("applies template day offsets from a custom target date", () => {
  addShift({ staffId: "staff-rn-2", date: "2099-04-06", startTime: "06:00", endTime: "14:00" });
  addShift({ staffId: "staff-en-1", date: "2099-04-07", startTime: "10:00", endTime: "18:00" });

  const template = saveWeekAsTemplate({
    templateName: "Week C",
    weekStartDate: "2099-04-06"
  });

  applyShiftTemplate(template.id, {
    targetDate: "2099-05-01"
  });

  assert.equal(listShiftsByDate("2099-05-01").length, 1);
  assert.equal(listShiftsByDate("2099-05-02").length, 1);
});

test("skips duplicates and warns when staff are inactive", () => {
  addShift({ staffId: "staff-rn-1", date: "2099-04-06", startTime: "07:00", endTime: "15:00" });
  addShift({ staffId: "staff-rn-2", date: "2099-04-07", startTime: "07:00", endTime: "15:00" });

  const template = saveWeekAsTemplate({
    templateName: "Week D",
    weekStartDate: "2099-04-06"
  });

  updateStaff("staff-rn-2", {
    isActive: false
  });

  addShift({ staffId: "staff-rn-1", date: "2099-04-13", startTime: "07:00", endTime: "15:00" });

  const result = applyShiftTemplate(template.id, {
    targetDate: "2099-04-13"
  });

  assert.equal(result.appliedCount, 0);
  assert.equal(result.skippedDuplicateCount, 1);
  assert.equal(result.skippedInactiveStaffCount, 1);
  assert.equal(result.warnings.length, 1);
});

test("previews duplicate and inactive conflicts before apply", () => {
  addShift({ staffId: "staff-rn-1", date: "2099-04-06", startTime: "07:00", endTime: "15:00" });
  addShift({ staffId: "staff-rn-2", date: "2099-04-07", startTime: "07:00", endTime: "15:00" });

  const template = saveWeekAsTemplate({
    templateName: "Week E",
    weekStartDate: "2099-04-06"
  });

  updateStaff("staff-rn-2", {
    isActive: false
  });
  addShift({ staffId: "staff-rn-1", date: "2099-04-13", startTime: "07:00", endTime: "15:00" });

  const preview = previewShiftTemplateApply(template.id, {
    targetDate: "2099-04-13"
  });

  assert.equal(preview.appliedCount, 0);
  assert.equal(preview.skippedDuplicateCount, 1);
  assert.equal(preview.skippedInactiveStaffCount, 1);
  assert.equal(preview.previewItems.length, 2);
});

test("keeps saved templates after the service reloads", () => {
  addShift({ staffId: "staff-rn-1", date: "2099-04-06", startTime: "07:00", endTime: "15:00" });

  saveWeekAsTemplate({
    templateName: "Week Persisted",
    weekStartDate: "2099-04-06"
  });

  const reloadedService = loadShiftTemplateService();

  assert.equal(reloadedService.listShiftTemplates().length, 1);
  assert.equal(reloadedService.listShiftTemplates()[0].templateName, "Week Persisted");
});
