const { CARE_ROLES } = require("../../../../../shared/care-calculations");
const { getDateByOffset, getTodayDateString, requireValidDate } = require("../../utils/schedule");

const VALID_ROLES = new Set(Object.values(CARE_ROLES));
const STAFF_EXPIRY_FIELDS = Object.freeze([
  "policeCheckExpiry",
  "visaExpiry",
  "ahpraExpiry",
  "firstAidExpiry",
  "manualHandlingExpiry",
  "infectionControlExpiry"
]);

const INITIAL_STAFF_BLUEPRINT = Object.freeze([
  Object.freeze({
    id: "staff-rn-1",
    name: "Olivia Turner",
    role: "RN",
    isAgency: false,
    phone: "+61 411 732 145"
  }),
  Object.freeze({
    id: "staff-rn-2",
    name: "James O'Connor",
    role: "RN",
    isAgency: false,
    phone: "+61 413 580 922"
  }),
  Object.freeze({
    id: "staff-rn-3",
    name: "Priya Nair",
    role: "RN",
    isAgency: true,
    phone: "+61 415 209 488"
  }),
  Object.freeze({
    id: "staff-rn-4",
    name: "Lachlan Price",
    role: "RN",
    isAgency: true,
    phone: "+61 419 774 360"
  }),
  Object.freeze({
    id: "staff-en-1",
    name: "Chloe Martin",
    role: "EN",
    isAgency: false,
    phone: "+61 422 617 403"
  }),
  Object.freeze({
    id: "staff-en-2",
    name: "Ethan Wong",
    role: "EN",
    isAgency: false,
    phone: "+61 424 995 017"
  }),
  Object.freeze({
    id: "staff-en-3",
    name: "Sara Ibrahim",
    role: "EN",
    isAgency: true,
    phone: "+61 426 430 255"
  }),
  Object.freeze({
    id: "staff-en-4",
    name: "Noah Campbell",
    role: "EN",
    isAgency: false,
    phone: "+61 428 176 749"
  }),
  Object.freeze({
    id: "staff-pcw-1",
    name: "Mia Singh",
    role: "PCW",
    isAgency: false,
    phone: "+61 431 242 880"
  }),
  Object.freeze({
    id: "staff-pcw-2",
    name: "Lucas Brown",
    role: "PCW",
    isAgency: false,
    phone: "+61 433 609 191"
  }),
  Object.freeze({
    id: "staff-pcw-3",
    name: "Grace Chen",
    role: "PCW",
    isAgency: false,
    phone: "+61 435 150 762"
  }),
  Object.freeze({
    id: "staff-pcw-4",
    name: "Dylan Murphy",
    role: "PCW",
    isAgency: true,
    phone: "+61 436 504 977"
  }),
  Object.freeze({
    id: "staff-pcw-5",
    name: "Zoe Wilson",
    role: "PCW",
    isAgency: false,
    phone: "+61 437 928 516"
  }),
  Object.freeze({
    id: "staff-pcw-6",
    name: "Harry Nguyen",
    role: "PCW",
    isAgency: false,
    phone: "+61 439 481 203"
  }),
  Object.freeze({
    id: "staff-pcw-7",
    name: "Anika Rao",
    role: "PCW",
    isAgency: false,
    phone: "+61 447 603 859"
  }),
  Object.freeze({
    id: "staff-pcw-8",
    name: "Caleb White",
    role: "PCW",
    isAgency: true,
    phone: "+61 449 172 634"
  })
]);

