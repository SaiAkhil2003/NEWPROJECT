export function formatShiftWindow(shift) {
  if (!shift?.startTime || !shift?.endTime) {
    return "";
  }

  const durationMinutes = Number(shift.minutes);
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return `${shift.startTime} - ${shift.endTime}`;
  }

  return `${shift.startTime} - ${shift.endTime} (${Math.round(durationMinutes)} min)`;
}

export function buildTemplateApplyMessage(result) {
  if (!result) {
    return "";
  }

  const parts = [`Applied ${result.appliedCount || 0} shifts.`];

  if (result.skippedDuplicateCount) {
    parts.push(`Skipped ${result.skippedDuplicateCount} duplicates.`);
  }

  if (result.skippedInactiveStaffCount) {
    parts.push(`Skipped ${result.skippedInactiveStaffCount} inactive staff assignments.`);
  }

  if (result.skippedMissingStaffCount) {
    parts.push(`Skipped ${result.skippedMissingStaffCount} missing staff assignments.`);
  }

  return parts.join(" ");
}

export function buildTemplatePreviewMessage(preview) {
  if (!preview) {
    return "";
  }

  const parts = [`${preview.appliedCount || 0} of ${preview.totalTemplateShiftCount || 0} shifts ready.`];

  if (preview.skippedDuplicateCount) {
    parts.push(`${preview.skippedDuplicateCount} duplicates.`);
  }

  if (preview.skippedInactiveStaffCount) {
    parts.push(`${preview.skippedInactiveStaffCount} inactive.`);
  }

  if (preview.skippedMissingStaffCount) {
    parts.push(`${preview.skippedMissingStaffCount} missing staff.`);
  }

  return parts.join(" ");
}

export function getExpiryFilterOptions() {
  return [
    { value: "all", label: "All qualifications" },
    { value: "expiringSoon", label: "Expiring soon" },
    { value: "expired", label: "Expired" }
  ];
}

export function summarizeRnCoverageWeek(coverage) {
  const days = Array.isArray(coverage?.sevenDaySummary?.days) ? coverage.sevenDaySummary.days : [];
  const fullCoverageDays = days.filter((day) => day?.hasFullCoverage).length;
  const daysWithGaps = Math.max(0, days.length - fullCoverageDays);
  const worstGap = coverage?.sevenDaySummary?.worstGap || null;

  return {
    fullCoverageDays,
    daysWithGaps,
    worstGapLabel: worstGap
      ? `${worstGap.date} - ${worstGap.rangeLabel || `${worstGap.startTime} to ${worstGap.endTime}`} (${worstGap.durationHours}h)`
      : "No RN gaps this week"
  };
}
