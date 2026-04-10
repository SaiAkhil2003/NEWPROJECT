function getToneClassName(tone) {
  switch (String(tone || "").toUpperCase()) {
    case "RED":
      return "phase-tone-badge is-red";
    case "AMBER":
      return "phase-tone-badge is-amber";
    case "GREEN":
      return "phase-tone-badge is-green";
    default:
      return "phase-tone-badge";
  }
}

export function ToneBadge({ tone, label }) {
  return <span className={getToneClassName(tone)}>{label}</span>;
}

export function RnCoverageBar({ hourlyCoverage = [], title = "RN coverage by hour" }) {
  if (!Array.isArray(hourlyCoverage) || hourlyCoverage.length === 0) {
    return <p className="empty-state">No hourly coverage data available.</p>;
  }

  return (
    <div className="rn-coverage-chart" role="group" aria-label={title}>
      <div className="rn-coverage-grid">
        {hourlyCoverage.map((hourItem) => (
          <div key={hourItem.hour} className="rn-coverage-slot">
            <span className="rn-coverage-label">{String(hourItem.hour).padStart(2, "0")}</span>
            <span
              className={`rn-coverage-block ${hourItem.hasRn ? "is-covered" : "is-gap"}`}
              title={`${hourItem.startTime}-${hourItem.endTime}: ${
                hourItem.hasRn ? "RN on site" : "No RN on site"
              }`}
              aria-label={`${hourItem.startTime} to ${hourItem.endTime}: ${
                hourItem.hasRn ? "RN on site" : "No RN on site"
              }`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