const INITIAL_EXPIRY_OFFSETS = Object.freeze({
  "staff-rn-1": {
    policeCheckExpiry: 180,
    visaExpiry: null,
    ahpraExpiry: 140,
    firstAidExpiry: 160,
    manualHandlingExpiry: 145,
    infectionControlExpiry: 200
  },
  "staff-rn-2": {
    policeCheckExpiry: 170,
    visaExpiry: null,
    ahpraExpiry: 5,
    firstAidExpiry: 150,
    manualHandlingExpiry: 140,
    infectionControlExpiry: 180
  },
  "staff-rn-3": {
    policeCheckExpiry: 150,
    visaExpiry: 160,
    ahpraExpiry: 170,
    firstAidExpiry: 180,
    manualHandlingExpiry: 140,
    infectionControlExpiry: 155
  },
  "staff-rn-4": {
    policeCheckExpiry: 165,
    visaExpiry: 175,
    ahpraExpiry: 185,
    firstAidExpiry: 150,
    manualHandlingExpiry: 160,
    infectionControlExpiry: 170
  },
  "staff-en-1": {
    policeCheckExpiry: 140,
    visaExpiry: null,
    ahpraExpiry: 160,
    firstAidExpiry: 30,
    manualHandlingExpiry: 175,
    infectionControlExpiry: 125
  },
  "staff-en-2": {
    policeCheckExpiry: 150,
    visaExpiry: null,
    ahpraExpiry: 170,
    firstAidExpiry: 155,
    manualHandlingExpiry: 165,
    infectionControlExpiry: 240
  },
  "staff-en-3": {
    policeCheckExpiry: 150,
    visaExpiry: 170,
    ahpraExpiry: 180,
    firstAidExpiry: 165,
    manualHandlingExpiry: 155,
    infectionControlExpiry: 190
  },
  "staff-en-4": {
    policeCheckExpiry: 205,
    visaExpiry: null,
    ahpraExpiry: 180,
    firstAidExpiry: 122,
    manualHandlingExpiry: 147,
    infectionControlExpiry: 189
  },
  "staff-pcw-1": {
    policeCheckExpiry: 175,
    visaExpiry: null,
    ahpraExpiry: null,
    firstAidExpiry: 154,
    manualHandlingExpiry: 102,
    infectionControlExpiry: 144
  },
  "staff-pcw-2": {
    policeCheckExpiry: 148,
    visaExpiry: null,
    ahpraExpiry: null,
    firstAidExpiry: 131,
    manualHandlingExpiry: 107,
    infectionControlExpiry: 170
  },
  "staff-pcw-3": {
    policeCheckExpiry: 130,
    visaExpiry: 160,
    ahpraExpiry: null,
    firstAidExpiry: 150,
    manualHandlingExpiry: 140,
    infectionControlExpiry: 6
  },
  "staff-pcw-4": {
    policeCheckExpiry: 160,
    visaExpiry: 170,
    ahpraExpiry: null,
    firstAidExpiry: 168,
    manualHandlingExpiry: 130,
    infectionControlExpiry: 195
  },
  "staff-pcw-5": {
    policeCheckExpiry: 220,
    visaExpiry: null,
    ahpraExpiry: null,
    firstAidExpiry: 182,
    manualHandlingExpiry: 160,
    infectionControlExpiry: 128
  },
  "staff-pcw-6": {
    policeCheckExpiry: 193,
    visaExpiry: null,
    ahpraExpiry: null,
    firstAidExpiry: 143,
    manualHandlingExpiry: 136,
    infectionControlExpiry: 161
  },
  "staff-pcw-7": {
    policeCheckExpiry: 170,
    visaExpiry: 180,
    ahpraExpiry: null,
    firstAidExpiry: 140,
    manualHandlingExpiry: 119,
    infectionControlExpiry: 183
  },
  "staff-pcw-8": {
    policeCheckExpiry: 152,
    visaExpiry: null,
    ahpraExpiry: null,
    firstAidExpiry: 157,
    manualHandlingExpiry: 145,
    infectionControlExpiry: 155
  }
});

function normalizeRole(role) {
  return String(role || "")
    .trim()
    .toUpperCase();
}

function normalizeOptionalString(value) {
  return String(value || "").trim();
}

function hasOwnProperty(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function toOptionalExpiryDate(value, fieldName) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = normalizeOptionalString(value);
  if (!normalized) {
    return null;
  }

  return requireValidDate(normalized, fieldName);
}

function mapExpiryOffsetsToDates(staffId, baseDate) {
  const expiryOffsets = INITIAL_EXPIRY_OFFSETS[staffId] || {};

  return STAFF_EXPIRY_FIELDS.reduce((expiries, fieldName) => {
    const offset = expiryOffsets[fieldName];
    expiries[fieldName] =
      typeof offset === "number" ? getDateByOffset(baseDate, offset) : offset === null ? null : null;
    return expiries;
  }, {});
}

function createInitialStaff(referenceDate = new Date()) {
  const baseDate = getTodayDateString(referenceDate);

  return INITIAL_STAFF_BLUEPRINT.map((staffMember) => ({
    ...staffMember,
    isActive: true,
    ...mapExpiryOffsetsToDates(staffMember.id, baseDate)
  }));
}

let staffRecords = createInitialStaff();
let staffSequence = staffRecords.length + 1;

