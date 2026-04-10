const { CARE_ROLES, calculateDailyCompliance } = require("../../../../../shared/care-calculations");

const { getFacility } = require("../facilities/service");
const { listShifts } = require("../shifts/service");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const PDF_MAX_LINE_LENGTH = 90;
const PDF_LINES_PER_PAGE = 48;

function isValidDateString(dateString) {
  if (!DATE_PATTERN.test(dateString)) {
    return false;
  }

  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  const candidate = new Date(Date.UTC(year, month - 1, day));

  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() + 1 === month &&
    candidate.getUTCDate() === day
  );
}

function normalizeRequiredDate(value, fieldName) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    throw new Error(`${fieldName} is required.`);
  }

  if (!isValidDateString(normalized)) {
    throw new Error(`${fieldName} must be YYYY-MM-DD.`);
  }

  return normalized;
}

function toUtcTimestamp(dateString) {
  const [year, month, day] = dateString.split("-").map((part) => Number(part));
  return Date.UTC(year, month - 1, day);
}

function getDateByOffset(dateString, dayOffset) {
  const timestamp = toUtcTimestamp(dateString) + dayOffset * MILLISECONDS_PER_DAY;
  const date = new Date(timestamp);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function listDatesInRange(startDate, endDate) {
  const dayCount =
    Math.floor((toUtcTimestamp(endDate) - toUtcTimestamp(startDate)) / MILLISECONDS_PER_DAY) + 1;

  return Array.from({ length: dayCount }, (_, dayIndex) => getDateByOffset(startDate, dayIndex));
}

function toNonNegativeNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    return 0;
  }

  return number;
}

function roundOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function validateReportDateRange(input = {}) {
  const startDate = normalizeRequiredDate(input.startDate, "startDate");
  const endDate = normalizeRequiredDate(input.endDate, "endDate");

  if (endDate < startDate) {
    throw new Error("endDate must be on or after startDate.");
  }

  return {
    startDate,
    endDate
  };
}

function getNormalizedRangeShifts({ startDate, endDate }) {
  return listShifts().reduce((normalizedShifts, shift) => {
    if (shift.shiftDate < startDate || shift.shiftDate > endDate) {
      return normalizedShifts;
    }

    normalizedShifts.push({
      date: shift.shiftDate,
      role: shift.role,
      isAgency: Boolean(shift.isAgency),
      minutes: toNonNegativeNumber(shift.minutes)
    });

    return normalizedShifts;
  }, []);
}

function groupShiftsByDate(normalizedShifts) {
  return normalizedShifts.reduce((shiftsByDate, shift) => {
    if (!shiftsByDate.has(shift.date)) {
      shiftsByDate.set(shift.date, []);
    }

    shiftsByDate.get(shift.date).push({
      role: shift.role,
      isAgency: shift.isAgency,
      minutes: shift.minutes
    });

    return shiftsByDate;
  }, new Map());
}

function getStaffTypeBreakdown(normalizedShifts) {
  return normalizedShifts.reduce(
    (breakdown, shift) => {
      const role = String(shift.role || "").toUpperCase();
      const minutes = toNonNegativeNumber(shift.minutes);

      if (role === CARE_ROLES.RN) {
        breakdown.RN += minutes;
      }

      if (role === CARE_ROLES.EN) {
        breakdown.EN += minutes;
      }

      if (role === CARE_ROLES.PCW) {
        breakdown.PCW += minutes;
      }

      if (
        Boolean(shift.isAgency) &&
        (role === CARE_ROLES.RN || role === CARE_ROLES.EN || role === CARE_ROLES.PCW)
      ) {
        breakdown.Agency += minutes;
      }

      return breakdown;
    },
    {
      RN: 0,
      EN: 0,
      PCW: 0,
      Agency: 0
    }
  );
}

