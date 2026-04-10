const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const DATA_DIR = path.join(os.tmpdir(), "careminutesai-qualification-tests");
process.env.CAREMINUTES_DATA_DIR = DATA_DIR;

const { createStaff, resetStaffDataForTests, updateStaff } = require("../../src/features/staff/service");

const QUALIFICATION_SERVICE_MODULE = "../../src/features/staff-qualifications/service";
const qualificationServicePath = require.resolve(QUALIFICATION_SERVICE_MODULE);

function loadQualificationService() {
  delete require.cache[qualificationServicePath];
  return require(QUALIFICATION_SERVICE_MODULE);
}

let qualificationService = loadQualificationService();

test.beforeEach(() => {
  fs.rmSync(DATA_DIR, {
    recursive: true,
    force: true
  });
  resetStaffDataForTests(new Date("2026-04-10T00:00:00Z"));
  qualificationService = loadQualificationService();
  qualificationService.resetStaffQualificationDataForTests();
});

test("supports qualification CRUD for multiple records on one staff member", () => {
  const createdStaff = createStaff({
    name: "Morgan Lake",
    role: "RN"
  });

  const firstQualification = qualificationService.createStaffQualification({
    staffId: createdStaff.id,
    qualificationType: "police_check",
    expiryDate: "2026-08-01"
  });
  const secondQualification = qualificationService.createStaffQualification({
    staffId: createdStaff.id,
    qualificationType: "first_aid",
    expiryDate: "2026-05-15"
  });

  assert.equal(
    qualificationService.listStoredStaffQualifications(createdStaff.id).length,
    2
  );

  const updatedQualification = qualificationService.updateStaffQualification(firstQualification.id, {
    expiryDate: "2026-09-01",
    documentName: "police-check.pdf"
  });

  assert.equal(updatedQualification.expiryDate, "2026-09-01");
  assert.equal(updatedQualification.documentName, "police-check.pdf");

  qualificationService.deleteStaffQualification(secondQualification.id);

  const remainingQualifications = qualificationService.listStoredStaffQualifications(createdStaff.id);
  assert.equal(remainingQualifications.length, 1);
  assert.equal(remainingQualifications[0].qualificationType, "police_check");
});

test("surfaces legacy staff expiry fields until a persisted qualification record replaces them", () => {
  const createdStaff = createStaff({
    name: "Avery Grant",
    role: "PCW"
  });
  updateStaff(createdStaff.id, {
    firstAidExpiry: "2026-05-10"
  });

  let qualification = qualificationService
    .listEffectiveStaffQualifications(createdStaff.id, {
      referenceDate: "2026-04-10"
    })
    .find((entry) => entry.qualificationType === "first_aid");

  assert.equal(qualification.source, "legacy");
  assert.equal(qualification.stage, "30_DAYS");

  qualificationService.saveStaffQualifications(createdStaff.id, [
    {
      qualificationType: "first_aid",
      expiryDate: "2026-04-17",
      documentName: "renewed-first-aid.pdf"
    }
  ]);

  qualification = qualificationService
    .listEffectiveStaffQualifications(createdStaff.id, {
      referenceDate: "2026-04-10"
    })
    .find((entry) => entry.qualificationType === "first_aid");

  assert.equal(qualification.source, "record");
  assert.equal(qualification.stage, "7_DAYS");
  assert.equal(qualification.documentName, "renewed-first-aid.pdf");
});

test("persists qualification records across service reloads", () => {
  const createdStaff = createStaff({
    name: "Taylor Quinn",
    role: "EN"
  });

  qualificationService.createStaffQualification({
    staffId: createdStaff.id,
    qualificationType: "manual_handling",
    expiryDate: "2026-06-20"
  });

  qualificationService = loadQualificationService();

  const qualifications = qualificationService.listStoredStaffQualifications(createdStaff.id);
  assert.equal(qualifications.length, 1);
  assert.equal(qualifications[0].qualificationType, "manual_handling");
  assert.equal(qualifications[0].expiryDate, "2026-06-20");
});
