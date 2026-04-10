const { CARE_ROLES } = require("../../../../../shared/care-calculations");
const { getStaffById } = require("../staff/service");
const {
  addMinutesToTime,
  getDateByOffset,
  getShiftDurationMinutes,
  getTodayDateString,
  requireValidDate,
  requireValidTime,
  resolveDateOrToday
} = require("../../utils/schedule");

const VALID_ROLES = new Set(Object.values(CARE_ROLES));
const SEEDED_ROLE_START_TIMES = Object.freeze({
  RN: ["06:00", "07:00", "19:00", "21:00"],
  EN: ["06:30", "07:30", "13:00", "14:00"],
  PCW: ["07:00", "08:00", "13:30", "15:00", "22:00"]
});

function hasOwnProperty(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function normalizeRole(role) {
  return String(role || "")
    .trim()
    .toUpperCase();
}

function normalizeOptionalString(value) {
  return String(value || "").trim();
}

function resolveShiftDate(date, referenceDate = new Date()) {
  return resolveDateOrToday(date, referenceDate);
}

function resolveShiftDateInput(input = {}, referenceDate = new Date()) {
  return resolveShiftDate(input.shiftDate ?? input.date, referenceDate);
}

function resolveShiftRole(inputRole, staffSnapshotRole) {
  const normalizedRole = normalizeRole(inputRole || staffSnapshotRole);
  if (!VALID_ROLES.has(normalizedRole)) {
    throw new Error("role must be RN, EN, or PCW.");
  }

  return normalizedRole;
}

function resolveShiftIsAgency(input = {}, staffSnapshot = null) {
  if (hasOwnProperty(input, "isAgency")) {
    return Boolean(input.isAgency);
  }

  return Boolean(staffSnapshot?.isAgency);
}

function buildShiftRecord({
  id,
  staffId,
  shiftDate,
  startTime,
  endTime,
  role,
  isAgency
}) {
  const normalizedStartTime = requireValidTime(startTime, "startTime");
  const normalizedEndTime = requireValidTime(endTime, "endTime");

  return {
    id,
    staffId,
    shiftDate,
    startTime: normalizedStartTime,
    endTime: normalizedEndTime,
    role: resolveShiftRole(role),
    isAgency: Boolean(isAgency),
    minutes: getShiftDurationMinutes(normalizedStartTime, normalizedEndTime)
  };
}

function cloneShiftRecord(shift) {
  return {
    ...shift,
    date: shift.shiftDate,
    shiftDate: shift.shiftDate
  };
}

function getSeededStartTime(role, roleCounters) {
  const starts = SEEDED_ROLE_START_TIMES[role] || ["08:00"];
  const currentCount = roleCounters[role] || 0;
  roleCounters[role] = currentCount + 1;
  return starts[currentCount % starts.length];
}

function createInitialShifts(referenceDate = new Date()) {
  const daySchedules = [
    {
      offset: 2,
      assignments: [
        { staffId: "staff-rn-2", startTime: "00:00", endTime: "10:00" },
        { staffId: "staff-rn-3", startTime: "08:00", endTime: "18:00" },
        { staffId: "staff-rn-4", startTime: "16:00", endTime: "00:00" },
        ["staff-en-1", 720],
        ["staff-en-2", 720],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-5", 900]
      ]
    },
    {
      offset: 1,
      assignments: [
        { staffId: "staff-rn-1", startTime: "00:00", endTime: "10:00" },
        { staffId: "staff-rn-3", startTime: "08:00", endTime: "18:00" },
        { staffId: "staff-rn-4", startTime: "16:00", endTime: "00:00" },
        ["staff-en-1", 720],
        ["staff-en-4", 720],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-5", 900],
        ["staff-pcw-6", 900]
      ]
    },
    {
      offset: 0,
      assignments: [
        ["staff-rn-1", 900],
        ["staff-rn-2", 900],
        ["staff-en-1", 900],
        ["staff-en-2", 900],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900]
      ]
    },
    {
      offset: -1,
      assignments: [
        ["staff-rn-1", 480],
        ["staff-rn-2", 480],
        ["staff-rn-3", 480],
        ["staff-en-1", 900],
        ["staff-en-2", 900],
        ["staff-en-3", 900],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-5", 900]
      ]
    },
    { offset: -2, assignments: [["staff-pcw-1", 240]] },
    {
      offset: -3,
      assignments: [
        { staffId: "staff-rn-1", startTime: "00:00", endTime: "10:00" },
        { staffId: "staff-rn-2", startTime: "08:00", endTime: "18:00" },
        { staffId: "staff-rn-4", startTime: "16:00", endTime: "00:00" },
        ["staff-en-2", 720],
        ["staff-en-3", 720],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-7", 900]
      ]
    },
    {
      offset: -4,
      assignments: [
        { staffId: "staff-rn-1", startTime: "00:00", endTime: "10:00" },
        { staffId: "staff-rn-2", startTime: "08:00", endTime: "18:00" },
        { staffId: "staff-rn-3", startTime: "16:00", endTime: "00:00" },
        ["staff-en-1", 720],
        ["staff-en-2", 720],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-5", 900]
      ]
    },
    {
      offset: -5,
      assignments: [
        ["staff-rn-1", 600],
        ["staff-rn-2", 600],
        ["staff-rn-4", 600],
        ["staff-en-1", 900],
        ["staff-en-2", 900],
        ["staff-en-4", 900],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-5", 900]
      ]
    },
    {
      offset: -6,
      assignments: [
        ["staff-rn-2", 660],
        ["staff-rn-3", 660],
        ["staff-rn-4", 660],
        ["staff-en-1", 660],
        ["staff-en-2", 660],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-5", 900]
      ]
    },
    {
      offset: -7,
      assignments: [
        ["staff-rn-1", 720],
        ["staff-rn-2", 720],
        ["staff-en-1", 720],
        ["staff-en-2", 720],
        ["staff-pcw-1", 900],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-4", 900]
      ]
    },
    {
      offset: -8,
      assignments: [
        ["staff-rn-1", 720],
        ["staff-rn-3", 720],
        ["staff-en-2", 840],
        ["staff-en-3", 840],
        ["staff-pcw-2", 900],
        ["staff-pcw-3", 900],
        ["staff-pcw-5", 900],
        ["staff-pcw-7", 900]
      ]
    },
    {
      offset: -9,
      assignments: [
        ["staff-rn-2", 780],
        ["staff-rn-4", 780],
        ["staff-en-1", 840],
        ["staff-en-4", 840],
        ["staff-pcw-1", 900],
        ["staff-pcw-4", 900],
        ["staff-pcw-5", 900],
        ["staff-pcw-6", 900]
      ]
    },
    {
      offset: -10,
      assignments: [
        ["staff-rn-1", 480],
        ["staff-en-1", 480],
        ["staff-pcw-1", 480],
        ["staff-pcw-2", 480]
      ]
    },
    {
      offset: -11,
      assignments: [
        ["staff-rn-3", 480],
        ["staff-rn-4", 480],
        ["staff-pcw-3", 480]
      ]
    },
    { offset: -12, assignments: [["staff-rn-1", 360], ["staff-pcw-7", 360]] },
    { offset: -13, assignments: [["staff-pcw-2", 360], ["staff-pcw-3", 360]] }
  ];

  const shifts = [];
  let sequence = 1;

  function addShift(dayOffset, assignment, roleCounters) {
    const isExplicitShift = !Array.isArray(assignment);
    const staffId = isExplicitShift ? assignment.staffId : assignment[0];
    const minutes = isExplicitShift ? null : assignment[1];
    const staffSnapshot = getStaffById(staffId);
    const shiftDate = getDateByOffset(getTodayDateString(referenceDate), dayOffset);
    const role = resolveShiftRole(staffSnapshot?.role || inferRoleFromStaffId(staffId));
    const startTime = isExplicitShift
      ? assignment.startTime
      : getSeededStartTime(role, roleCounters);
    const endTime = isExplicitShift ? assignment.endTime : addMinutesToTime(startTime, minutes);

    shifts.push(
      buildShiftRecord({
        id: `shift-${sequence}`,
        staffId,
        shiftDate,
        startTime,
        endTime,
        role,
        isAgency: Boolean(staffSnapshot?.isAgency)
      })
    );
    sequence += 1;
  }

  daySchedules.forEach((day) => {
    const roleCounters = {};
    day.assignments.forEach((assignment) => {
      addShift(day.offset, assignment, roleCounters);
    });
  });

  return shifts;
}

