import test from "node:test";
import assert from "node:assert/strict";

import {
  buildTemplateApplyMessage,
  buildTemplatePreviewMessage,
  formatShiftWindow,
  getExpiryFilterOptions,
  summarizeRnCoverageWeek
} from "../src/utils/phase-two.js";

test("formats shift windows with duration", () => {
  assert.equal(
    formatShiftWindow({
      startTime: "07:00",
      endTime: "15:00",
      minutes: 480
    }),
    "07:00 - 15:00 (480 min)"
  );
});

test("builds template apply feedback messages", () => {
  assert.equal(
    buildTemplateApplyMessage({
      appliedCount: 4,
      skippedDuplicateCount: 1,
      skippedInactiveStaffCount: 2,
      skippedMissingStaffCount: 1
    }),
    "Applied 4 shifts. Skipped 1 duplicates. Skipped 2 inactive staff assignments. Skipped 1 missing staff assignments."
  );
});

test("returns the expected expiry filters", () => {
  assert.deepEqual(getExpiryFilterOptions().map((option) => option.value), [
    "all",
    "expiringSoon",
    "expired"
  ]);
});

test("builds template preview feedback messages", () => {
  assert.equal(
    buildTemplatePreviewMessage({
      appliedCount: 3,
      totalTemplateShiftCount: 5,
      skippedDuplicateCount: 1,
      skippedInactiveStaffCount: 1
    }),
    "3 of 5 shifts ready. 1 duplicates. 1 inactive."
  );
});

test("summarizes weekly RN coverage counts and the worst gap", () => {
  assert.deepEqual(
    summarizeRnCoverageWeek({
      sevenDaySummary: {
        worstGap: {
          date: "2026-04-03",
          rangeLabel: "12pm-8pm",
          durationHours: 8
        },
        days: [
          { date: "2026-04-01", hasFullCoverage: true, gaps: [] },
          {
            date: "2026-04-02",
            hasFullCoverage: false,
            gaps: [{ startHour: 0, endHour: 6, startTime: "00:00", endTime: "06:00" }]
          },
          {
            date: "2026-04-03",
            hasFullCoverage: false,
            gaps: [{ startHour: 12, endHour: 20, startTime: "12:00", endTime: "20:00" }]
          }
        ]
      }
    }),
    {
      fullCoverageDays: 1,
      daysWithGaps: 2,
      worstGapLabel: "2026-04-03 - 12pm-8pm (8h)"
    }
  );
});
