const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export const FORECAST_QUARTER_DAY_COUNT = 91;
export const FORECAST_TARGET_MINUTES_PER_RESIDENT_PER_DAY = 215;
export const FORECAST_RED_PENALTY_RATE = 31.64;
export const FORECAST_LOW_DATA_DAY_THRESHOLD = 7;
export const FORECAST_SHIFT_MINUTES = 480;

function parseDateStringToUtcTimestamp(dateString) {
  const normalized = String(dateString || "").trim();
  const [year, month, day] = normalized.split("-").map((part) => Number(part));

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return Number.NaN;
  }

  return Date.UTC(year, month - 1, day);
}

function createUtcDisplayDate(dateString) {
  const timestamp = parseDateStringToUtcTimestamp(dateString);
  if (Number.isNaN(timestamp)) {
    return null;
  }

  return new Date(timestamp + 12 * 60 * 60 * 1000);
}

function formatDateLabel(dateString, options) {
  const date = createUtcDisplayDate(dateString);
  if (!date) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-US", options).format(date);
}

function formatQuarterName(quarterStart) {
  const normalized = String(quarterStart || "").trim();
  const [year, month] = normalized.split("-").map((part) => Number(part));

  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    return "Quarter";
  }

  const quarterNumber = Math.floor((month - 1) / 3) + 1;
  return `Q${quarterNumber} ${year}`;
}

function buildQuarterLabels({ quarterStart, quarterEnd, selectedDate, todayDate }) {
  const quarterName = formatQuarterName(quarterStart);
  const startLabel = formatDateLabel(quarterStart, {
    month: "short",
    day: "numeric"
  });
  const endLabel = formatDateLabel(quarterEnd, {
    month: "short",
    day: "numeric"
  });
  const actualEndLabel = selectedDate === todayDate ? "today" : formatDateLabel(selectedDate, {
    month: "short",
    day: "numeric"
  });

  return {
    quarterName,
    actualRangeLabel: `${quarterName} (${startLabel} - ${actualEndLabel})`,
    projectedRangeLabel: `${quarterName} (${startLabel} - ${endLabel})`,
    quarterCaption: `${quarterName} (${startLabel} - ${endLabel})`
  };
}

function buildLowDataMessage(daysElapsed) {
  if (daysElapsed <= 0) {
    return "No quarter data yet. Projection starts from zero minutes and will move once care minutes are recorded.";
  }

  if (daysElapsed === 1) {
    return "Day 1 estimate only. Projection uses the current pace, but it is too early to rely on the extrapolation.";
  }

  if (daysElapsed < FORECAST_LOW_DATA_DAY_THRESHOLD) {
    return `Early estimate based on ${daysElapsed} days of quarter data. Use the direction, not the exact extrapolation.`;
  }

  return "";
}

function buildStatusMessage(shortfallMinutes) {
  return shortfallMinutes === 0 ? "On track - no penalty projected" : "";
}

function buildProjectedStory({ status, shortfallMinutes, daysRemaining, extraMinutesPerDayNeeded }) {
  if (shortfallMinutes === 0) {
    return "On track - no penalty projected";
  }

  if (daysRemaining <= 0) {
    if (status === "RED") {
      return "Quarter closed below the red threshold.";
    }

    return "Quarter closed above the penalty threshold.";
  }

  if (status === "AMBER") {
    return `Amber pace. Average an extra ${Math.round(extraMinutesPerDayNeeded).toLocaleString()} min/day across the remaining ${daysRemaining} days to fully close the gap.`;
  }

  return `Red pace. Average an extra ${Math.round(extraMinutesPerDayNeeded).toLocaleString()} min/day across the remaining ${daysRemaining} days to recover the gap.`;
}

export function toNonNegativeNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }

  return parsed;
}

export function getInclusiveDayCount(startDate, endDate) {
  const startTimestamp = parseDateStringToUtcTimestamp(startDate);
  const endTimestamp = parseDateStringToUtcTimestamp(endDate);

  if (Number.isNaN(startTimestamp) || Number.isNaN(endTimestamp) || endTimestamp < startTimestamp) {
    return 0;
  }

  return Math.floor((endTimestamp - startTimestamp) / MILLISECONDS_PER_DAY) + 1;
}

