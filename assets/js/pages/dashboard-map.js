(function () {
  const TILE_SIZE = 256;
  const MIN_ZOOM = 8;
  const MAX_ZOOM = 14;
  const DETAIL_ZOOM = 11;
  const CLUSTER_TRANSITION_RANGE = 0.6;
  const OVERVIEW_ZOOM = DETAIL_ZOOM - CLUSTER_TRANSITION_RANGE / 2;
  const HOME = [10.76, 106.85];
  // Illustrative coverage outline in latitude/longitude order.
  const COVERAGE = [
    [11.29, 106.40], [11.33, 106.48], [11.31, 106.54], [11.39, 106.63],
    [11.35, 106.70], [11.29, 106.72], [11.30, 106.82], [11.22, 106.81],
    [11.18, 106.89], [11.09, 106.86], [11.03, 106.90], [10.97, 106.80],
    [10.86, 106.85], [10.80, 106.79], [10.72, 106.84], [10.70, 106.94],
    [10.62, 107.01], [10.65, 107.10], [10.61, 107.19], [10.64, 107.27],
    [10.58, 107.34], [10.57, 107.41], [10.49, 107.42], [10.44, 107.37],
    [10.37, 107.39], [10.31, 107.32], [10.32, 107.25], [10.24, 107.19],
    [10.28, 107.13], [10.29, 107.05], [10.37, 107.00], [10.40, 106.90],
    [10.48, 106.91], [10.50, 106.83], [10.59, 106.77], [10.60, 106.67],
    [10.66, 106.62], [10.67, 106.55], [10.74, 106.47], [10.83, 106.49],
    [10.89, 106.40], [10.97, 106.44], [11.03, 106.37], [11.11, 106.44],
    [11.16, 106.39], [11.22, 106.44],
  ];

  function project([latitude, longitude], zoom) {
    const size = TILE_SIZE * 2 ** zoom;
    const sine = Math.sin(latitude * Math.PI / 180);
    return [(longitude + 180) / 360 * size, (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size];
  }

  function unproject([x, y], zoom) {
    const size = TILE_SIZE * 2 ** zoom;
    return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / size))) * 180 / Math.PI, x / size * 360 - 180];
  }

  function init() {
    const $ = (id) => document.getElementById(id);
    const { areas, centers } = window.IOCDashboardData;
    const map = $("dashboardMap");
    const tiles = $("dashboardMapTiles");
    const regions = $("dashboardMapRegions");
    const markers = $("dashboardMapMarkers");
    const clusterIcon = $("dashboardMapClusterIcon").content.querySelector("svg");
    const details = $("dashboardMapDetails");
    const status = $("mapLoadStatus");
    const action = $("dashboardMapAction");
    const body = $("dashboardMapBody");
    const select = $("dashboardCenter");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const markerNodes = new Map();
    const pointers = new Map();
    let currentTiles = null;
    let fallbackTiles = null;
    let zoom = map.clientWidth >= 650 ? 9 : MIN_ZOOM;
    let location = HOME;
    let areaId = "";
    let pinned = null;
    let hovered = null;
    let drawFrame = 0;
    let pinch = 0;
    let wheelZoom = null;
    let clusterZoom = null;

    select.append(new Option("Tất cả khu vực (" + centers.length + ")", ""));
    for (const area of areas) {
      const group = document.createElement("optgroup");
      group.label = area.name;
      group.append(...area.centers.map((center) => new Option(center.name, center.id)));
      select.append(group);
    }

    function resetView() {
      areaId = "";
      pinned = hovered = null;
      location = HOME;
      wheelZoom = null;
      clusterZoom = null;
      zoom = map.clientWidth >= 650 ? 9 : MIN_ZOOM;
      select.value = "";
    }

    function scheduleDraw() {
      if (drawFrame) return;
      drawFrame = requestAnimationFrame((time) => {
        drawFrame = 0;
        if (wheelZoom) advanceWheelZoom(time);
        if (clusterZoom) advanceClusterZoom(time);
        draw();
        if (wheelZoom || clusterZoom) scheduleDraw();
      });
    }

    function createTileLayer(level) {
      const [x, y] = project(location, level);
      const element = document.createElement("div");
      element.className = "map-tile-layer";
      return { level, element, nodes: new Map(), x: Math.floor(x), y: Math.floor(y) };
    }

    function positionTileLayer(layer, left, top) {
      const scale = 2 ** (zoom - layer.level);
      const x = layer.x * scale - left;
      const y = layer.y * scale - top;
      layer.element.style.transform = "translate(" + x + "px, " + y + "px) scale(" + scale + ")";
      return scale;
    }

    function drawTiles(left, top, width, height) {
      // Keep the current map tiles moving with the camera until the short cluster animation ends.
      if (clusterZoom && currentTiles) {
        if (fallbackTiles) positionTileLayer(fallbackTiles, left, top);
        positionTileLayer(currentTiles, left, top);
        return;
      }
      const level = Math.round(zoom);
      if (currentTiles?.level !== level) {
        const next = fallbackTiles?.level === level ? fallbackTiles : createTileLayer(level);
        fallbackTiles = fallbackTiles === next ? currentTiles : (fallbackTiles || currentTiles);
        currentTiles = next;
        tiles.replaceChildren(...(fallbackTiles ? [fallbackTiles.element] : []), currentTiles.element);
      }

      if (fallbackTiles) positionTileLayer(fallbackTiles, left, top);
      const scale = positionTileLayer(currentTiles, left, top);
      const step = TILE_SIZE * scale;
      const { element, nodes, x: originX, y: originY } = currentTiles;
      const wanted = new Set();
      const across = 2 ** level;
      for (let x = Math.floor(left / step); x < Math.ceil((left + width) / step); x++) {
        for (let y = Math.max(0, Math.floor(top / step)); y < Math.min(across, Math.ceil((top + height) / step)); y++) {
          const key = x + "/" + y;
          wanted.add(key);
          if (nodes.has(key)) continue;
          const tile = document.createElement("img");
          tile.alt = "";
          tile.draggable = false;
          tile.width = tile.height = TILE_SIZE;
          tile.style.left = x * TILE_SIZE - originX + "px";
          tile.style.top = y * TILE_SIZE - originY + "px";
          tile.src = map.dataset.tileUrl.replace("{z}", level).replace("{x}", (x % across + across) % across).replace("{y}", y);
          tile.addEventListener("load", updateTileStatus);
          tile.addEventListener("error", updateTileStatus);
          nodes.set(key, tile);
          element.append(tile);
        }
      }
      for (const [key, tile] of nodes) {
        if (wanted.has(key)) continue;
        tile.remove();
        nodes.delete(key);
      }
      updateTileStatus();
    }

    function updateTileStatus() {
      const visible = [...currentTiles.nodes.values()];
      if (fallbackTiles && visible.length && visible.every((tile) => tile.naturalWidth > 0)) {
        fallbackTiles.element.remove();
        fallbackTiles = null;
      }
      status.hidden = !visible.length || !visible.every((tile) => tile.complete && tile.naturalWidth === 0);
    }

    function drawCoverage(width, height, point) {
      const ratio = window.devicePixelRatio || 1;
      const canvasWidth = Math.round(width * ratio);
      const canvasHeight = Math.round(height * ratio);
      if (regions.width !== canvasWidth || regions.height !== canvasHeight) {
        regions.width = canvasWidth;
        regions.height = canvasHeight;
      }
      const ctx = regions.getContext("2d");
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.beginPath();
      COVERAGE.forEach((position, index) => {
        const [x, y] = point(position);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = "#38bdf836";
      ctx.strokeStyle = "#bae6fbe6";
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.fill();
      ctx.stroke();
    }

    function renderDetails() {
      const center = hovered || pinned;
      details.hidden = !center;
      if (!center) {
        details.replaceChildren();
        return;
      }
      if (details.dataset.center === center.id && details.childElementCount) return;
      details.dataset.center = center.id;
      const header = document.createElement("div");
      header.className = "map-popover-header";
      const title = document.createElement("h4");
      title.textContent = center.name;
      const active = document.createElement("span");
      active.className = { active: "text-emerald", off: "text-muted", lost: "text-rose" }[center.status];
      active.textContent = window.IOCDashboardData.STATUS_LABELS[center.status];
      header.append(title, active);
      const stats = document.createElement("dl");
      const lastOnline = center.daysOffline === null ? "Chưa từng kết nối" :
        center.daysOffline ? center.daysOffline + " ngày trước" : "Đang online";
      for (const [label, value] of [["Tổng Camera", center.total], ["Cam hoạt động", center.online], ["Cam mất kết nối", center.offline], ["Online lần cuối", lastOnline]]) {
        const name = document.createElement("dt");
        const count = document.createElement("dd");
        name.textContent = label;
        count.textContent = value;
        stats.append(name, count);
      }
      details.replaceChildren(header, stats);
    }

    function showArea(area) {
      areaId = area.id;
      pinned = hovered = null;
      select.value = "";
      wheelZoom = null;
      const targetZoom = Math.max(zoom, DETAIL_ZOOM);
      if (reducedMotion.matches) {
        clusterZoom = null;
        location = area.origin;
        zoom = targetZoom;
      } else {
        clusterZoom = {
          from: project(location, 0),
          to: project(area.origin, 0),
          startZoom: zoom,
          targetZoom,
          startTime: null,
          progress: 0,
        };
      }
      map.focus({ preventScroll: true });
      scheduleDraw();
    }

    function advanceClusterZoom(time) {
      clusterZoom.startTime ??= time;
      const progress = reducedMotion.matches ? 1 : Math.min((time - clusterZoom.startTime) / 400, 1);
      clusterZoom.progress = progress;
      const eased = 1 - (1 - progress) ** 3;
      const { from, to, startZoom, targetZoom } = clusterZoom;
      location = unproject(from.map((value, index) => value + (to[index] - value) * eased), 0);
      zoom = startZoom + (targetZoom - startZoom) * eased;
      if (progress === 1) clusterZoom = null;
    }

    function marker(entry, cluster) {
      const button = document.createElement("button");
      button.type = "button";
      if (cluster) {
        button.className = "map-marker map-cluster";
        const count = document.createElement("span");
        count.textContent = String(entry.centers.length);
        button.append(clusterIcon.cloneNode(true), count);
        button.setAttribute("aria-label", entry.name + ", " + entry.centers.length + " trung tâm");
        button.addEventListener("click", () => showArea(entry));
      } else {
        const aria = entry.name + " · " + window.IOCDashboardData.STATUS_LABELS[entry.status];
        button.className = "map-marker map-dot";
        button.classList.toggle("map-dot-active", entry.status === "active");
        button.classList.toggle("map-dot-off", entry.status === "off");
        button.setAttribute("aria-label", aria);
        button.title = entry.name;
        button.addEventListener("pointerenter", () => {
          if (pointers.size) return;
          hovered = entry;
          renderDetails();
        });
        button.addEventListener("pointerleave", () => {
          hovered = null;
          renderDetails();
        });
        button.addEventListener("click", () => {
          pinned = entry;
          hovered = null;
          scheduleDraw();
        });
      }
      return button;
    }

    function drawMarkers(point) {
      const wanted = new Set();
      const detail = clusterZoom ? clusterZoom.progress : areaId ? 1 :
        reducedMotion.matches ? Number(zoom >= DETAIL_ZOOM) :
          Math.max(0, Math.min(1, (zoom - OVERVIEW_ZOOM) / CLUSTER_TRANSITION_RANGE));
      const spread = 1 - (1 - detail) ** 2;
      const groups = areaId ? areas.filter((area) => area.id === areaId) : areas;

      function place(entry, isCluster, x, y, opacity, scale, interactive) {
        const key = isCluster ? "area/" + entry.id : entry.id;
        wanted.add(key);
        let button = markerNodes.get(key);
        if (!button) {
          button = marker(entry, isCluster);
          markerNodes.set(key, button);
          markers.append(button);
        }
        button.style.left = x + "px";
        button.style.top = y + "px";
        button.style.opacity = String(opacity);
        button.style.setProperty("--marker-scale", String(scale));
        button.inert = !interactive;
        if (!isCluster) button.setAttribute("aria-pressed", String(pinned === entry));
      }

      for (const area of groups) {
        const [originX, originY] = point(area.origin);
        if (detail === 0) {
          if (!clusterZoom) place(area, true, originX, originY, 1, 1, true);
          continue;
        }
        for (const center of area.centers) {
          if (select.value && center.id !== select.value) continue;
          const [x, y] = point(center.position);
          place(center, false, originX + (x - originX) * spread, originY + (y - originY) * spread,
            detail, 0.55 + 0.45 * spread, detail >= 0.5);
        }
      }
      for (const [key, button] of markerNodes) {
        if (wanted.has(key)) continue;
        button.remove();
        markerNodes.delete(key);
      }
    }

    function draw() {
      const width = map.clientWidth;
      const height = map.clientHeight;
      if (!width || !height) return;
      const center = project(location, zoom);
      const left = center[0] - width / 2;
      const top = center[1] - height / 2;
      const point = (position) => {
        const [x, y] = project(position, zoom);
        return [x - left, y - top];
      };
      drawTiles(left, top, width, height);
      drawCoverage(width, height, point);
      drawMarkers(point);
      renderDetails();
      $("mapZoomIn").disabled = zoom >= MAX_ZOOM;
      $("mapZoomOut").disabled = zoom <= MIN_ZOOM;
      action.textContent = areaId || pinned ? "Quay lại" : "Thu gọn bản đồ";
    }

    function clampZoom(next) {
      return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
    }

    function applyZoom(next, anchorX, anchorY) {
      if (next === zoom) return;
      const old = project(location, zoom);
      const scale = 2 ** (next - zoom);
      location = unproject([(old[0] + anchorX) * scale - anchorX, (old[1] + anchorY) * scale - anchorY], next);
      zoom = next;
      if (zoom <= OVERVIEW_ZOOM && !select.value) {
        areaId = "";
        pinned = hovered = null;
      }
    }

    function setZoom(next, anchorX = 0, anchorY = 0) {
      wheelZoom = null;
      clusterZoom = null;
      applyZoom(clampZoom(next), anchorX, anchorY);
      scheduleDraw();
    }

    function advanceWheelZoom(time) {
      const { target, anchor, lastFrame } = wheelZoom;
      const remaining = target - zoom;
      if (reducedMotion.matches || Math.abs(remaining) < 0.002) {
        applyZoom(target, ...anchor);
        wheelZoom = null;
        return;
      }
      const elapsed = lastFrame === null ? 16 : Math.min(time - lastFrame, 64);
      applyZoom(zoom + remaining * (1 - Math.exp(-elapsed / 38)), ...anchor);
      wheelZoom.lastFrame = time;
    }

    function pan(dx, dy) {
      wheelZoom = null;
      clusterZoom = null;
      const [x, y] = project(location, zoom);
      const [latitude, longitude] = unproject([x - dx, y - dy], zoom);
      location = [Math.max(-82, Math.min(82, latitude)), ((longitude + 540) % 360) - 180];
      scheduleDraw();
    }

    const mapPoint = (event) => {
      const rect = map.getBoundingClientRect();
      return [event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2];
    };

    const pinchDistance = () => {
      const [first, second] = pointers.values();
      return Math.hypot(first[0] - second[0], first[1] - second[1]);
    };

    map.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.target.closest("button, a, .map-popover")) return;
      pointers.set(event.pointerId, mapPoint(event));
      if (pointers.size === 2) pinch = pinchDistance();
      map.setPointerCapture(event.pointerId);
      map.classList.add("is-panning");
    });
    map.addEventListener("pointermove", (event) => {
      const old = pointers.get(event.pointerId);
      if (!old) return;
      const point = mapPoint(event);
      pointers.set(event.pointerId, point);
      if (pointers.size === 1) pan(point[0] - old[0], point[1] - old[1]);
      if (pointers.size === 2 && pinch > 0) {
        const distance = pinchDistance();
        if (distance > pinch * 1.35 || distance < pinch / 1.35) {
          const [first, second] = pointers.values();
          setZoom(zoom + (distance > pinch ? 1 : -1), (first[0] + second[0]) / 2, (first[1] + second[1]) / 2);
          pinch = distance;
        }
      }
    });
    function endPan(event) {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (!pointers.size) map.classList.remove("is-panning");
    }
    map.addEventListener("pointerup", endPan);
    map.addEventListener("lostpointercapture", endPan);
    map.addEventListener("wheel", (event) => {
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? map.clientHeight : 1;
      const delta = Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY * unit) / 280, 0.65);
      const pending = wheelZoom?.target ?? zoom;
      const target = clampZoom(pending - delta);
      if (!wheelZoom && target === pending && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      clusterZoom = null;
      wheelZoom = { target, anchor: mapPoint(event), lastFrame: wheelZoom?.lastFrame ?? null };
      scheduleDraw();
    }, { passive: false });
    map.addEventListener("dblclick", (event) => {
      if (!event.target.closest("button, a, .map-popover")) setZoom(zoom + 1, ...mapPoint(event));
    });
    map.addEventListener("keydown", (event) => {
      if (event.target !== map) return;
      const arrows = { ArrowUp: [0, 60], ArrowDown: [0, -60], ArrowLeft: [60, 0], ArrowRight: [-60, 0] };
      if (arrows[event.key]) pan(...arrows[event.key]);
      else if (event.key === "+" || event.key === "=") setZoom(zoom + 1);
      else if (event.key === "-") setZoom(zoom - 1);
      else if (event.key === "Escape") {
        resetView();
        scheduleDraw();
      } else return;
      event.preventDefault();
    });

    $("mapZoomIn").addEventListener("click", () => setZoom(zoom + 1));
    $("mapZoomOut").addEventListener("click", () => setZoom(zoom - 1));
    select.addEventListener("change", () => {
      const center = centers.find((entry) => entry.id === select.value);
      if (center) {
        body.hidden = false;
        action.setAttribute("aria-expanded", "true");
        areaId = center.area;
        pinned = center;
        hovered = null;
        location = center.position;
        wheelZoom = null;
        clusterZoom = null;
        zoom = DETAIL_ZOOM;
      } else resetView();
      scheduleDraw();
    });
    action.addEventListener("click", () => {
      if (!body.hidden && (areaId || pinned)) resetView();
      else body.hidden = !body.hidden;
      action.setAttribute("aria-expanded", String(!body.hidden));
      action.textContent = body.hidden ? "Mở bản đồ" : "Thu gọn bản đồ";
      scheduleDraw();
    });
    action.setAttribute("aria-controls", body.id);
    action.setAttribute("aria-expanded", "true");
    new ResizeObserver(scheduleDraw).observe(map);
    scheduleDraw();
  }

  window.IOCDashboardMap = { init };
})();
