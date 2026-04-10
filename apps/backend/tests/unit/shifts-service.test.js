const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getTodayDateString,
  listShifts,
  listShiftsByDate,
  createShift,
  updateShift,
  deleteShift,
  deleteShiftsByStaffId,
  resetShiftDataForTests
} = require("../../src/features/shifts/service");
const { resetStaffDataForTests } = require("../../src/features/staff/service");

test.beforeEach(() => {
  resetStaffDataForTests();
  resetShiftDataForTests();
});

test("lists shifts for today when date is omitted", () => {
  const today = getTodayDateString();
  const shiftsWithNoDate = listShiftsByDate();
  const shiftsWithTodayDate = listShiftsByDate(today);
  const expectedCount = listShifts().filter((shift) => shift.date === today).length;

  assert.deepEqual(shiftsWithNoDate, shiftsWithTodayDate);
  assert.equal(shiftsWithNoDate.length, expectedCount);
});

test("creates shift for valid input and includes it in selected date list", () => {
  const today = getTodayDateString();
  const initialCount = listShifts().filter((shift) => shift.date === today).length;

  const createdShift = createShift(
    {
      staffId: "staff-rn-1",
      date: today,
      startTime: "07:00",
      endTime: "15:00"
    },
    {
      staffExists: (staffId) => staffId === "staff-rn-1",
      getStaffSnapshot: () => ({
        role: "RN",
        isAgency: false
      })
    }
  );

  assert.equal(createdShift.staffId, "staff-rn-1");
  assert.equal(createdShift.date, today);
  assert.equal(createdShift.shiftDate, today);
  assert.equal(createdShift.startTime, "07:00");
  assert.equal(createdShift.endTime, "15:00");
  assert.equal(createdShift.role, "RN");
  assert.equal(createdShift.isAgency, false);
  assert.equal(createdShift.minutes, 480);

  const shifts = listShiftsByDate(today);
  assert.equal(shifts.length, initialCount + 1);
  assert.equal(shifts.at(-1).id, createdShift.id);
});

test("updates an existing shift", () => {
  const today = getTodayDateString();
  const shift = listShiftsByDate(today)[0];

  const updated = updateShift(
    shift.id,
    {
      staffId: "staff-rn-2",
      date: today,
      startTime: "08:00",
      endTime: "18:00"
    },
    {
      staffExists: (staffId) => staffId === "staff-rn-2",
      getStaffSnapshot: () => ({
        role: "RN",
        isAgency: false
      })
    }
  );

  assert.equal(updated.id, shift.id);
  assert.equal(updated.staffId, "staff-rn-2");
  assert.equal(updated.date, today);
  assert.equal(updated.startTime, "08:00");
  assert.equal(updated.endTime, "18:00");
  assert.equal(updated.role, "RN");
  assert.equal(updated.minutes, 600);
});

test("deletes an existing shift", () => {
  const shift = listShifts()[0];
  const deleted = deleteShift(shift.id);

  assert.equal(deleted.id, shift.id);
  assert.equal(listShifts().some((entry) => entry.id === shift.id), false);
});

test("deletes all shifts linked to a staff member", () => {
  const staffId = "staff-rn-1";
  const initialCount = listShifts().filter((shift) => shift.staffId === staffId).length;

  const removedCount = deleteShiftsByStaffId(staffId);
  const remainingCount = listShifts().filter((shift) => shift.staffId === staffId).length;

  assert.equal(removedCount, initialCount);
  assert.equal(remainingCount, 0);
});

test("validates shift input", () => {
  const today = getTodayDateString();

  assert.throws(() => {
    createShift(
      {
        staffId: "",
        date: today,
        startTime: "07:00",
        endTime: "15:00"
      },
      {
        staffExists: () => true,
        getStaffSnapshot: () => ({
          role: "RN",
          isAgency: false
        })
      }
    );
  }, /staffId is required\./);

  assert.throws(() => {
    createShift(
      {
        staffId: "missing-staff",
        date: today,
        startTime: "07:00",
        endTime: "15:00"
      },
      {
        staffExists: () => false
      }
    );
  }, /staffId must reference an existing staff member\./);

  assert.throws(() => {
    createShift(
      {
        staffId: "staff-rn-1",
        date: "2026-4-6",
        startTime: "07:00",
        endTime: "15:00"
      },
      {
        staffExists: () => true,
        getStaffSnapshot: () => ({
          role: "RN",
          isAgency: false
        })
      }
    );
  }, /date must be in YYYY-MM-DD format\./);

  assert.throws(() => {
    createShift(
      {
        staffId: "staff-rn-1",
        date: today,
        startTime: "07:00",
        endTime: "07:00"
      },
      {
        staffExists: () => true,
        getStaffSnapshot: () => ({
          role: "RN",
          isAgency: false
        })
      }
    );
  }, /endTime must be later than startTime\./);
});

test("validates shift update and delete input", () => {
  assert.throws(() => {
    updateShift("");
  }, /shiftId is required\./);

  assert.throws(() => {
    updateShift("missing-shift");
  }, /shiftId must reference an existing shift\./);

  const shift = listShifts()[0];
  assert.throws(() => {
    updateShift(
      shift.id,
      {
        staffId: "missing-staff"
      },
      {
        staffExists: () => false
      }
    );
  }, /staffId must reference an existing staff member\./);

  assert.throws(() => {
    deleteShift("missing-shift");
  }, /shiftId must reference an existing shift\./);
});