function buildPdfReportData(input = {}, options = {}) {
  const { startDate, endDate } = validateReportDateRange(input);
  const now = options.now instanceof Date ? new Date(options.now.getTime()) : new Date();

  const facility = getFacility();
  const normalizedRangeShifts = getNormalizedRangeShifts({ startDate, endDate });
  const shiftsByDate = groupShiftsByDate(normalizedRangeShifts);

  const dailyBreakdown = listDatesInRange(startDate, endDate).map((date) => {
    const dailyResult = calculateDailyCompliance({
      residentCount: facility.residentCount,
      shifts: shiftsByDate.get(date) || []
    });

    const dayMet = dailyResult.compliance.ratio >= 1 && dailyResult.compliance.rnRatio >= 1;

    return {
      date,
      totalMinutes: dailyResult.minutes.totalCareMinutes,
      targetMinutes: dailyResult.targets.dailyTotalTarget,
      rnMinutes: dailyResult.minutes.rnMinutes,
      rnMinimum: dailyResult.targets.rnMinimum,
      status: dayMet ? "MET" : "NOT_MET"
    };
  });

  const totalMinutes = dailyBreakdown.reduce((sum, day) => sum + day.totalMinutes, 0);
  const totalTargetMinutes = dailyBreakdown.reduce((sum, day) => sum + day.targetMinutes, 0);
  const totalRnMinutes = dailyBreakdown.reduce((sum, day) => sum + day.rnMinutes, 0);
  const totalRnMinimum = dailyBreakdown.reduce((sum, day) => sum + day.rnMinimum, 0);

  const compliancePercentage =
    totalTargetMinutes === 0 ? 100 : (totalMinutes / totalTargetMinutes) * 100;
  const rnCoveragePercentage = totalRnMinimum === 0 ? 100 : (totalRnMinutes / totalRnMinimum) * 100;

  const complianceResult =
    totalMinutes >= totalTargetMinutes && totalRnMinutes >= totalRnMinimum ? "MET" : "NOT_MET";

  const staffTypeBreakdown = getStaffTypeBreakdown(normalizedRangeShifts);
  const permanentMinutes = Math.max(
    0,
    staffTypeBreakdown.RN + staffTypeBreakdown.EN + staffTypeBreakdown.PCW - staffTypeBreakdown.Agency
  );
  const careMinutesForSplit = permanentMinutes + staffTypeBreakdown.Agency;

  const agencyPercentage =
    careMinutesForSplit === 0 ? 0 : (staffTypeBreakdown.Agency / careMinutesForSplit) * 100;
  const permanentPercentage =
    careMinutesForSplit === 0 ? 0 : (permanentMinutes / careMinutesForSplit) * 100;

  return {
    facilityName: facility.name,
    residentCount: facility.residentCount,
    startDate,
    endDate,
    generatedAt: now.toISOString(),
    complianceResult,
    summary: {
      totalMinutes,
      totalTargetMinutes,
      compliancePercentage,
      rnMinutes: totalRnMinutes,
      rnMinimum: totalRnMinimum,
      rnCoveragePercentage
    },
    dailyBreakdown,
    staffTypeBreakdown,
    agencyPermanentSplit: {
      agencyPercentage,
      permanentPercentage,
      agencyMinutes: staffTypeBreakdown.Agency,
      permanentMinutes
    }
  };
}

function formatMinutes(value) {
  return `${Math.round(toNonNegativeNumber(value)).toLocaleString()} min`;
}

function formatPercentage(value) {
  return `${roundOneDecimal(toNonNegativeNumber(value)).toFixed(1)}%`;
}

function formatDateTime(value) {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return "-";
  }

  return new Date(timestamp).toLocaleString();
}

