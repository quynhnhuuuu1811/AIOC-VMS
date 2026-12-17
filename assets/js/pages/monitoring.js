/**
 * Live Monitoring Page Script
 * Camera tree (địa điểm > khu vực > phân khu > camera), camera picker, per-slot picker,
 * paged video grid, drag & drop and saved layouts.
 * The grid always opens empty. Video feeds are simulated (no stream backend in this project).
 */
(function () {
  "use strict";

  const STATE_KEY = "ioc_monitoring_state";
  const LAYOUTS_KEY = "ioc_monitoring_layouts";
  const GRID_SIZES = [1, 4, 6, 8, 9, 16, 25];
  const GRID_LABELS = { 1: "1 × 1", 4: "2 × 2", 6: "1 + 5", 8: "1 + 7", 9: "3 × 3", 16: "4 × 4", 25: "5 × 5" };

  const CAR_SPOTS = [
    "Xuất phát", "Dừng xe nhường đường", "Dốc cầu", "Vuông góc", "Quanh co", "Ghép dọc",
    "Ghép ngang", "Ngã tư", "Tăng tốc", "Kết thúc", "Phòng LT 1", "Phòng LT 2", "Phòng chờ thi lý thuyết",
  ];
  const MOTO_SPOTS = ["Vòng số 8", "Đường thẳng", "Đường quanh co", "Đường gồ ghề", "Khu chờ thi"];
  const STATUS_LABELS = { all: "Tất cả", online: "Online", offline: "Offline" };

  /* ---------- Helpers ---------- */
  const $ = (id) => document.getElementById(id);
  const pad2 = (n) => String(n).padStart(2, "0");

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]);
  }

  function slug(text) {
    return text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d")
      .toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function hashOf(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function formatStamp(date) {
    return pad2(date.getDate()) + "/" + pad2(date.getMonth() + 1) + "/" + date.getFullYear() + " " +
      pad2(date.getHours()) + ":" + pad2(date.getMinutes()) + ":" + pad2(date.getSeconds());
  }

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function toast(message, tone) {
    const el = document.createElement("div");
    el.className = "mon-toast";
    el.innerHTML = '<span class="dot ' + (tone === "error" ? "dot-rose" : "dot-emerald") + '"></span><span></span>';
    el.lastChild.textContent = message;
    $("monToasts").appendChild(el);
    setTimeout(() => el.classList.add("is-hiding"), 2600);
    setTimeout(() => el.remove(), 3000);
  }

  /* ---------- Camera data (derived from the dashboard snapshot) ---------- */
  const areas = [];
  const cameras = [];
  const camById = new Map();
  const nodeById = new Map();

  function zonePlan(centerId, total) {
    if (total <= 8) return [{ name: "Sân 1", spots: CAR_SPOTS, count: total }];
    if (hashOf(centerId) % 2) {
      const cars = Math.ceil(total * 0.75);
      return [
        { name: "Sân ô tô", spots: CAR_SPOTS, count: cars },
        { name: "Sân mô tô", spots: MOTO_SPOTS, count: total - cars },
      ];
    }
    const first = Math.ceil(total / 2);
    return [
      { name: "Sân 1", spots: CAR_SPOTS, count: first },
      { name: "Sân 2", spots: CAR_SPOTS, count: total - first },
    ];
  }

  function buildCameras() {
    const source = (window.IOCDashboardData && window.IOCDashboardData.areas) || [];
    source.forEach(function (area) {
      const areaNode = { id: "area:" + area.id, level: "area", name: area.name, children: [], cams: [] };
      area.centers.forEach(function (center) {
        const total = center.online + center.offline;
        if (!total) return;
        const centerNode = { id: "center:" + center.id, level: "center", name: center.name, parent: areaNode, children: [], cams: [] };
        let made = 0;
        zonePlan(center.id, total).forEach(function (plan, zi) {
          const zoneNode = { id: "zone:" + center.id + ":" + zi, level: "zone", name: plan.name, parent: centerNode, children: [], cams: [] };
          for (let i = 0; i < plan.count; i++) {
            const spot = plan.spots[i % plan.spots.length];
            const round = Math.floor(i / plan.spots.length);
            const name = round ? spot + " " + (round + 1) : spot;
            const cam = {
              id: center.id + "-" + zi + "-" + i,
              code: center.id + "-" + slug(plan.name) + "-" + slug(name),
              name: name,
              online: made < center.online,
              areaId: areaNode.id,
              centerId: centerNode.id,
              zoneId: zoneNode.id,
              areaName: area.name,
              centerName: center.name,
              zoneName: plan.name,
              hue: hashOf(center.id + zi + i) % 360,
            };
            // Simulated disconnect time, stable per camera. Cameras of a center that is not online
            // went down around the day the center was last online; elsewhere 10 minutes to ~30 days ago.
            if (!cam.online) {
              const jitter = hashOf(cam.id + ":off");
              const minutes = center.daysOffline ? center.daysOffline * 24 * 60 + (jitter % (12 * 60))
                : center.daysOffline === null ? (30 + (jitter % 30)) * 24 * 60
                : 10 + (jitter % (30 * 24 * 60));
              cam.offlineSince = Date.now() - minutes * 60000;
            }
            made++;
            zoneNode.cams.push(cam);
            centerNode.cams.push(cam);
            areaNode.cams.push(cam);
            cameras.push(cam);
            camById.set(cam.id, cam);
          }
          centerNode.children.push(zoneNode);
          nodeById.set(zoneNode.id, zoneNode);
        });
        areaNode.children.push(centerNode);
        nodeById.set(centerNode.id, centerNode);
      });
      if (areaNode.cams.length) {
        areas.push(areaNode);
        nodeById.set(areaNode.id, areaNode);
      }
    });
  }

  /* ---------- State ---------- */
  const state = {
    layout: 4,
    slots: [],
    page: null,
    fit: "fill",
    camsHidden: false,
    collapsed: new Set(),
    filter: { area: "", center: "", zone: "" },
    tree: { status: "all", search: "" },
    picker: { status: "all", search: "" },
    slotModal: { index: 0, area: "", center: "", zone: "", search: "" },
    active: null,
    zoomed: null,
  };

  const connected = new Set();
  const connecting = new Map();

  function persist() {
    localStorage.setItem(STATE_KEY, JSON.stringify({
      layout: state.layout,
      fit: state.fit,
      camsHidden: state.camsHidden,
      collapsed: Array.from(state.collapsed),
    }));
  }

  function restore() {
    const saved = readJSON(STATE_KEY, null) || {};
    if (GRID_SIZES.indexOf(saved.layout) !== -1) state.layout = saved.layout;
    state.fit = saved.fit === "contain" ? "contain" : "fill";
    state.camsHidden = !!saved.camsHidden;
    (Array.isArray(saved.collapsed) ? saved.collapsed : []).forEach((id) => nodeById.has(id) && state.collapsed.add(id));
    state.slots = new Array(state.layout).fill(null);
    if (window.matchMedia("(max-width: 900px)").matches) state.camsHidden = true;
  }

  const slotOf = (camId) => state.slots.indexOf(camId);
  const assignedCount = () => state.slots.filter(Boolean).length;

  /* ---------- Filtering ---------- */
  function inScope(cam, f) {
    return (!f.area || cam.areaId === f.area) && (!f.center || cam.centerId === f.center) && (!f.zone || cam.zoneId === f.zone);
  }

  function matches(cam, status, search) {
    if (status === "online" && !cam.online) return false;
    if (status === "offline" && cam.online) return false;
    if (search) {
      const hay = (cam.name + " " + cam.code + " " + cam.centerName + " " + cam.zoneName).toLowerCase();
      if (hay.indexOf(search) === -1) return false;
    }
    return true;
  }

  const scopeCams = () => cameras.filter((c) => inScope(c, state.filter));

  function countsOf(list) {
    const online = list.filter((c) => c.online).length;
    return { all: list.length, online: online, offline: list.length - online };
  }

  /* ---------- Cascading location selects ---------- */
  function fillLocationSelects(ids, f) {
    const areaSel = $(ids[0]);
    const centerSel = $(ids[1]);
    const zoneSel = $(ids[2]);

    areaSel.innerHTML = '<option value="">Tất cả địa điểm</option>' +
      areas.map((a) => '<option value="' + a.id + '">' + esc(a.name) + "</option>").join("");
    areaSel.value = f.area;

    const centers = areas.filter((a) => !f.area || a.id === f.area).flatMap((a) => a.children);
    if (!centers.some((c) => c.id === f.center)) f.center = "";
    centerSel.innerHTML = '<option value="">Tất cả khu vực</option>' +
      centers.map((c) => '<option value="' + c.id + '">' + esc(c.name) + "</option>").join("");
    centerSel.value = f.center;

    const zones = centers.filter((c) => !f.center || c.id === f.center).flatMap((c) => c.children);
    if (!zones.some((z) => z.id === f.zone)) f.zone = "";
    zoneSel.innerHTML = '<option value="">Tất cả phân khu</option>' +
      zones.map((z) => '<option value="' + z.id + '">' + esc(z.name) + (f.center ? "" : " · " + esc(z.parent.name)) + "</option>").join("");
    zoneSel.value = f.zone;

    [areaSel, centerSel, zoneSel].forEach((s) => { s.title = s.selectedOptions[0] ? s.selectedOptions[0].textContent : ""; });
  }

  function bindLocationSelects(ids, f, onChange) {
    $(ids[0]).addEventListener("change", function () { f.area = this.value; f.center = ""; f.zone = ""; onChange(); });
    $(ids[1]).addEventListener("change", function () { f.center = this.value; f.zone = ""; onChange(); });
    $(ids[2]).addEventListener("change", function () { f.zone = this.value; onChange(); });
  }

  /* ---------- Segmented status filters ---------- */
  function renderSeg(kind, status, counts) {
    const box = document.querySelector('[data-seg="' + kind + '"]');
    box.innerHTML = ["all", "online", "offline"].map(function (key) {
      const on = key === status;
      const dot = key === "all" ? "" : '<i class="dot ' + (key === "online" ? "dot-emerald" : "dot-slate") + '" aria-hidden="true"></i>';
      return '<button type="button" data-status="' + key + '" class="' + (on ? "on" : "") + '" aria-pressed="' + on + '" title="' + STATUS_LABELS[key] + '">' +
        dot + '<span class="lbl">' + STATUS_LABELS[key] + '</span><span class="num">(' + counts[key] + ")</span></button>";
    }).join("");
  }

  /* ---------- Toolbar ---------- */
  function renderToolbar() {
    const counts = countsOf(scopeCams());
    $("monCountOnline").textContent = counts.online;
    $("monCountOffline").textContent = counts.offline;
    $("monCountTotal").textContent = counts.all;
    $("monPickerCount").textContent = assignedCount() + "/" + state.layout;
    $("monGridSelect").value = String(state.layout);
    renderPager();
  }

  function pagerList() {
    return scopeCams();
  }

  function renderPager() {
    const total = Math.max(1, Math.ceil(pagerList().length / state.layout));
    $("monPageCur").textContent = state.page === null ? "–" : state.page + 1;
    $("monPageTotal").textContent = total;
    $("monPagePrev").disabled = state.page === null || state.page <= 0;
    $("monPageNext").disabled = state.page !== null && state.page >= total - 1;
  }

  function loadPage(page) {
    const list = pagerList();
    const total = Math.max(1, Math.ceil(list.length / state.layout));
    state.page = Math.max(0, Math.min(page, total - 1));
    const start = state.page * state.layout;
    state.slots = new Array(state.layout).fill(null);
    list.slice(start, start + state.layout).forEach((cam, i) => { state.slots[i] = cam.id; });
    state.active = null;
    state.zoomed = null;
    refresh();
  }

  /* ---------- Camera tree ---------- */
  function checkState(list) {
    const online = list.filter((c) => c.online);
    const assigned = online.filter((c) => slotOf(c.id) !== -1).length;
    return {
      online: online,
      disabled: !online.length,
      checked: !!online.length && assigned === online.length,
      partial: assigned > 0 && assigned < online.length,
    };
  }

  const LEVEL_ICON = { area: "icon-building2", center: "icon-map-pin", zone: "icon-layers" };

  function nodeHtml(node, depth, visibleCams, searching) {
    const collapsed = !searching && state.collapsed.has(node.id);
    const counts = countsOf(visibleCams);
    const check = checkState(visibleCams);
    const title = check.disabled ? "Không có camera đang online"
      : (check.checked ? "Bỏ chọn " : "Chọn ") + check.online.length + " camera đang online " + (check.checked ? "khỏi bố cục" : "vào bố cục");
    let inner = "";
    if (node.level === "zone") {
      inner = '<div class="mon-cam-group" style="--depth:' + depth + '">' + visibleCams.map(camRow).join("") + "</div>";
    } else {
      node.children.forEach(function (child) {
        const cams = visibleCams.filter((c) => c[child.level + "Id"] === child.id);
        if (cams.length) inner += nodeHtml(child, depth + 1, cams, searching);
      });
    }
    return '<div class="mon-node' + (collapsed ? " is-collapsed" : "") + '" data-node="' + node.id + '" data-level="' + node.level + '">' +
      '<div class="mon-node-head" style="--depth:' + depth + '" role="treeitem" tabindex="0" aria-expanded="' + !collapsed + '">' +
      '<span class="mon-caret" aria-hidden="true">▼</span>' +
      '<span class="ioc-icon ioc-icon-md mon-node-icon ' + LEVEL_ICON[node.level] + '" aria-hidden="true"></span>' +
      '<span class="mon-node-text"><span class="mon-node-name">' + esc(node.name) + " (" + counts.all + ")</span>" +
      '<span class="mon-node-stats"><span class="is-on"><i class="dot dot-emerald"></i>' + counts.online + " Online</span>" +
      '<span class="is-off"><i class="dot dot-slate"></i>' + counts.offline + " Offline</span></span></span>" +
      '<input type="checkbox" class="mon-check" data-group-check title="' + title + '" aria-label="' + esc(title + " — " + node.name) + '"' +
      (check.checked ? " checked" : "") + (check.disabled ? " disabled" : "") + (check.partial ? " data-partial" : "") + " />" +
      "</div>" +
      '<div class="mon-node-body" role="group">' + inner + "</div></div>";
  }

  function offlineText(cam) {
    const minutes = Math.max(1, Math.floor((Date.now() - cam.offlineSince) / 60000));
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const nb = (text) => text.replace(/ /g, "\u00a0");
    if (days) return "Đã offline " + nb(days + " ngày " + hours + " giờ");
    if (hours) return "Đã offline " + nb(hours + " giờ " + (minutes % 60) + " phút");
    return "Đã offline " + nb(minutes + " phút");
  }

  function offlineSub(cam, cls) {
    if (cam.online) return "";
    const since = new Date(cam.offlineSince);
    const title = "Mất kết nối từ " + formatStamp(since);
    return '<span class="' + cls + '" title="' + title + '">' + offlineText(cam) + "</span>";
  }

  function camRow(cam) {
    const on = slotOf(cam.id) !== -1;
    return '<div class="mon-cam' + (on ? " is-assigned" : "") + '" data-cam="' + cam.id + '" draggable="true" role="treeitem" tabindex="0" title="' + esc(cam.name + " · " + cam.code) + '">' +
      '<input type="checkbox" class="mon-check" tabindex="-1" aria-label="Chọn ' + esc(cam.name) + '"' + (on ? " checked" : "") + " />" +
      '<span class="ioc-icon ioc-icon-md icon-video" aria-hidden="true"></span>' +
      '<span class="mon-cam-name">' + esc(cam.name) + "</span>" +
      '<span class="dot ' + (cam.online ? "dot-emerald" : "dot-slate") + '" title="' + (cam.online ? "Trực tuyến" : "Ngoại tuyến") + '"></span>' +
      offlineSub(cam, "mon-cam-sub") + "</div>";
  }

  function renderTree() {
    const scope = scopeCams();
    const visible = scope.filter((c) => matches(c, state.tree.status, state.tree.search));
    const searching = !!state.tree.search;
    const html = areas.map(function (area) {
      const cams = visible.filter((c) => c.areaId === area.id);
      return cams.length ? nodeHtml(area, 0, cams, searching) : "";
    }).join("");
    const tree = $("monTree");
    const scrollTop = tree.scrollTop;
    tree.innerHTML = html || '<div class="mon-empty">Không tìm thấy camera</div>';
    tree.scrollTop = scrollTop;
    tree.querySelectorAll("[data-partial]").forEach((el) => { el.indeterminate = true; });
    $("monCamCount").textContent = visible.length;
    renderSeg("tree", state.tree.status, countsOf(scope));
    $("monExpandAll").disabled = state.collapsed.size === 0;
    $("monCollapseAll").disabled = state.collapsed.size === nodeById.size;
  }

  /* ---------- Camera picker popover ---------- */
  function itemRow(cam, withCheck) {
    const on = slotOf(cam.id) !== -1;
    return '<div class="mon-item' + (on ? " is-assigned" : "") + '" data-cam="' + cam.id + '" draggable="true" tabindex="0">' +
      (withCheck ? '<span class="ioc-icon ioc-icon-sm icon-grip-vertical" aria-hidden="true"></span>' +
        '<input type="checkbox" class="mon-check" tabindex="-1" aria-label="Chọn ' + esc(cam.name) + '"' + (on ? " checked" : "") + " />" : "") +
      '<span class="dot ' + (cam.online ? "dot-emerald" : "dot-slate") + '" aria-hidden="true"></span>' +
      '<span class="mon-item-main"><span class="mon-item-top"><span class="mon-item-name">' + esc(cam.name) + '</span>' +
      '<span class="mon-item-code">' + esc(cam.code) + "</span></span>" +
      '<span class="mon-item-path"><span class="ioc-icon icon-map-pin" aria-hidden="true"></span><span>' +
      esc(cam.areaName + " › " + cam.centerName + " › " + cam.zoneName) + "</span></span>" +
      offlineSub(cam, "mon-item-sub") + "</span></div>";
  }

  function pickerCams() {
    return scopeCams().filter((c) => matches(c, state.picker.status, state.picker.search));
  }

  function renderPicker() {
    if ($("monPicker").hidden) return;
    const list = pickerCams();
    const box = $("monPickerList");
    const scrollTop = box.scrollTop;
    box.innerHTML = list.length ? list.map((c) => itemRow(c, true)).join("") : '<div class="mon-empty">Không tìm thấy camera</div>';
    box.scrollTop = scrollTop;
    renderSeg("picker", state.picker.status, countsOf(scopeCams()));
    $("monPickAll").disabled = !list.some((c) => slotOf(c.id) === -1) || state.slots.indexOf(null) === -1;
  }

  function togglePicker(open) {
    const pop = $("monPicker");
    const show = open === undefined ? pop.hidden : open;
    pop.hidden = !show;
    $("monPickerBtn").setAttribute("aria-expanded", String(show));
    if (show) {
      toggleLayoutPop(false);
      renderPicker();
      $("monPickerSearch").focus();
    }
  }

  /* ---------- Slot picker modal ---------- */
  function slotModalCams() {
    const m = state.slotModal;
    return cameras.filter((c) => inScope(c, m) && matches(c, "all", m.search));
  }

  function renderSlotModal() {
    const m = state.slotModal;
    fillLocationSelects(["monSlotArea", "monSlotCenter", "monSlotZone"], m);
    const list = slotModalCams();
    $("monSlotTitle").textContent = "Chọn camera · Ô #" + (m.index + 1);
    $("monSlotSub").textContent = list.length + " camera";
    $("monSlotList").innerHTML = list.length ? list.map((c) => itemRow(c, false)).join("") : '<div class="mon-empty">Không tìm thấy camera</div>';
  }

  function openSlotModal(index) {
    const m = state.slotModal;
    m.index = index;
    m.area = state.filter.area;
    m.center = state.filter.center;
    m.zone = state.filter.zone;
    m.search = "";
    $("monSlotSearch").value = "";
    renderSlotModal();
    $("monSlotModal").hidden = false;
    $("monSlotList").scrollTop = 0;
    $("monSlotSearch").focus();
  }

  /* ---------- Grid model ---------- */
  function placeCamera(camId, target) {
    if (!camById.has(camId)) return false;
    const from = slotOf(camId);
    if (target === undefined) {
      if (from !== -1) return true;
      target = state.active !== null && !state.slots[state.active] ? state.active : state.slots.indexOf(null);
      if (target === -1) {
        toast("Lưới đã đầy — tăng số ô hoặc gỡ bớt camera", "error");
        return false;
      }
    }
    if (from === target) return true;
    const previous = state.slots[target];
    state.slots[target] = camId;
    if (from !== -1) state.slots[from] = previous;
    state.page = null;
    state.active = null;
    return true;
  }

  function removeCamera(camId) {
    const i = slotOf(camId);
    if (i === -1) return;
    state.slots[i] = null;
    if (state.zoomed === i) state.zoomed = null;
    state.page = null;
  }

  function toggleCamera(camId) {
    if (slotOf(camId) !== -1) removeCamera(camId);
    else placeCamera(camId);
    refresh();
  }

  function addMany(list) {
    const pending = list.filter((c) => slotOf(c.id) === -1);
    let added = 0;
    pending.forEach(function (cam) {
      const i = state.slots.indexOf(null);
      if (i === -1) return;
      state.slots[i] = cam.id;
      added++;
    });
    if (added) state.page = null;
    if (added < pending.length) {
      toast(added ? "Đã thêm " + added + "/" + pending.length + " camera — lưới đã đầy" : "Lưới đã đầy — tăng số ô hoặc gỡ bớt camera", "error");
    }
    return added;
  }

  function toggleGroup(nodeId) {
    const node = nodeById.get(nodeId);
    if (!node) return;
    const visible = node.cams.filter((c) => inScope(c, state.filter) && matches(c, state.tree.status, state.tree.search));
    const check = checkState(visible);
    if (check.disabled) return;
    if (check.checked) check.online.forEach((c) => removeCamera(c.id));
    else addMany(check.online);
    refresh();
  }

  function setLayout(n) {
    const old = state.layout;
    state.layout = n;
    state.zoomed = null;
    state.active = null;
    if (state.page !== null) {
      loadPage(Math.floor((state.page * old) / n));
      return;
    }
    const kept = state.slots.slice(0, n);
    const dropped = state.slots.slice(n).filter(Boolean).length;
    state.slots = kept.concat(new Array(Math.max(0, n - kept.length)).fill(null));
    if (dropped) toast("Đã gỡ " + dropped + " camera không còn chỗ trong lưới " + GRID_LABELS[n]);
    refresh();
  }

  /* ---------- Grid rendering ---------- */
  function connect(camId) {
    if (connected.has(camId) || connecting.has(camId)) return;
    connecting.set(camId, setTimeout(function () {
      connecting.delete(camId);
      connected.add(camId);
      const i = slotOf(camId);
      const el = i === -1 ? null : document.querySelector('.mon-slot[data-slot="' + i + '"]');
      if (el) el.replaceWith(slotEl(i));
      tickClock();
    }, 450 + Math.random() * 700));
  }

  function slotEl(index) {
    const cam = camById.get(state.slots[index]);
    const el = document.createElement("div");
    el.className = "mon-slot" + (state.active === index ? " is-active" : "") + (state.zoomed === index ? " is-zoomed" : "");
    el.dataset.slot = index;

    if (!cam) {
      el.innerHTML = '<button type="button" class="mon-slot-empty" title="Chọn hoặc kéo thả camera vào khung ô giám sát">' +
        '<span class="ioc-icon icon-plus" aria-hidden="true"></span><span>Chọn Camera</span></button>';
      return el;
    }

    el.draggable = true;
    el.dataset.cam = cam.id;
    let body;
    if (!cam.online) {
      body = '<div class="mon-state is-offline"><span class="ioc-icon icon-video-off" aria-hidden="true"></span>' +
        "<span>Không có tín hiệu camera (Mất kết nối hoặc thiết bị ngoại tuyến)</span></div>";
    } else if (!connected.has(cam.id)) {
      connect(cam.id);
      body = '<div class="mon-state"><span class="mon-spinner" aria-hidden="true"></span><span>Đang kết nối luồng video...</span></div>';
    } else {
      const h = hashOf(cam.id);
      body = '<div class="mon-feed"><div class="mon-video" style="--hue:' + cam.hue + ";--speed:" + (7 + (h % 7)) + "s;--delay:-" + (h % 9) + 's">' +
        '<div class="mon-noise"></div></div></div><span class="mon-osd-ts" data-ts></span>';
    }

    const zoomed = state.zoomed === index;
    el.innerHTML = body +
      '<div class="mon-slot-tools">' +
      (cam.online ? '<button type="button" data-act="snapshot" title="Chụp ảnh (Snapshot)" aria-label="Chụp ảnh"><span class="ioc-icon ioc-icon-sm icon-aperture" aria-hidden="true"></span></button>' : "") +
      '<button type="button" data-act="zoom" title="' + (zoomed ? "Thu nhỏ" : "Phóng to ô") + '" aria-label="' + (zoomed ? "Thu nhỏ" : "Phóng to ô") + '"><span class="ioc-icon ioc-icon-sm ' + (zoomed ? "icon-minimize" : "icon-maximize") + '" aria-hidden="true"></span></button>' +
      '<button type="button" data-act="remove" title="Gỡ camera" aria-label="Gỡ camera"><span class="ioc-icon ioc-icon-sm icon-x" aria-hidden="true"></span></button>' +
      "</div>" +
      '<div class="mon-slot-bar"><span class="mon-slot-no">' + (index + 1) + "</span>" +
      '<span class="mon-slot-title" title="' + esc(cam.centerName + " › " + cam.zoneName) + '">' + esc(cam.name + " · " + cam.centerName) + "</span>" +
      (cam.online ? '<span class="mon-live-tag">LIVE</span>' : '<span class="dot dot-rose" aria-hidden="true"></span>') + "</div>";
    return el;
  }

  function renderGrid() {
    const grid = $("monGrid");
    grid.dataset.layout = state.layout;
    grid.classList.toggle("has-zoom", state.zoomed !== null);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < state.layout; i++) frag.appendChild(slotEl(i));
    grid.replaceChildren(frag);
    tickClock();
  }

  function tickClock() {
    const text = formatStamp(new Date());
    document.querySelectorAll("[data-ts]").forEach((el) => { el.textContent = text; });
  }

  function refresh() {
    renderGrid();
    renderToolbar();
    renderTree();
    renderPicker();
    persist();
  }

  /* ---------- Snapshot ---------- */
  function snapshot(index) {
    const cam = camById.get(state.slots[index]);
    const slot = document.querySelector('.mon-slot[data-slot="' + index + '"]');
    if (!cam || !slot) return;
    const flash = document.createElement("div");
    flash.className = "mon-flash";
    slot.appendChild(flash);
    setTimeout(() => flash.remove(), 400);

    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    const sky = ctx.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, "hsl(" + cam.hue + ",22%,30%)");
    sky.addColorStop(0.49, "hsl(" + cam.hue + ",16%,20%)");
    sky.addColorStop(0.5, "hsl(" + (cam.hue + 30) + ",10%,24%)");
    sky.addColorStop(1, "hsl(" + (cam.hue + 30) + ",8%,14%)");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = "#fff";
    ctx.font = "600 28px Inter, sans-serif";
    ctx.fillText(cam.name + " · " + cam.centerName, 32, 680);
    ctx.font = "24px ui-monospace, Menlo, monospace";
    ctx.textAlign = "right";
    ctx.fillText(formatStamp(new Date()), 1248, 48);

    const now = new Date();
    const link = document.createElement("a");
    link.download = cam.code + "_" + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + "_" +
      pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds()) + ".png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast("Đã chụp ảnh " + cam.name);
  }

  /* ---------- Saved layouts ---------- */
  function savedLayouts() {
    const list = readJSON(LAYOUTS_KEY, []);
    return Array.isArray(list) ? list.filter((l) => l && l.name && GRID_SIZES.indexOf(l.layout) !== -1) : [];
  }

  function storeLayouts(list) {
    localStorage.setItem(LAYOUTS_KEY, JSON.stringify(list));
  }

  const collapsedGroups = new Set();

  function layoutRow(l, nested) {
    return '<div class="mon-layout-item' + (nested ? " is-nested" : "") + '" role="option" tabindex="0" data-saved="' + l.index + '">' +
      '<span class="mon-layout-name" title="' + esc(l.name) + '">' + esc(l.name) + "</span>" +
      '<span class="mon-layout-chip">' + GRID_LABELS[l.layout] + "</span>" +
      '<button type="button" class="mon-icon-btn" data-rename="' + l.index + '" title="Đổi tên bố cục" aria-label="Đổi tên bố cục ' + esc(l.name) + '"><span class="ioc-icon ioc-icon-sm icon-pencil" aria-hidden="true"></span></button>' +
      '<button type="button" class="mon-icon-btn" data-delete="' + l.index + '" title="Xóa bố cục" aria-label="Xóa bố cục ' + esc(l.name) + '"><span class="ioc-icon ioc-icon-sm icon-trash-2" aria-hidden="true"></span></button></div>';
  }

  function renderLayoutList() {
    const q = $("monLayoutSearch").value.trim().toLowerCase();
    const list = savedLayouts().map((l, i) => Object.assign({ index: i }, l))
      .filter((l) => !q || l.name.toLowerCase().indexOf(q) !== -1 || (l.group || "").toLowerCase().indexOf(q) !== -1);
    const groups = new Map();
    list.forEach((l) => {
      const key = (l.group || "").trim();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    });
    let html = (groups.get("") || []).map((l) => layoutRow(l, false)).join("");
    Array.from(groups.keys()).filter(Boolean).sort((a, b) => a.localeCompare(b, "vi")).forEach(function (group) {
      const items = groups.get(group);
      const collapsed = collapsedGroups.has(group) && !q;
      html += '<button type="button" class="mon-layout-group' + (collapsed ? " is-collapsed" : "") + '" data-group="' + esc(group) + '" aria-expanded="' + !collapsed + '">' +
        '<span class="ioc-icon ioc-icon-sm icon-chevron-down" aria-hidden="true"></span>' +
        '<span class="ioc-icon ioc-icon-sm icon-folder" aria-hidden="true"></span><span>' + esc(group) + '</span><span class="count">' + items.length + "</span></button>" +
        (collapsed ? "" : items.map((l) => layoutRow(l, true)).join(""));
    });
    $("monLayoutList").innerHTML = html || '<div class="mon-empty">' + (q ? "Không tìm thấy bố cục" : "Chưa có bố cục nào được lưu") + "</div>";
  }

  function toggleLayoutPop(open) {
    const pop = $("monLayoutPop");
    const show = open === undefined ? pop.hidden : open;
    pop.hidden = !show;
    $("monLayoutBtn").setAttribute("aria-expanded", String(show));
    if (show) {
      togglePicker(false);
      $("monLayoutSearch").value = "";
      renderLayoutList();
      $("monLayoutSearch").focus();
    }
  }

  function applySavedLayout(layout) {
    state.layout = layout.layout;
    state.slots = new Array(state.layout).fill(null);
    (layout.slots || []).slice(0, state.layout).forEach((id, i) => { if (camById.has(id)) state.slots[i] = id; });
    state.page = null;
    state.active = null;
    state.zoomed = null;
    refresh();
    toast("Đã mở bố cục " + layout.name);
  }

  function openSaveModal() {
    toggleLayoutPop(false);
    togglePicker(false);
    $("monSaveName").value = "";
    $("monSaveGroup").value = "";
    $("monSaveSubmit").disabled = true;
    $("monSaveSummary").textContent = "Lưới: " + GRID_LABELS[state.layout] + " • " + assignedCount() + " camera";
    const groups = Array.from(new Set(savedLayouts().map((l) => l.group).filter(Boolean)));
    $("monGroupList").innerHTML = groups.map((g) => '<option value="' + esc(g) + '"></option>').join("");
    $("monSaveModal").hidden = false;
    $("monSaveName").focus();
  }

  /* ---------- Panels & fullscreen ---------- */
  function applyPanels() {
    const shell = $("monShell");
    shell.classList.toggle("cams-hidden", state.camsHidden);
    shell.classList.toggle("fit-contain", state.fit === "contain");

    const camsBtn = $("monSidebarToggle");
    const camsLabel = state.camsHidden ? "Mở danh sách camera" : "Ẩn danh sách camera";
    camsBtn.title = camsLabel;
    camsBtn.setAttribute("aria-label", camsLabel);
    camsBtn.setAttribute("aria-pressed", String(!state.camsHidden));
    camsBtn.classList.toggle("is-on", !state.camsHidden);

    const fitBtn = $("monFitBtn");
    const fitLabel = state.fit === "contain" ? "Tỉ lệ chuẩn video (Contain)" : "Dãn đầy khung video (Fill)";
    fitBtn.title = fitLabel;
    fitBtn.setAttribute("aria-label", fitLabel);
    fitBtn.classList.toggle("is-on", state.fit === "contain");
  }

  function syncFullscreen() {
    const active = document.fullscreenElement === $("monShell");
    const btn = $("monFullscreenBtn");
    const label = active ? "Thoát toàn màn hình" : "Toàn màn hình";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.querySelector(".ioc-icon").className = "ioc-icon ioc-icon-md " + (active ? "icon-minimize-2" : "icon-maximize-2");
    const host = active ? $("monShell") : document.body;
    ["monSlotModal", "monSaveModal", "monToasts"].forEach((id) => host.appendChild($(id)));
  }

  function makeNoise() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    $("monShell").style.setProperty("--mon-noise", "url(" + canvas.toDataURL() + ")");
  }

  /* ---------- Event wiring ---------- */
  function debounce(fn, ms) {
    let t;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  function bindDragSource(el) {
    el.addEventListener("dragstart", function (e) {
      const row = e.target.closest("[data-cam]");
      if (!row) return;
      e.dataTransfer.setData("text/x-camera", row.dataset.cam);
      e.dataTransfer.effectAllowed = "copyMove";
    });
  }

  function bind() {
    // Toolbar location filters
    bindLocationSelects(["monFilterArea", "monFilterCenter", "monFilterZone"], state.filter, function () {
      fillLocationSelects(["monFilterArea", "monFilterCenter", "monFilterZone"], state.filter);
      if (state.page !== null) state.page = null;
      renderToolbar();
      renderTree();
      renderPicker();
    });

    // Pager
    $("monPagePrev").addEventListener("click", () => state.page !== null && loadPage(state.page - 1));
    $("monPageNext").addEventListener("click", () => loadPage(state.page === null ? 0 : state.page + 1));

    // Grid size
    $("monGridSelect").addEventListener("change", function () { setLayout(Number(this.value)); });

    // Status segments
    document.querySelectorAll("[data-seg]").forEach(function (seg) {
      seg.addEventListener("click", function (e) {
        const btn = e.target.closest("[data-status]");
        if (!btn) return;
        if (seg.dataset.seg === "tree") {
          state.tree.status = btn.dataset.status;
          renderTree();
        } else {
          state.picker.status = btn.dataset.status;
          renderPicker();
        }
      });
    });

    // Tree
    $("monCamSearch").addEventListener("input", debounce(function () {
      state.tree.search = $("monCamSearch").value.trim().toLowerCase();
      renderTree();
    }, 120));
    $("monExpandAll").addEventListener("click", function () { state.collapsed.clear(); renderTree(); persist(); });
    $("monCollapseAll").addEventListener("click", function () {
      nodeById.forEach((n) => state.collapsed.add(n.id));
      renderTree();
      persist();
    });

    const tree = $("monTree");
    tree.addEventListener("click", function (e) {
      const node = e.target.closest(".mon-node");
      if (e.target.matches("[data-group-check]")) {
        e.preventDefault();
        toggleGroup(node.dataset.node);
        return;
      }
      const row = e.target.closest("[data-cam]");
      if (row) {
        e.preventDefault();
        toggleCamera(row.dataset.cam);
        return;
      }
      const head = e.target.closest(".mon-node-head");
      if (head && node && !state.tree.search) {
        const id = node.dataset.node;
        if (state.collapsed.has(id)) state.collapsed.delete(id);
        else state.collapsed.add(id);
        renderTree();
        persist();
      }
    });
    tree.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".mon-node-head, [data-cam]")) {
        e.preventDefault();
        e.target.click();
      }
    });
    bindDragSource(tree);

    // Camera picker popover
    $("monPickerBtn").addEventListener("click", function (e) { e.stopPropagation(); togglePicker(); });
    $("monPickerSearch").addEventListener("input", debounce(function () {
      state.picker.search = $("monPickerSearch").value.trim().toLowerCase();
      renderPicker();
    }, 120));
    $("monPickerList").addEventListener("click", function (e) {
      const row = e.target.closest("[data-cam]");
      if (!row) return;
      e.preventDefault();
      toggleCamera(row.dataset.cam);
    });
    $("monPickerList").addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-cam]")) { e.preventDefault(); e.target.click(); }
    });
    bindDragSource($("monPickerList"));
    $("monPickAll").addEventListener("click", function () {
      if (addMany(pickerCams())) refresh();
    });
    $("monPickNone").addEventListener("click", function () {
      state.slots = new Array(state.layout).fill(null);
      state.page = null;
      state.zoomed = null;
      state.active = null;
      refresh();
    });

    // Slot picker modal
    bindLocationSelects(["monSlotArea", "monSlotCenter", "monSlotZone"], state.slotModal, renderSlotModal);
    $("monSlotSearch").addEventListener("input", debounce(function () {
      state.slotModal.search = $("monSlotSearch").value.trim().toLowerCase();
      renderSlotModal();
    }, 120));
    $("monSlotList").addEventListener("click", function (e) {
      const row = e.target.closest("[data-cam]");
      if (!row) return;
      placeCamera(row.dataset.cam, state.slotModal.index);
      $("monSlotModal").hidden = true;
      refresh();
    });
    $("monSlotList").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.matches("[data-cam]")) e.target.click();
    });

    // Grid
    const grid = $("monGrid");
    grid.addEventListener("click", function (e) {
      const slot = e.target.closest(".mon-slot");
      if (!slot) return;
      const index = Number(slot.dataset.slot);
      const act = e.target.closest("[data-act]");
      if (act) {
        if (act.dataset.act === "remove") { removeCamera(state.slots[index]); refresh(); }
        else if (act.dataset.act === "zoom") { state.zoomed = state.zoomed === index ? null : index; renderGrid(); }
        else if (act.dataset.act === "snapshot") snapshot(index);
        return;
      }
      if (!slot.dataset.cam) {
        openSlotModal(index);
        return;
      }
      state.active = state.active === index ? null : index;
      grid.querySelectorAll(".mon-slot").forEach((s) => s.classList.toggle("is-active", Number(s.dataset.slot) === state.active));
    });
    grid.addEventListener("dblclick", function (e) {
      const slot = e.target.closest(".mon-slot[data-cam]");
      if (!slot || e.target.closest("[data-act]")) return;
      const index = Number(slot.dataset.slot);
      state.zoomed = state.zoomed === index ? null : index;
      renderGrid();
    });
    grid.addEventListener("dragstart", function (e) {
      const slot = e.target.closest(".mon-slot[data-cam]");
      if (!slot) return;
      e.dataTransfer.setData("text/x-slot", slot.dataset.slot);
      e.dataTransfer.effectAllowed = "move";
    });
    grid.addEventListener("dragover", function (e) {
      const slot = e.target.closest(".mon-slot");
      if (!slot) return;
      e.preventDefault();
      grid.querySelectorAll(".is-drop").forEach((s) => s !== slot && s.classList.remove("is-drop"));
      slot.classList.add("is-drop");
    });
    grid.addEventListener("dragleave", function (e) {
      const slot = e.target.closest(".mon-slot");
      if (slot && !slot.contains(e.relatedTarget)) slot.classList.remove("is-drop");
    });
    grid.addEventListener("drop", function (e) {
      const slot = e.target.closest(".mon-slot");
      if (!slot) return;
      e.preventDefault();
      slot.classList.remove("is-drop");
      const index = Number(slot.dataset.slot);
      const camId = e.dataTransfer.getData("text/x-camera");
      const from = e.dataTransfer.getData("text/x-slot");
      if (camId) placeCamera(camId, index);
      else if (from !== "" && Number(from) !== index) {
        const a = Number(from);
        const tmp = state.slots[a];
        state.slots[a] = state.slots[index];
        state.slots[index] = tmp;
        state.page = null;
      }
      refresh();
    });

    // Saved layouts
    $("monLayoutBtn").addEventListener("click", function (e) { e.stopPropagation(); toggleLayoutPop(); });
    $("monLayoutSearch").addEventListener("input", renderLayoutList);
    $("monLayoutList").addEventListener("click", function (e) {
      const list = savedLayouts();
      const del = e.target.closest("[data-delete]");
      const ren = e.target.closest("[data-rename]");
      const group = e.target.closest("[data-group]");
      const item = e.target.closest("[data-saved]");
      if (del) {
        const l = list[Number(del.dataset.delete)];
        if (l && window.confirm('Xóa bố cục "' + l.name + '"?')) {
          list.splice(Number(del.dataset.delete), 1);
          storeLayouts(list);
          renderLayoutList();
          toast("Đã xóa bố cục " + l.name);
        }
      } else if (ren) {
        const l = list[Number(ren.dataset.rename)];
        const name = l && window.prompt("Đổi tên bố cục", l.name);
        if (name && name.trim()) {
          l.name = name.trim().slice(0, 60);
          storeLayouts(list);
          renderLayoutList();
        }
      } else if (group) {
        const key = group.dataset.group;
        if (collapsedGroups.has(key)) collapsedGroups.delete(key);
        else collapsedGroups.add(key);
        renderLayoutList();
      } else if (item) {
        const l = list[Number(item.dataset.saved)];
        if (l) {
          toggleLayoutPop(false);
          applySavedLayout(l);
        }
      }
    });
    $("monLayoutList").addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-saved]")) { e.preventDefault(); e.target.click(); }
    });

    $("monSaveLayoutBtn").addEventListener("click", openSaveModal);
    $("monSaveName").addEventListener("input", function () { $("monSaveSubmit").disabled = !this.value.trim(); });
    $("monSaveForm").addEventListener("submit", function (e) {
      e.preventDefault();
      const name = $("monSaveName").value.trim();
      if (!name) return;
      const group = $("monSaveGroup").value.trim().replace(/\s*\/\s*/g, "/");
      const list = savedLayouts();
      const entry = { name: name, group: group, layout: state.layout, slots: state.slots.slice() };
      const existing = list.findIndex((l) => l.name.toLowerCase() === name.toLowerCase() && (l.group || "") === group);
      if (existing !== -1) list[existing] = entry;
      else list.push(entry);
      storeLayouts(list);
      $("monSaveModal").hidden = true;
      toast((existing !== -1 ? "Đã cập nhật bố cục " : "Đã lưu bố cục ") + name);
    });

    // Modals: close buttons / backdrop
    ["monSlotModal", "monSaveModal"].forEach(function (id) {
      $(id).addEventListener("click", function (e) {
        if (e.target === this || e.target.closest("[data-close]")) this.hidden = true;
      });
    });

    // Outside click closes popovers
    document.addEventListener("click", function (e) {
      // Clicks inside a popover re-render it; a detached target still belongs to that popover.
      if (!e.target.isConnected) return;
      if (!$("monPicker").hidden && !e.target.closest("#monPicker, #monPickerBtn")) togglePicker(false);
      if (!$("monLayoutPop").hidden && !e.target.closest("#monLayoutPop, #monLayoutBtn")) toggleLayoutPop(false);
    });

    // Toolbar actions
    $("monRefreshBtn").addEventListener("click", function () {
      const icon = this.querySelector(".ioc-icon");
      icon.classList.add("ioc-icon-spin");
      setTimeout(() => icon.classList.remove("ioc-icon-spin"), 800);
      connecting.forEach((t) => clearTimeout(t));
      connecting.clear();
      connected.clear();
      renderGrid();
    });
    $("monFitBtn").addEventListener("click", function () {
      state.fit = state.fit === "fill" ? "contain" : "fill";
      applyPanels();
      persist();
    });
    $("monFullscreenBtn").addEventListener("click", function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if ($("monShell").requestFullscreen) $("monShell").requestFullscreen().catch(() => toast("Trình duyệt không cho phép toàn màn hình", "error"));
    });
    document.addEventListener("fullscreenchange", syncFullscreen);
    $("monSidebarToggle").addEventListener("click", function () {
      state.camsHidden = !state.camsHidden;
      applyPanels();
      persist();
    });
    $("monDrawerBackdrop").addEventListener("click", function () {
      state.camsHidden = true;
      applyPanels();
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("monSaveModal").hidden) $("monSaveModal").hidden = true;
      else if (!$("monSlotModal").hidden) $("monSlotModal").hidden = true;
      else if (!$("monPicker").hidden) togglePicker(false);
      else if (!$("monLayoutPop").hidden) toggleLayoutPop(false);
      else if (state.zoomed !== null) { state.zoomed = null; renderGrid(); }
    });
  }

  /* ---------- Init ---------- */
  /* ---------- Deep link from the dashboard: ?center=<id> opens every camera of that center ---------- */
  function openCenterFromUrl() {
    const centerId = new URLSearchParams(location.search).get("center");
    if (!centerId) return false;
    const node = nodeById.get("center:" + centerId);
    if (!node) {
      const info = ((window.IOCDashboardData && window.IOCDashboardData.centers) || []).find((c) => c.id === centerId);
      toast((info ? info.name : "Trung tâm") + " chưa có camera để giám sát", "error");
      return false;
    }
    state.filter = { area: node.parent.id, center: node.id, zone: "" };
    state.collapsed.delete(node.parent.id);
    state.collapsed.delete(node.id);
    // Smallest grid that fits every camera; larger centers are split across pages.
    const total = node.cams.length;
    state.layout = GRID_SIZES.find((n) => n >= total) || GRID_SIZES[GRID_SIZES.length - 1];
    return node;
  }

  document.addEventListener("DOMContentLoaded", function () {
    window.IOCLayout.init();
    buildCameras();
    restore();
    makeNoise();
    const deepLink = openCenterFromUrl();
    fillLocationSelects(["monFilterArea", "monFilterCenter", "monFilterZone"], state.filter);
    applyPanels();
    bind();
    if (deepLink) {
      loadPage(0);
      const pages = Math.ceil(deepLink.cams.length / state.layout);
      toast("Đang mở " + deepLink.cams.length + " camera · " + deepLink.name + (pages > 1 ? " (trang 1/" + pages + ")" : ""));
    } else {
      refresh();
    }
    setInterval(tickClock, 1000);
  });
})();
