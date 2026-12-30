const state = {
  summary: null,
  severity: "",
  search: "",
  sessionId: "",
  offset: 0,
  limit: 100,
  total: 0,
};

const elements = {
  fileInput: document.querySelector("#fileInput"),
  dropZone: document.querySelector("#dropZone"),
  loadSampleButton: document.querySelector("#loadSampleButton"),
  fileName: document.querySelector("#fileName"),
  statusMessage: document.querySelector("#statusMessage"),
  skippedLines: document.querySelector("#skippedLines"),
  totalEvents: document.querySelector("#totalEvents"),
  warningErrorCount: document.querySelector("#warningErrorCount"),
  sessionDuration: document.querySelector("#sessionDuration"),
  timeRange: document.querySelector("#timeRange"),
  averageFps: document.querySelector("#averageFps"),
  searchInput: document.querySelector("#searchInput"),
  sessionSelect: document.querySelector("#sessionSelect"),
  severityFilters: document.querySelector("#severityFilters"),
  eventsBody: document.querySelector("#eventsBody"),
  pageInfo: document.querySelector("#pageInfo"),
  previousPage: document.querySelector("#previousPage"),
  nextPage: document.querySelector("#nextPage"),
  exportCsvButton: document.querySelector("#exportCsvButton"),
  exportJsonButton: document.querySelector("#exportJsonButton"),
  fpsChart: document.querySelector("#fpsChart"),
  bytesChart: document.querySelector("#bytesChart"),
  chartTooltip: document.querySelector("#chartTooltip"),
};