export function getForecastStatus(projectedPercentage) {
  const normalizedPercentage = toNonNegativeNumber(projectedPercentage);

  if (normalizedPercentage >= 100) {
    return "GREEN";
  }

  if (normalizedPercentage >= 85) {
    return "AMBER";
  }

  return "RED";
}

export function getProjectedPenalty(shortfallMinutes, status, options = {}) {
  const normalizedShortfallMinutes = toNonNegativeNumber(shortfallMinutes);
  const normalizedStatus = String(status || "").toUpperCase();
  const targetMinutesPerResidentPerDay = toNonNegativeNumber(
    options.minutesPerResidentPerDayTarget || FORECAST_TARGET_MINUTES_PER_RESIDENT_PER_DAY
  );
  const penaltyRate = toNonNegativeNumber(
    options.penaltyRatePerResidentDayShortfall || FORECAST_RED_PENALTY_RATE
  );

  if (
    normalizedShortfallMinutes === 0 ||
    normalizedStatus !== "RED" ||
    targetMinutesPerResidentPerDay === 0 ||
    penaltyRate === 0
  ) {
    return 0;
  }

  return (normalizedShortfallMinutes / targetMinutesPerResidentPerDay) * penaltyRate;
}

export function buildForecastModel(rawForecast, options = {}) {
  if (!rawForecast) {
    return null;
  }

  const residentCount = toNonNegativeNumber(rawForecast.residentCount);
  const totalMinutesSoFar = toNonNegativeNumber(rawForecast.totalMinutesSoFar);
  const daysElapsed = Math.max(
    0,
    Math.round(
      toNonNegativeNumber(
        rawForecast.daysElapsed ??
          getInclusiveDayCount(rawForecast.quarterStart, options.selectedDate || options.todayDate)
      )
    )
  );
  const quarterDayCount = FORECAST_QUARTER_DAY_COUNT;
  const daysRemaining = Math.max(0, quarterDayCount - daysElapsed);
  const minutesPerResidentPerDayTarget = toNonNegativeNumber(
    rawForecast.minutesPerResidentPerDayTarget || FORECAST_TARGET_MINUTES_PER_RESIDENT_PER_DAY
  );
  const penaltyRatePerResidentDayShortfall = toNonNegativeNumber(
    rawForecast.penaltyRatePerResidentDayShortfall || FORECAST_RED_PENALTY_RATE
  );
  const dailyAverageActualMinutes = daysElapsed === 0 ? 0 : totalMinutesSoFar / daysElapsed;
  const projectedTotalMinutes = dailyAverageActualMinutes * quarterDayCount;
  const projectedTargetMinutes =
    residentCount * minutesPerResidentPerDayTarget * quarterDayCount;
  const projectedCompliancePercentage =
    projectedTargetMinutes === 0 ? 100 : (projectedTotalMinutes / projectedTargetMinutes) * 100;
  const projectedShortfallMinutes = Math.max(0, projectedTargetMinutes - projectedTotalMinutes);
  const status = getForecastStatus(projectedCompliancePercentage);
  const projectedPenaltyAmount = getProjectedPenalty(projectedShortfallMinutes, status, {
    minutesPerResidentPerDayTarget,
    penaltyRatePerResidentDayShortfall
  });
  const currentTargetMinutes = toNonNegativeNumber(
    rawForecast.currentTargetMinutes ??
      residentCount * minutesPerResidentPerDayTarget * daysElapsed
  );
  const currentCompliancePercentage =
    currentTargetMinutes === 0 ? 100 : (totalMinutesSoFar / currentTargetMinutes) * 100;
  const currentShortfallMinutes = Math.max(0, currentTargetMinutes - totalMinutesSoFar);
  const currentStatus = getForecastStatus(currentCompliancePercentage);
  const penaltyAccruedAmount = getProjectedPenalty(currentShortfallMinutes, currentStatus, {
    minutesPerResidentPerDayTarget,
    penaltyRatePerResidentDayShortfall
  });
  const extraMinutesPerDayNeeded =
    projectedShortfallMinutes === 0 || daysRemaining === 0
      ? 0
      : projectedShortfallMinutes / daysRemaining;
  const selectedDate = options.selectedDate || options.todayDate || rawForecast.quarterStart;
  const quarterLabels = buildQuarterLabels({
    quarterStart: rawForecast.quarterStart,
    quarterEnd: rawForecast.quarterEnd,
    selectedDate,
    todayDate: options.todayDate || selectedDate
  });
  const statusMessage = buildStatusMessage(projectedShortfallMinutes);

  return {
    quarterStart: rawForecast.quarterStart,
    quarterEnd: rawForecast.quarterEnd,
    quarterDayCount,
    quarterName: quarterLabels.quarterName,
    quarterCaption: quarterLabels.quarterCaption,
    actualRangeLabel: quarterLabels.actualRangeLabel,
    projectedRangeLabel: quarterLabels.projectedRangeLabel,
    residentCount,
    minutesPerResidentPerDayTarget,
    penaltyRatePerResidentDayShortfall,
    totalMinutesSoFar,
    daysElapsed,
    daysRemaining,
    nonCompliantDaysSoFar: Math.round(toNonNegativeNumber(rawForecast.nonCompliantDaysSoFar)),
    currentTargetMinutes,
    currentCompliancePercentage,
    currentShortfallMinutes,
    currentStatus,
    penaltyAccruedAmount,
    dailyAverageActualMinutes,
    projectedTotalMinutes,
    projectedTargetMinutes,
    projectedCompliancePercentage,
    projectedShortfallMinutes,
    projectedPenaltyAmount,
    status,
    isLowData: daysElapsed < FORECAST_LOW_DATA_DAY_THRESHOLD,
    lowDataMessage: buildLowDataMessage(daysElapsed),
    extraMinutesPerDayNeeded,
    recoveryStory: buildProjectedStory({
      status,
      shortfallMinutes: projectedShortfallMinutes,
      daysRemaining,
      extraMinutesPerDayNeeded
    }),
    isOnTrack: projectedShortfallMinutes === 0,
    statusMessage
  };
}