function inferRoleFromStaffId(staffId) {
  const normalizedStaffId = normalizeOptionalString(staffId).toLowerCase();
  if (normalizedStaffId.includes("-rn-")) {
    return CARE_ROLES.RN;
  }

  if (normalizedStaffId.includes("-en-")) {
    return CARE_ROLES.EN;
  }

  return CARE_ROLES.PCW;
}

let shiftRecords = createInitialShifts();
let shiftSequence = shiftRecords.length + 1;

function createShiftId() {
  const id = `shift-${shiftSequence}`;
  shiftSequence += 1;
  return id;
}

function listShifts() {
  return shiftRecords.map(cloneShiftRecord);
}

function listShiftsByDate(date, referenceDate = new Date()) {
  const selectedDate = resolveShiftDate(date, referenceDate);

  return shiftRecords
    .filter((shift) => shift.shiftDate === selectedDate)
    .map(cloneShiftRecord);
}

function listShiftsByDateRange(startDate, endDate) {
  const normalizedStartDate = requireValidDate(startDate, "startDate");
  const normalizedEndDate = requireValidDate(endDate, "endDate");
  if (normalizedEndDate < normalizedStartDate) {
    throw new Error("endDate must be on or after startDate.");
  }

  return shiftRecords
    .filter((shift) => shift.shiftDate >= normalizedStartDate && shift.shiftDate <= normalizedEndDate)
    .map(cloneShiftRecord);
}