function setStatus(message, isError = false) {
  elements.statusMessage.textContent = message;
  elements.statusMessage.style.color = isError ? "#fb7185" : "";
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "0 sec";
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${secs}s`;
  }

  return `${secs}s`;
}

function formatNumber(value, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }

  return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function buildQuery(extra = {}) {
  const params = new URLSearchParams();

  if (state.severity) params.set("severity", state.severity);
  if (state.search) params.set("search", state.search);
  if (state.sessionId) params.set("session_id", state.sessionId);

  Object.entries(extra).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, value);
    }
  });

  return params.toString();
}

async function uploadFile(file) {
  if (!file || !file.name.toLowerCase().endsWith(".jsonl")) {
    setStatus("Please choose a .jsonl file.", true);
    return;
  }

  const formData = new FormData();
  formData.append("file", file);

  setStatus(`Uploading ${file.name}…`);
  elements.fileName.textContent = file.name;

  try {
    const response = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.detail || "Upload failed.");
    }

    const payload = await response.json();
    state.summary = payload.summary;
    state.offset = 0;
    setStatus(`Loaded ${payload.filename}: ${payload.summary.total_events} events.`);
    updateSummary(payload.summary);
    populateSessions(payload.summary.session_ids);
    await refreshDashboard();
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function loadSample() {
  try {
    const response = await fetch("/api/sample");

    if (!response.ok) {
      throw new Error("The sample file could not be loaded.");
    }

    const blob = await response.blob();
    const file = new File([blob], "sample_log.jsonl", {
      type: "application/json",
    });

    await uploadFile(file);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function updateSummary(summary) {
  const severityCounts = summary.severity_counts || {};
  const warningCount =
    (severityCounts.warn || 0) +
    (severityCounts.error || 0) +
    (severityCounts.fatal || 0);

  elements.totalEvents.textContent = summary.total_events.toLocaleString();
  elements.warningErrorCount.textContent = warningCount.toLocaleString();
  elements.sessionDuration.textContent = formatDuration(summary.duration_seconds);
  elements.skippedLines.textContent =
    `${summary.skipped_lines || 0} skipped line${summary.skipped_lines === 1 ? "" : "s"}`;

  const earliest = summary.time_range?.earliest;
  const latest = summary.time_range?.latest;
  const earliestUtc = earliest?.utc || "—";
  const latestUtc = latest?.utc || "—";
  const earliestEat = earliest?.eat || "—";
  const latestEat = latest?.eat || "—";

  elements.timeRange.textContent =
    `UTC ${earliestUtc} → ${latestUtc} · EAT ${earliestEat} → ${latestEat}`;
}

function populateSessions(sessionIds) {
  const currentValue = state.sessionId;
  elements.sessionSelect.innerHTML =
    '<option value="">All sessions</option>' +
    (sessionIds || [])
      .map(
        (sessionId) =>
          `<option value="${escapeHtml(sessionId)}">${escapeHtml(sessionId)}</option>`
      )
      .join("");

  if (sessionIds.includes(currentValue)) {
    elements.sessionSelect.value = currentValue;
  } else {
    state.sessionId = "";
  }
}

async function refreshDashboard() {
  await Promise.all([refreshEvents(), refreshHealthSeries()]);
}

async function refreshEvents() {
  const query = buildQuery({
    limit: state.limit,
    offset: state.offset,
  });

  try {
    const response = await fetch(`/api/events${query ? `?${query}` : ""}`);
    if (!response.ok) throw new Error("Could not load events.");

    const payload = await response.json();
    state.total = payload.total;
    renderEvents(payload.events);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderEvents(events) {
  if (!events.length) {
    elements.eventsBody.innerHTML =
      '<tr><td class="empty-state" colspan="5">No events match the current filters.</td></tr>';
  } else {
    elements.eventsBody.innerHTML = events
      .map((event, index) => renderEventRow(event, index))
      .join("");
  }

  const start = state.total ? state.offset + 1 : 0;
  const end = Math.min(state.offset + state.limit, state.total);
  elements.pageInfo.textContent = state.total
    ? `Showing ${start}-${end} of ${state.total}`
    : "No events";

  elements.previousPage.disabled = state.offset === 0;
  elements.nextPage.disabled = state.offset + state.limit >= state.total;

  elements.eventsBody.querySelectorAll(".event-row").forEach((row) => {
    row.addEventListener("click", () => toggleDetail(row));
  });
}

function renderEventRow(event, index) {
  const severity = String(event.severity || "info").toLowerCase();
  const utc = event.timestamp?.utc || "—";
  const eat = event.timestamp?.eat || "—";

  return `
    <tr class="event-row" data-index="${index}" tabindex="0" aria-expanded="false">
      <td class="time-cell">${escapeHtml(utc)}<span>${escapeHtml(eat)}</span></td>
      <td><span class="severity-badge severity-${escapeHtml(severity)}">${escapeHtml(severity)}</span></td>
      <td>${escapeHtml(event.source || "—")}</td>
      <td>${escapeHtml(event.event || "—")}</td>
      <td>${escapeHtml(event.message || "—")}</td>
    </tr>
    <tr class="detail-row" data-detail-for="${index}" hidden>
      <td colspan="5"><pre>${escapeHtml(JSON.stringify(event.fields || {}, null, 2))}</pre></td>
    </tr>
  `;
}

function toggleDetail(row) {
  const index = row.dataset.index;
  const detailRow = elements.eventsBody.querySelector(
    `[data-detail-for="${CSS.escape(index)}"]`
  );

  if (!detailRow) return;

  const isOpen = detailRow.hidden === false;
  detailRow.hidden = isOpen;
  row.setAttribute("aria-expanded", String(!isOpen));
}

async function refreshHealthSeries() {
  const query = buildQuery();

  try {
    const response = await fetch(
      `/api/health-series${query ? `?${query}` : ""}`
    );
    if (!response.ok) throw new Error("Could not load health metrics.");

    const payload = await response.json();
    const series = payload.series || [];
    updateAverageFps(series);
    drawFpsChart(series);
    drawBytesChart(series);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function updateAverageFps(series) {
  const submittedValues = series
    .map((point) => point.submitted_fps)
    .filter((value) => value !== null && value !== undefined);

  if (!submittedValues.length) {
    elements.averageFps.textContent = "—";
    return;
  }

  const average =
    submittedValues.reduce((sum, value) => sum + value, 0) /
    submittedValues.length;

  elements.averageFps.textContent = `${formatNumber(average, 1)} FPS`;
}

function resizeCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(220 * ratio));
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return context;
}

function drawFpsChart(series) {
  const canvas = elements.fpsChart;
  const context = resizeCanvas(canvas);
  const width = canvas.clientWidth;
  const height = 220;
  drawLineChart(
    context,
    width,
    height,
    series,
    [
      { key: "submitted_fps", label: "Submitted", color: "#67e8f9" },
      { key: "target_fps", label: "Target", color: "#c4b5fd" },
    ]
  );
}

function drawBytesChart(series) {
  const canvas = elements.bytesChart;
  const context = resizeCanvas(canvas);
  const width = canvas.clientWidth;
  const height = 220;
  drawLineChart(
    context,
    width,
    height,
    series,
    [
      { key: "session_bytes", label: "Session bytes", color: "#34d399" },
    ]
  );
}

function drawLineChart(context, width, height, series, lines) {
  context.clearRect(0, 0, width, height);

  const padding = { left: 48, right: 12, top: 12, bottom: 30 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const values = lines.flatMap((line) =>
    series
      .map((point) => point[line.key])
      .filter((value) => value !== null && value !== undefined)
  );

  if (!series.length || !values.length) {
    context.fillStyle = "#9ba6ba";
    context.font = "12px Segoe UI";
    context.textAlign = "center";
    context.fillText("No matching health metrics", width / 2, height / 2);
    return;
  }

  let minimum = Math.min(...values);
  let maximum = Math.max(...values);

  if (minimum === maximum) {
    minimum -= 1;
    maximum += 1;
  }

  context.strokeStyle = "rgba(148, 163, 184, 0.12)";
  context.fillStyle = "#9ba6ba";
  context.lineWidth = 1;
  context.font = "10px Segoe UI";
  context.textAlign = "right";

  for (let index = 0; index <= 4; index++) {
    const y = padding.top + (chartHeight * index) / 4;
    const value = maximum - ((maximum - minimum) * index) / 4;

    context.beginPath();
    context.moveTo(padding.left, y);
    context.lineTo(width - padding.right, y);
    context.stroke();

    context.fillText(
      formatChartValue(value),
      padding.left - 7,
      y + 3
    );
  }

  lines.forEach((line) => {
    const points = series
      .map((point, index) => ({
        x:
          series.length === 1
            ? padding.left + chartWidth / 2
            : padding.left + (index / (series.length - 1)) * chartWidth,
        y:
          point[line.key] === null || point[line.key] === undefined
            ? null
            : padding.top +
              chartHeight -
              ((point[line.key] - minimum) / (maximum - minimum)) *
                chartHeight,
        value: point[line.key],
        point,
      }))
      .filter((point) => point.y !== null);

    context.beginPath();
    context.strokeStyle = line.color;
    context.lineWidth = 2;

    points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.stroke();

    context.fillStyle = line.color;
    points.forEach((point) => {
      context.beginPath();
      context.arc(point.x, point.y, 3, 0, Math.PI * 2);
      context.fill();
    });
  });

  context.textAlign = "left";
  context.fillStyle = "#9ba6ba";
  lines.forEach((line, index) => {
    context.fillStyle = line.color;
    context.fillRect(padding.left + index * 105, height - 13, 8, 8);
    context.fillStyle = "#9ba6ba";
    context.fillText(line.label, padding.left + 12 + index * 105, height - 6);
  });
}

function formatChartValue(value) {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_048_576).toFixed(1)} MiB`;
  }

  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toFixed(1)}k`;
  }

  return value.toFixed(value < 10 ? 1 : 0);
}

elements.fileInput.addEventListener("change", (event) => {
  uploadFile(event.target.files[0]);
});

["dragenter", "dragover"].forEach((eventName) => {
  elements.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropZone.classList.add("drag-over");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  elements.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropZone.classList.remove("drag-over");
  });
});

elements.dropZone.addEventListener("drop", (event) => {
  uploadFile(event.dataTransfer.files[0]);
});

elements.loadSampleButton.addEventListener("click", loadSample);

elements.searchInput.addEventListener("input", () => {
  state.search = elements.searchInput.value.trim();
  state.offset = 0;
  refreshDashboard();
});

elements.sessionSelect.addEventListener("change", () => {
  state.sessionId = elements.sessionSelect.value;
  state.offset = 0;
  refreshDashboard();
});

elements.severityFilters.addEventListener("click", (event) => {
  const button = event.target.closest("[data-severity]");
  if (!button) return;

  state.severity = button.dataset.severity;
  state.offset = 0;

  elements.severityFilters
    .querySelectorAll(".severity-pill")
    .forEach((pill) => pill.classList.remove("active"));

  button.classList.add("active");
  refreshDashboard();
});

elements.previousPage.addEventListener("click", () => {
  state.offset = Math.max(0, state.offset - state.limit);
  refreshEvents();
});

elements.nextPage.addEventListener("click", () => {
  state.offset += state.limit;
  refreshEvents();
});

elements.exportCsvButton.addEventListener("click", () => {
  window.location.assign(`/api/export?format=csv&${buildQuery()}`);
});

elements.exportJsonButton.addEventListener("click", () => {
  window.location.assign(`/api/export?format=json&${buildQuery()}`);
});

window.addEventListener("resize", () => {
  if (state.summary) refreshHealthSeries();
});

window.addEventListener("keydown", (event) => {
  if (event.target.closest(".event-row") && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    toggleDetail(event.target.closest(".event-row"));
  }
});