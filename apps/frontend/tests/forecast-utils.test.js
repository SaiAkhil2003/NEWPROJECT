import test from "node:test";
import assert from "node:assert/strict";

import {
  buildForecastModel,
  buildWhatIfScenario,
  getInclusiveDayCount
} from "../src/utils/forecast.js";

function assertClose(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, message || `${actual} !== ${expected}`);
}

function buildModel(overrides = {}, options = {}) {
  return buildForecastModel(
    {
      residentCount: 20,
      totalMinutesSoFar: 0,
      daysElapsed: 0,
      currentTargetMinutes: 0,
      quarterStart: "2026-04-01",
      quarterEnd: "2026-06-30",
      ...overrides
    },
    {
      selectedDate: "2026-04-01",
      todayDate: "2026-04-01",
      ...options
    }
  );
}

test("handles zero residents without creating a shortfall or penalty", () => {
  const model = buildModel({
    residentCount: 0
  });

  assert.equal(model.projectedTargetMinutes, 0);
  assert.equal(model.projectedCompliancePercentage, 100);
  assert.equal(model.status, "GREEN");
  assert.equal(model.projectedShortfallMinutes, 0);
  assert.equal(model.projectedPenaltyAmount, 0);
  assert.equal(model.penaltyAccruedAmount, 0);
});

test("handles zero elapsed days without breaking the projection formula", () => {
  const model = buildModel();

  assert.equal(model.daysElapsed, 0);
  assert.equal(model.daysRemaining, 91);
  assert.equal(model.dailyAverageActualMinutes, 0);
  assert.equal(model.projectedTotalMinutes, 0);
  assert.equal(model.projectedTargetMinutes, 391300);
  assert.equal(model.projectedCompliancePercentage, 0);
  assert.equal(model.status, "RED");
  assertClose(model.projectedPenaltyAmount, 57584.8);
  assert.ok(model.lowDataMessage.includes("No quarter data yet"));
});

test("marks day 1 as low data while still computing the projection", () => {
  const model = buildModel(
    {
      residentCount: 10,
      totalMinutesSoFar: 2000,
      daysElapsed: 1,
      currentTargetMinutes: 2150
    },
    {
      selectedDate: "2026-04-01",
      todayDate: "2026-04-01"
    }
  );

  assert.equal(model.daysRemaining, 90);
  assert.equal(model.status, "AMBER");
  assert.equal(model.projectedPenaltyAmount, 0);
  assert.ok(model.lowDataMessage.includes("Day 1 estimate"));
});

test("keeps amber forecasts penalty-free even when a shortfall exists", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 22920,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  assert.equal(model.status, "AMBER");
  assert.equal(model.projectedShortfallMinutes, 43680);
  assert.equal(model.projectedPenaltyAmount, 0);
});

test("applies projected penalties only when the forecast is red", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 18000,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  assert.equal(model.status, "RED");
  assert.equal(model.projectedShortfallMinutes, 118300);
  assertClose(model.projectedPenaltyAmount, (118300 / 215) * 31.64);
});

test("marks green forecasts as on track with zero shortfall", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 25800,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  assert.equal(model.status, "GREEN");
  assert.equal(model.projectedShortfallMinutes, 0);
  assert.equal(model.projectedPenaltyAmount, 0);
  assert.equal(model.statusMessage, "On track - no penalty projected");
});

test("calculates the daily recovery requirement from shortfall divided by days remaining", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 22920,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  assert.equal(model.projectedShortfallMinutes, 43680);
  assert.equal(model.daysRemaining, 85);
  assertClose(model.extraMinutesPerDayNeeded, 43680 / 85);
  assert.equal(Math.round(model.extraMinutesPerDayNeeded), 514);
});

test("uses partial remaining weeks in the what-if scenario", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 22920,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  const scenario = buildWhatIfScenario(model, 1);

  assert.equal(scenario.extraMinutesPerWeek, 480);
  assertClose(scenario.extraMinutesRemaining, 480 * (85 / 7));
  assertClose(
    scenario.projectedTotalMinutes,
    model.projectedTotalMinutes + 480 * (85 / 7)
  );
});

test("scales a three-shifts-per-week scenario by the remaining partial week", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 22920,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  const scenario = buildWhatIfScenario(model, 3);

  assert.equal(scenario.extraMinutesPerWeek, 1440);
  assertClose(scenario.extraMinutesRemaining, 1440 * (85 / 7));
  assertClose(
    scenario.projectedTotalMinutes,
    model.projectedTotalMinutes + 1440 * (85 / 7)
  );
  assert.equal(scenario.status, "AMBER");
  assert.equal(scenario.projectedPenaltyAmount, 0);
});

test("never returns a negative penalty saved value", () => {
  const amberModel = buildModel(
    {
      totalMinutesSoFar: 22920,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  const scenario = buildWhatIfScenario(amberModel, 0);

  assert.equal(amberModel.projectedPenaltyAmount, 0);
  assert.equal(scenario.projectedPenaltyAmount, 0);
  assert.equal(scenario.penaltySaved, 0);
});

test("clears the projected penalty when a what-if scenario reaches amber or green", () => {
  const redModel = buildModel(
    {
      totalMinutesSoFar: 259200,
      daysElapsed: 81,
      currentTargetMinutes: 348300
    },
    {
      selectedDate: "2026-06-20",
      todayDate: "2026-06-20"
    }
  );

  const scenario = buildWhatIfScenario(redModel, 61);

  assert.equal(redModel.status, "RED");
  assert.ok(redModel.projectedPenaltyAmount > 0);
  assert.equal(scenario.status, "AMBER");
  assert.equal(scenario.projectedPenaltyAmount, 0);
  assert.equal(scenario.penaltySaved, redModel.projectedPenaltyAmount);
});

test("counts report date ranges inclusively", () => {
  assert.equal(getInclusiveDayCount("2026-04-01", "2026-04-01"), 1);
  assert.equal(getInclusiveDayCount("2026-04-01", "2026-04-30"), 30);
  assert.equal(getInclusiveDayCount("2026-05-01", "2026-05-31"), 31);
  assert.equal(getInclusiveDayCount("2026-05-31", "2026-05-01"), 0);
});

test("builds quarter labels that keep today in the accrued penalty caption", () => {
  const model = buildModel(
    {
      totalMinutesSoFar: 18000,
      daysElapsed: 6,
      currentTargetMinutes: 25800
    },
    {
      selectedDate: "2026-04-06",
      todayDate: "2026-04-06"
    }
  );

  assert.equal(model.quarterName, "Q2 2026");
  assert.equal(model.actualRangeLabel, "Q2 2026 (Apr 1 - today)");
  assert.equal(model.projectedRangeLabel, "Q2 2026 (Apr 1 - Jun 30)");
});