function createShift(input = {}, options = {}) {
  const staffId = normalizeOptionalString(input.staffId);
  if (!staffId) {
    throw new Error("staffId is required.");
  }

  if (typeof options.staffExists === "function" && !options.staffExists(staffId)) {
    throw new Error("staffId must reference an existing staff member.");
  }

  const staffSnapshot =
    typeof options.getStaffSnapshot === "function" ? options.getStaffSnapshot(staffId) : null;
  const shift = buildShiftRecord({
    id: createShiftId(),
    staffId,
    shiftDate: resolveShiftDateInput(input),
    startTime: requireValidTime(input.startTime, "startTime"),
    endTime: requireValidTime(input.endTime, "endTime"),
    role: resolveShiftRole(input.role, staffSnapshot?.role),
    isAgency: resolveShiftIsAgency(input, staffSnapshot)
  });

  shiftRecords.push(shift);
  return cloneShiftRecord(shift);
}

function findShiftIndexById(shiftId) {
  const normalizedShiftId = String(shiftId || "").trim();
  if (!normalizedShiftId) {
    throw new Error("shiftId is required.");
  }

  const shiftIndex = shiftRecords.findIndex((shift) => shift.id === normalizedShiftId);
  if (shiftIndex === -1) {
    throw new Error("shiftId must reference an existing shift.");
  }

  return shiftIndex;
}

function updateShift(shiftId, input = {}, options = {}) {
  const shiftIndex = findShiftIndexById(shiftId);
  const nextShift = cloneShiftRecord(shiftRecords[shiftIndex]);
  let nextStaffSnapshot = null;

  if (hasOwnProperty(input, "staffId")) {
    const staffId = normalizeOptionalString(input.staffId);
    if (!staffId) {
      throw new Error("staffId is required.");
    }

    if (typeof options.staffExists === "function" && !options.staffExists(staffId)) {
      throw new Error("staffId must reference an existing staff member.");
    }

    nextShift.staffId = staffId;
    nextStaffSnapshot =
      typeof options.getStaffSnapshot === "function" ? options.getStaffSnapshot(staffId) : null;
  }

  if (hasOwnProperty(input, "shiftDate") || hasOwnProperty(input, "date")) {
    nextShift.shiftDate = requireValidDate(input.shiftDate ?? input.date, "date");
  }

  if (hasOwnProperty(input, "startTime")) {
    nextShift.startTime = requireValidTime(input.startTime, "startTime");
  }

  if (hasOwnProperty(input, "endTime")) {
    nextShift.endTime = requireValidTime(input.endTime, "endTime");
  }

  if (hasOwnProperty(input, "role")) {
    nextShift.role = resolveShiftRole(input.role);
  } else if (nextStaffSnapshot) {
    nextShift.role = resolveShiftRole(nextStaffSnapshot.role);
  }

  if (hasOwnProperty(input, "isAgency")) {
    nextShift.isAgency = Boolean(input.isAgency);
  } else if (nextStaffSnapshot) {
    nextShift.isAgency = Boolean(nextStaffSnapshot.isAgency);
  }

  shiftRecords[shiftIndex] = buildShiftRecord({
    id: nextShift.id,
    staffId: nextShift.staffId,
    shiftDate: nextShift.shiftDate,
    startTime: nextShift.startTime,
    endTime: nextShift.endTime,
    role: nextShift.role,
    isAgency: nextShift.isAgency
  });
  return cloneShiftRecord(shiftRecords[shiftIndex]);
}

function deleteShift(shiftId) {
  const shiftIndex = findShiftIndexById(shiftId);
  const [removedShift] = shiftRecords.splice(shiftIndex, 1);
  return cloneShiftRecord(removedShift);
}

function deleteShiftsByStaffId(staffId) {
  const normalizedStaffId = normalizeOptionalString(staffId);
  if (!normalizedStaffId) {
    return 0;
  }

  const initialCount = shiftRecords.length;
  shiftRecords = shiftRecords.filter((shift) => shift.staffId !== normalizedStaffId);
  return initialCount - shiftRecords.length;
}

function resetShiftDataForTests(referenceDate = new Date()) {
  shiftRecords = createInitialShifts(referenceDate);
  shiftSequence = shiftRecords.length + 1;
}

module.exports = {
  getTodayDateString,
  resolveShiftDate,
  listShifts,
  listShiftsByDate,
  listShiftsByDateRange,
  createShift,
  updateShift,
  deleteShift,
  deleteShiftsByStaffId,
  resetShiftDataForTests
};