function findStaffIndexById(staffId) {
  const normalizedStaffId = normalizeOptionalString(staffId);
  if (!normalizedStaffId) {
    throw new Error("staffId is required.");
  }

  const staffIndex = staffRecords.findIndex((staffMember) => staffMember.id === normalizedStaffId);
  if (staffIndex === -1) {
    throw new Error("staffId must reference an existing staff member.");
  }

  return staffIndex;
}

function createStaffId() {
  const id = `staff-${staffSequence}`;
  staffSequence += 1;
  return id;
}

function cloneStaffMember(staffMember) {
  return {
    ...staffMember
  };
}

function listStaff() {
  return staffRecords.map(cloneStaffMember);
}

function getStaffById(staffId) {
  const normalizedStaffId = normalizeOptionalString(staffId);
  if (!normalizedStaffId) {
    return null;
  }

  const staffMember = staffRecords.find((entry) => entry.id === normalizedStaffId);
  return staffMember ? cloneStaffMember(staffMember) : null;
}

function hasStaffId(staffId) {
  return Boolean(getStaffById(staffId));
}

function isStaffActive(staffId) {
  const staffMember = getStaffById(staffId);
  return staffMember ? Boolean(staffMember.isActive) : false;
}

function applyExpiryFields(targetStaffMember, input) {
  STAFF_EXPIRY_FIELDS.forEach((fieldName) => {
    if (!hasOwnProperty(input, fieldName)) {
      return;
    }

    targetStaffMember[fieldName] = toOptionalExpiryDate(input[fieldName], fieldName);
  });
}

function createStaff(input = {}) {
  const name = normalizeOptionalString(input.name);
  if (!name) {
    throw new Error("staff name is required.");
  }

  const role = normalizeRole(input.role);
  if (!VALID_ROLES.has(role)) {
    throw new Error("role must be RN, EN, or PCW.");
  }

  const staffMember = {
    id: createStaffId(),
    name,
    role,
    isAgency: Boolean(input.isAgency),
    isActive: hasOwnProperty(input, "isActive") ? Boolean(input.isActive) : true,
    phone: normalizeOptionalString(input.phone),
    policeCheckExpiry: null,
    visaExpiry: null,
    ahpraExpiry: null,
    firstAidExpiry: null,
    manualHandlingExpiry: null,
    infectionControlExpiry: null
  };

  applyExpiryFields(staffMember, input);

  staffRecords.push(staffMember);
  return cloneStaffMember(staffMember);
}

function updateStaff(staffId, input = {}) {
  const staffIndex = findStaffIndexById(staffId);
  const nextStaffMember = cloneStaffMember(staffRecords[staffIndex]);

  if (hasOwnProperty(input, "name")) {
    const name = normalizeOptionalString(input.name);
    if (!name) {
      throw new Error("staff name is required.");
    }

    nextStaffMember.name = name;
  }

  if (hasOwnProperty(input, "role")) {
    const role = normalizeRole(input.role);
    if (!VALID_ROLES.has(role)) {
      throw new Error("role must be RN, EN, or PCW.");
    }

    nextStaffMember.role = role;
  }

  if (hasOwnProperty(input, "isAgency")) {
    nextStaffMember.isAgency = Boolean(input.isAgency);
  }

  if (hasOwnProperty(input, "isActive")) {
    nextStaffMember.isActive = Boolean(input.isActive);
  }

  if (hasOwnProperty(input, "phone")) {
    nextStaffMember.phone = normalizeOptionalString(input.phone);
  }

  applyExpiryFields(nextStaffMember, input);

  staffRecords[staffIndex] = nextStaffMember;
  return cloneStaffMember(nextStaffMember);
}

function deleteStaff(staffId, options = {}) {
  const staffIndex = findStaffIndexById(staffId);
  const [removedStaffMember] = staffRecords.splice(staffIndex, 1);

  let removedShiftCount = 0;
  if (typeof options.removeShiftsByStaffId === "function") {
    removedShiftCount = Number(options.removeShiftsByStaffId(removedStaffMember.id)) || 0;
  }

  return {
    staff: cloneStaffMember(removedStaffMember),
    removedShiftCount
  };
}

function resetStaffDataForTests(referenceDate = new Date()) {
  staffRecords = createInitialStaff(referenceDate);
  staffSequence = staffRecords.length + 1;
}

module.exports = {
  STAFF_EXPIRY_FIELDS,
  listStaff,
  getStaffById,
  hasStaffId,
  isStaffActive,
  createStaff,
  updateStaff,
  deleteStaff,
  resetStaffDataForTests
};
