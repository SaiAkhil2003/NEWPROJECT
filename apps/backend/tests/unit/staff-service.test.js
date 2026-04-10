const test = require("node:test");
const assert = require("node:assert/strict");

const {
  listStaff,
  createStaff,
  updateStaff,
  deleteStaff,
  hasStaffId,
  resetStaffDataForTests
} = require("../../src/features/staff/service");

test.beforeEach(() => {
  resetStaffDataForTests();
});

test("lists initial in-memory staff", () => {
  const staff = listStaff();

  assert.equal(staff.length, 16);
  assert.equal(staff[0].name, "Olivia Turner");
  assert.equal(staff[0].role, "RN");
  assert.equal(staff[0].isActive, true);
  assert.equal(typeof staff[0].policeCheckExpiry, "string");
});

test("creates staff with valid payload", () => {
  const created = createStaff({
    name: "Casey Brown",
    role: "pcw",
    isAgency: true,
    isActive: false,
    policeCheckExpiry: "2026-12-31"
  });

  assert.equal(created.name, "Casey Brown");
  assert.equal(created.role, "PCW");
  assert.equal(created.isAgency, true);
  assert.equal(created.isActive, false);
  assert.equal(created.policeCheckExpiry, "2026-12-31");
  assert.equal(hasStaffId(created.id), true);

  const staff = listStaff();
  assert.equal(staff.length, 17);
});

test("updates an existing staff member", () => {
  const staffMember = listStaff()[0];
  const updated = updateStaff(staffMember.id, {
    name: "Updated Name",
    role: "en",
    isAgency: true,
    isActive: false,
    phone: "0400 000 001",
    ahpraExpiry: "2026-06-30",
    firstAidExpiry: ""
  });

  assert.equal(updated.id, staffMember.id);
  assert.equal(updated.name, "Updated Name");
  assert.equal(updated.role, "EN");
  assert.equal(updated.isAgency, true);
  assert.equal(updated.isActive, false);
  assert.equal(updated.phone, "0400 000 001");
  assert.equal(updated.ahpraExpiry, "2026-06-30");
  assert.equal(updated.firstAidExpiry, null);
});

test("deletes an existing staff member", () => {
  const staffMember = listStaff()[0];
  const deleted = deleteStaff(staffMember.id, {
    removeShiftsByStaffId: (staffId) => (staffId === staffMember.id ? 3 : 0)
  });

  assert.equal(deleted.staff.id, staffMember.id);
  assert.equal(deleted.removedShiftCount, 3);
  assert.equal(hasStaffId(staffMember.id), false);
  assert.equal(listStaff().length, 15);
});

test("validates staff creation input", () => {
  assert.throws(() => {
    createStaff({
      name: "",
      role: "RN"
    });
  }, /staff name is required\./);

  assert.throws(() => {
    createStaff({
      name: "Jamie",
      role: "Cleaner",
      policeCheckExpiry: "2026-04-5"
    });
  }, /role must be RN, EN, or PCW\./);

  assert.throws(() => {
    createStaff({
      name: "Jamie",
      role: "RN",
      policeCheckExpiry: "2026-04-5"
    });
  }, /policeCheckExpiry must be in YYYY-MM-DD format\./);
});

test("validates staff update and delete input", () => {
  assert.throws(() => {
    updateStaff("", {
      name: "Jamie"
    });
  }, /staffId is required\./);

  assert.throws(() => {
    updateStaff("missing-staff", {
      name: "Jamie"
    });
  }, /staffId must reference an existing staff member\./);

  const staffMember = listStaff()[0];
  assert.throws(() => {
    updateStaff(staffMember.id, {
      role: "Cleaner"
    });
  }, /role must be RN, EN, or PCW\./);

  assert.throws(() => {
    deleteStaff("missing-staff");
  }, /staffId must reference an existing staff member\./);
});
