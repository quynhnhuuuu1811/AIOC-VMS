/**
 * Dashboard Page Script
 * Live clock, refresh feedback, and interactive health donut hover states.
 */
(function () {
  const DAYS_VI = [
    "Chủ Nhật",
    "Thứ Hai",
    "Thứ Ba",
    "Thứ Tư",
    "Thứ Năm",
    "Thứ Sáu",
    "Thứ Bảy",
  ];

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function updateClock() {
    const timeEl = document.getElementById("dashClockTime");
    const dateEl = document.getElementById("dashClockDate");
    if (!timeEl || !dateEl) return;

    const now = new Date();
    timeEl.textContent =
      pad2(now.getHours()) + ":" + pad2(now.getMinutes()) + ":" + pad2(now.getSeconds());
    dateEl.textContent =
      DAYS_VI[now.getDay()] +
      ", " +
      pad2(now.getDate()) +
      " tháng " +
      pad2(now.getMonth() + 1) +
      ", " +
      now.getFullYear();
  }

  // Cameras have two states: online or disconnected ("lost").
  const SEGMENTS = ["lost", "online"];
  const STATUS_DOTS = { active: "dot-emerald", off: "dot-slate", lost: "dot-rose" };

  function renderStats() {
    const { centers } = window.IOCDashboardData;
    const sum = (key) => centers.reduce((total, center) => total + center[key], 0);
    const counts = { online: sum("online"), lost: sum("offline") };
    const total = counts.online + counts.lost;
    const centersWith = (status) => centers.filter((center) => center.status === status).length;
    const stats = Object.assign({}, counts, {
      total, centers: centers.length,
      active: centersWith("active"), centersOff: centersWith("off"), centersLost: centersWith("lost"),
    });
    // Round each share, then give the rounding remainder to the largest segment so they add up to 100%.
    const pcts = SEGMENTS.map((segment) => total ? Math.round(counts[segment] / total * 100) : 0);
    if (total) {
      const largest = pcts.indexOf(Math.max(...pcts));
      pcts[largest] += 100 - pcts.reduce((a, b) => a + b, 0);
    }
    SEGMENTS.forEach((segment, i) => { stats[segment + "Pct"] = pcts[i] + "%"; });
    document.querySelectorAll("[data-dash-stat]").forEach(function (node) {
      node.textContent = stats[node.dataset.dashStat];
    });
    const circumference = 2 * Math.PI * 46;
    let offset = 0;
    for (const segment of SEGMENTS) {
      const length = total ? counts[segment] / total * circumference : 0;
      const arc = document.querySelector('.donut-arc[data-segment="' + segment + '"]');
      const hit = document.querySelector('.donut-hit[data-segment="' + segment + '"]');
      arc.dataset.pct = stats[segment + "Pct"];
      arc.style.visibility = length > 0 ? "" : "hidden";
      arc.setAttribute("stroke-dasharray", Math.max(0, length - 10) + " " + circumference);
      arc.setAttribute("stroke-dashoffset", String(-offset - 5));
      hit.setAttribute("stroke-dasharray", length + " " + circumference);
      hit.setAttribute("stroke-dashoffset", String(-offset));
      document.querySelector('[data-health-bar="' + segment + '"]').style.width = arc.dataset.pct;
      offset += length;
    }
  }

  function initHealthDonut() {
    const donut = document.getElementById("healthDonut");
    const pctEl = document.getElementById("donutPct");
    const labelEl = document.getElementById("donutLabel");
    if (!donut || !pctEl || !labelEl) return;

    const arcs = donut.querySelectorAll(".donut-arc");
    const hitArcs = donut.querySelectorAll(".donut-hit");
    const legends = document.querySelectorAll(".health-legend-item[data-legend]");

    const resetDefault = function () {
      donut.classList.remove("is-hovering");
      arcs.forEach(function (arc) {
        arc.classList.remove("is-active");
      });
      legends.forEach(function (item) {
        item.classList.remove("is-active");
      });
      pctEl.textContent = donut.querySelector(".donut-arc-online").dataset.pct;
      labelEl.textContent = "HOẠT ĐỘNG";
      labelEl.classList.add("is-online");
      labelEl.classList.remove("is-off", "is-offline");
    };

    const activateSegment = function (segment) {
      const targetArc = donut.querySelector('.donut-arc[data-segment="' + segment + '"]');
      if (!targetArc) return;

      donut.classList.add("is-hovering");
      arcs.forEach(function (arc) {
        arc.classList.toggle("is-active", arc === targetArc);
      });
      legends.forEach(function (item) {
        item.classList.toggle("is-active", item.getAttribute("data-legend") === segment);
      });

      pctEl.textContent = targetArc.dataset.pct;
      labelEl.textContent = targetArc.getAttribute("data-label");
      labelEl.classList.toggle("is-online", segment === "online");
      labelEl.classList.toggle("is-off", segment === "off");
      labelEl.classList.toggle("is-offline", segment === "lost");
    };

    resetDefault();

    hitArcs.forEach(function (hit) {
      const segment = hit.getAttribute("data-segment");
      hit.addEventListener("mouseenter", function () {
        activateSegment(segment);
      });
      hit.addEventListener("mouseleave", resetDefault);
    });

    legends.forEach(function (item) {
      const segment = item.getAttribute("data-legend");
      item.addEventListener("mouseenter", function () {
        activateSegment(segment);
      });
      item.addEventListener("mouseleave", resetDefault);
    });
  }

  function initCentersModal() {
    const trigger = document.getElementById("centersKpi");
    const overlay = document.getElementById("centersModal");
    if (!trigger || !overlay) return;

    const { areas, LOST_AFTER_DAYS, STATUS_LABELS } = window.IOCDashboardData;
    // Mixed order (seeded shuffle, stable across reloads) so statuses are interleaved;
    // placeholder centers without cameras stay at the end.
    const all = areas.flatMap((area) => area.centers.map((center) => Object.assign({}, center, {
      areaId: area.id, areaName: area.name,
    })));
    let seed = 20261217;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const real = all.filter((row) => row.total);
    for (let i = real.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [real[i], real[j]] = [real[j], real[i]];
    }
    const rows = real.concat(all.filter((row) => !row.total));
    const search = document.getElementById("centersSearch");
    const areaSelect = document.getElementById("centersArea");
    const statusButtons = overlay.querySelectorAll(".centers-status-tabs [data-status]");
    const body = document.getElementById("centersTableBody");
    const empty = document.getElementById("centersEmpty");
    const resultCount = document.getElementById("centersResultCount");
    const filters = { query: "", area: "all", status: "all" };
    let lastFocus = null;

    overlay.querySelectorAll("[data-lost-days]").forEach((node) => { node.textContent = LOST_AFTER_DAYS; });
    document.getElementById("centersModalSub").textContent =
      rows.length + " trung tâm · " + areas.length + " khu vực";
    areaSelect.add(new Option("Tất cả khu vực", "all"));
    areas.forEach((area) => areaSelect.add(new Option(area.name, area.id)));

    // Case- and accent-insensitive matching, so "hoc mon" finds "Hóc Môn".
    const normalize = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();

    function cell(text, className) {
      const td = document.createElement("td");
      if (className) td.className = className;
      td.textContent = text;
      return td;
    }

    function lastOnline(row) {
      if (row.daysOffline === null) return "Chưa từng kết nối";
      if (!row.daysOffline) return "Đang online";
      return row.daysOffline + " ngày trước";
    }

    function render() {
      const query = normalize(filters.query);
      const scoped = rows.filter((row) =>
        (filters.area === "all" || row.areaId === filters.area) &&
        (!query || normalize(row.name).includes(query)));
      const counts = { all: scoped.length, active: 0, off: 0, lost: 0 };
      scoped.forEach((row) => { counts[row.status]++; });
      overlay.querySelectorAll("[data-count]").forEach((node) => {
        node.textContent = "(" + counts[node.dataset.count] + ")";
      });

      const visible = scoped.filter((row) => filters.status === "all" || row.status === filters.status);
      body.replaceChildren(...visible.map((row, index) => {
        const tr = document.createElement("tr");
        const nameCell = cell("", "centers-name");
        const canWatch = row.status === "active";
        if (canWatch) {
          // The whole row opens live monitoring; the name stays a real link for keyboard and new-tab use.
          const link = document.createElement("a");
          link.href = "monitoring.html?center=" + encodeURIComponent(row.id);
          link.textContent = row.name;
          nameCell.append(link);
          tr.className = "is-link";
          tr.dataset.href = link.href;
          tr.title = "Mở giám sát trực tiếp " + row.total + " camera của " + row.name;
        } else {
          nameCell.textContent = row.name;
          tr.className = "is-disabled";
          tr.setAttribute("aria-disabled", "true");
        }
        const status = document.createElement("td");
        const pill = document.createElement("span");
        pill.className = "centers-status is-" + row.status;
        pill.innerHTML = '<i class="dot ' + STATUS_DOTS[row.status] + '" aria-hidden="true"></i>';
        pill.append(STATUS_LABELS[row.status]);
        status.append(pill);
        if (!canWatch) {
          const hint = document.createElement("span");
          hint.className = "centers-disabled-hint";
          hint.innerHTML = '<span class="ioc-icon ioc-icon-sm icon-video-off" aria-hidden="true"></span>';
          hint.append((!row.total ? "Chưa có camera" : row.status === "off" ? "Đang tắt" : "Mất kết nối") +
            " — không có camera để giám sát trực tiếp");
          status.className = "centers-status-cell";
          status.append(hint);
        }
        tr.append(
          cell(index + 1, "num"), nameCell, cell(row.areaName),
          cell(row.total, "num"),
          cell(row.online, "num" + (row.online ? " text-emerald" : "")),
          cell(row.offline, "num" + (row.offline ? " text-rose" : "")),
          cell(lastOnline(row), "centers-last-online"),
          status,
        );
        return tr;
      }));
      empty.hidden = visible.length > 0;
      resultCount.textContent = "Hiển thị " + visible.length + "/" + rows.length + " trung tâm";
    }

    function setStatus(status) {
      filters.status = status;
      statusButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.status === status)));
      render();
    }

    function open() {
      lastFocus = document.activeElement;
      render();
      overlay.hidden = false;
      search.focus();
    }

    function close() {
      overlay.hidden = true;
      if (lastFocus) lastFocus.focus();
    }

    body.addEventListener("click", (event) => {
      const row = event.target.closest("tr.is-link");
      if (!row || event.target.closest("a")) return;
      if (event.ctrlKey || event.metaKey) window.open(row.dataset.href, "_blank");
      else location.href = row.dataset.href;
    });
    trigger.addEventListener("click", open);
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-close]")) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !overlay.hidden) close();
    });
    search.addEventListener("input", () => { filters.query = search.value; render(); });
    areaSelect.addEventListener("change", () => { filters.area = areaSelect.value; render(); });
    statusButtons.forEach((button) => button.addEventListener("click", () => setStatus(button.dataset.status)));
  }

  document.addEventListener("DOMContentLoaded", function () {
    window.IOCLayout.init();
    updateClock();
    setInterval(updateClock, 1000);
    renderStats();
    initHealthDonut();
    initCentersModal();
    window.IOCDashboardMap.init();

    const refreshBtn = document.getElementById("dashRefreshBtn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", function () {
        const icon = refreshBtn.querySelector(".ioc-icon");
        if (icon) {
          icon.classList.add("ioc-icon-spin");
          setTimeout(function () {
            icon.classList.remove("ioc-icon-spin");
            updateClock();
          }, 600);
        }
      });
    }
  });
})();