function wrapText(text, maxLength = PDF_MAX_LINE_LENGTH) {
  const normalizedText = String(text || "").trim();
  if (!normalizedText) {
    return [""];
  }

  const words = normalizedText.split(/\s+/);
  const lines = [];
  let currentLine = "";

  words.forEach((word) => {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (candidate.length <= maxLength) {
      currentLine = candidate;
      return;
    }

    if (currentLine) {
      lines.push(currentLine);
    }

    if (word.length > maxLength) {
      let remaining = word;
      while (remaining.length > maxLength) {
        lines.push(remaining.slice(0, maxLength));
        remaining = remaining.slice(maxLength);
      }
      currentLine = remaining;
      return;
    }

    currentLine = word;
  });

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

function buildReportLines(reportData) {
  const lines = [];

  lines.push("Care Minutes Audit Report");
  lines.push(`Facility: ${reportData.facilityName}`);
  lines.push(`Reporting Period: ${reportData.startDate} to ${reportData.endDate}`);
  lines.push(`Generated: ${formatDateTime(reportData.generatedAt)}`);
  lines.push(`Compliance Result: ${reportData.complianceResult === "MET" ? "MET" : "NOT MET"}`);
  lines.push("");

  lines.push("Summary");
  lines.push(`Total Minutes: ${formatMinutes(reportData.summary.totalMinutes)}`);
  lines.push(`Total Target Minutes: ${formatMinutes(reportData.summary.totalTargetMinutes)}`);
  lines.push(`Compliance: ${formatPercentage(reportData.summary.compliancePercentage)}`);
  lines.push(
    `RN Coverage: ${formatMinutes(reportData.summary.rnMinutes)} / ${formatMinutes(reportData.summary.rnMinimum)} (${formatPercentage(reportData.summary.rnCoveragePercentage)})`
  );
  lines.push("");

  lines.push("Daily Breakdown");
  lines.push("Date         Total Minutes  Target Minutes  RN Minutes  RN Minimum  Status");

  reportData.dailyBreakdown.forEach((day) => {
    const statusText = day.status === "MET" ? "MET" : "NOT MET";
    lines.push(
      `${day.date}  ${String(Math.round(day.totalMinutes)).padStart(12)}  ${String(Math.round(day.targetMinutes)).padStart(14)}  ${String(Math.round(day.rnMinutes)).padStart(10)}  ${String(Math.round(day.rnMinimum)).padStart(10)}  ${statusText}`
    );
  });

  lines.push("");
  lines.push("Staff Type Breakdown");
  lines.push(`RN: ${formatMinutes(reportData.staffTypeBreakdown.RN)}`);
  lines.push(`EN: ${formatMinutes(reportData.staffTypeBreakdown.EN)}`);
  lines.push(`PCW: ${formatMinutes(reportData.staffTypeBreakdown.PCW)}`);
  lines.push(`Agency: ${formatMinutes(reportData.staffTypeBreakdown.Agency)}`);
  lines.push(
    `Agency vs Permanent: ${formatPercentage(reportData.agencyPermanentSplit.agencyPercentage)} / ${formatPercentage(reportData.agencyPermanentSplit.permanentPercentage)}`
  );

  return lines.flatMap((line) => wrapText(line));
}

function escapePdfText(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function splitIntoPages(lines, linesPerPage = PDF_LINES_PER_PAGE) {
  const pages = [];

  for (let index = 0; index < lines.length; index += linesPerPage) {
    pages.push(lines.slice(index, index + linesPerPage));
  }

  return pages.length > 0 ? pages : [[""]];
}

function buildPageStream(lines) {
  const commands = ["BT", "/F1 11 Tf", "50 760 Td"];

  lines.forEach((line, index) => {
    if (index > 0) {
      commands.push("0 -14 Td");
    }

    commands.push(`(${escapePdfText(line)}) Tj`);
  });

  commands.push("ET");
  return commands.join("\n");
}

function buildPdfBuffer(lines) {
  const pages = splitIntoPages(lines);
  const pageCount = pages.length;
  const maxObjectNumber = 3 + pageCount * 2;
  const objects = new Array(maxObjectNumber + 1);

  const pageObjectNumbers = Array.from({ length: pageCount }, (_, index) => 4 + index * 2);

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Count ${pageCount} /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  pages.forEach((pageLines, pageIndex) => {
    const pageObjectNumber = 4 + pageIndex * 2;
    const contentObjectNumber = pageObjectNumber + 1;
    const pageStream = buildPageStream(pageLines);
    const pageStreamLength = Buffer.byteLength(pageStream, "utf8");

    objects[pageObjectNumber] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`;
    objects[contentObjectNumber] = `<< /Length ${pageStreamLength} >>\nstream\n${pageStream}\nendstream`;
  });

  let pdf = "%PDF-1.4\n";
  const offsets = new Array(maxObjectNumber + 1).fill(0);

  for (let objectNumber = 1; objectNumber <= maxObjectNumber; objectNumber += 1) {
    offsets[objectNumber] = Buffer.byteLength(pdf, "utf8");
    pdf += `${objectNumber} 0 obj\n${objects[objectNumber]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${maxObjectNumber + 1}\n`;
  pdf += "0000000000 65535 f \n";

  for (let objectNumber = 1; objectNumber <= maxObjectNumber; objectNumber += 1) {
    pdf += `${String(offsets[objectNumber]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${maxObjectNumber + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, "utf8");
}

function buildReportFileName(startDate, endDate) {
  return `audit-report-${startDate}-to-${endDate}.pdf`;
}

function generateAuditPdfReport(input = {}, options = {}) {
  const reportData = buildPdfReportData(input, options);
  const reportLines = buildReportLines(reportData);
  const pdfBuffer = buildPdfBuffer(reportLines);

  return {
    fileName: buildReportFileName(reportData.startDate, reportData.endDate),
    contentType: "application/pdf",
    buffer: pdfBuffer,
    reportData
  };
}

module.exports = {
  validateReportDateRange,
  buildPdfReportData,
  generateAuditPdfReport
};