export function buildWhatIfScenario(forecastModel, extraShiftsPerWeek) {
  if (!forecastModel) {
    return null;
  }

  const normalizedExtraShiftsPerWeek = toNonNegativeNumber(extraShiftsPerWeek);
  const extraMinutesPerWeek = normalizedExtraShiftsPerWeek * FORECAST_SHIFT_MINUTES;
  const extraMinutesRemaining = extraMinutesPerWeek * (forecastModel.daysRemaining / 7);
  const projectedTotalMinutes = forecastModel.projectedTotalMinutes + extraMinutesRemaining;
  const projectedCompliancePercentage =
    forecastModel.projectedTargetMinutes === 0
      ? 100
      : (projectedTotalMinutes / forecastModel.projectedTargetMinutes) * 100;
  const projectedShortfallMinutes = Math.max(
    0,
    forecastModel.projectedTargetMinutes - projectedTotalMinutes
  );
  const status = getForecastStatus(projectedCompliancePercentage);
  const projectedPenaltyAmount = getProjectedPenalty(projectedShortfallMinutes, status, {
    minutesPerResidentPerDayTarget: forecastModel.minutesPerResidentPerDayTarget,
    penaltyRatePerResidentDayShortfall: forecastModel.penaltyRatePerResidentDayShortfall
  });
  const penaltySaved = Math.max(
    0,
    toNonNegativeNumber(forecastModel.projectedPenaltyAmount) - projectedPenaltyAmount
  );

  return {
    extraShiftsPerWeek: normalizedExtraShiftsPerWeek,
    shiftMinutes: FORECAST_SHIFT_MINUTES,
    daysRemaining: forecastModel.daysRemaining,
    extraMinutesPerWeek,
    extraMinutesRemaining,
    projectedTotalMinutes,
    projectedCompliancePercentage,
    projectedShortfallMinutes,
    projectedPenaltyAmount,
    status,
    penaltySaved,
    isOnTrack: projectedShortfallMinutes === 0,
    statusMessage: buildStatusMessage(projectedShortfallMinutes),
    recoveryStory: buildProjectedStory({
      status,
      shortfallMinutes: projectedShortfallMinutes,
      daysRemaining: forecastModel.daysRemaining,
      extraMinutesPerDayNeeded:
        projectedShortfallMinutes === 0 || forecastModel.daysRemaining === 0
          ? 0
          : projectedShortfallMinutes / forecastModel.daysRemaining
    })
  };
}
