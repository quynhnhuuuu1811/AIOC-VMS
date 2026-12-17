// Dashboard snapshot with illustrative positions for the map.
// Each center: [id, name, cameras online, cameras off (< 7 days), cameras lost (off ≥ 7 days)].
(function () {
  const LOST_AFTER_DAYS = 7;
  const groups = [
    {
      id: "north", name: "Khu vực I", origin: [11.11, 106.65], spread: 0.108,
      centers: [
        ["my-phuoc", "Trung tâm GDNN Tư Thục Mỹ Phước", 3, 1, 0],
        ["nghiep-vu-bd", "Trường Trung cấp nghề nghiệp vụ Bình Dương", 6, 1, 1],
        ["gdnn-bd", "TT GDNN tư thục Bình Dương", 21, 2, 2],
        ["an-cu", "TTSHLX An Cư", 19, 3, 0],
        ["song-than", "TTSHLX Sóng Thần", 22, 1, 2],
      ],
      emptyCenters: 5,
    },
    {
      id: "coast", name: "Khu vực II", origin: [10.43, 107.19], spread: 0.079,
      centers: [
        ["dang-lam", "Trung tâm Sát hạch lái xe Đặng Lâm", 12, 1, 0],
        ["ba-ria", "Trung tâm sát hạch lái xe thành phố Bà Rịa", 0, 0, 3],
        ["vung-tau", "Trung tâm sát hạch lái xe thành phố Vũng Tàu", 0, 0, 4],
        ["dat-phuc", "Trung tâm sát hạch lái xe Đạt Phúc", 11, 2, 0],
        ["hai-van", "Trung tâm sát hạch lái xe Hải Vân", 12, 1, 1],
      ],
      emptyCenters: 0,
    },
    {
      id: "central", name: "Khu vực Trung Tâm", origin: [10.79, 106.64], spread: 0.095,
      centers: [
        ["phat-tien", "Trung tâm GDNN Phát Tiến", 3, 1, 0],
        ["hiep-phat", "Trung tâm sát hạch lái xe Hiệp Phát", 0, 0, 13],
        ["hoang-gia", "Trung tâm sát hạch lái xe Hoàng Gia", 11, 2, 0],
        ["gtvt-iii", "Trường Cao đẳng Giao thông Vận tải Trung ương III", 0, 0, 21],
        ["csnd", "Trường Trung cấp Cao đẳng Cảnh sát nhân dân II", 0, 0, 2],
        ["cu-chi", "TTSHLX Củ Chi", 0, 22, 0],
        ["hoan-cau", "TTSHLX Hoàn Cầu", 3, 0, 1],
        ["hoc-mon", "TTSHLX Hóc Môn", 13, 11, 5],
        ["mien-dong", "TTSHLX Miền Đông", 0, 0, 11],
        ["mien-tay", "TTSHLX Miền Tây", 0, 3, 0],
        ["tan-phu", "TTSHLX Tân Phú", 2, 1, 0],
        ["thanh-cong", "TTSHLX Thành Công", 0, 16, 0],
        ["lang-nghe", "TTSHLX Làng Nghề", 4, 1, 0],
        ["dai-phuc", "TTSHLX Đại Phúc", 5, 0, 1],
        ["cao-dang-21", "TTSHLX Trường Cao đẳng nghề số 21", 0, 0, 6],
        ["tien-thang", "TTSHLX Tiến Thắng", 3, 0, 0],
        ["gtvt-hcm", "Trường Cao đẳng Giao thông Vận tải TP.HCM", 10, 1, 1],
      ],
      emptyCenters: 4,
    },
  ];
  const areas = groups.map(({ id, name, origin, centers, emptyCenters, spread }, areaIndex) => {
    const examples = Array.from({ length: emptyCenters }, (_, index) => [
      id + "-demo-" + (index + 1), "Trung tâm mẫu " + (index + 1), 0, 0, 0,
    ]);
    const locations = [];
    // Seeded sampling keeps the positions stable across page loads.
    let seed = 12809 + areaIndex * 6343;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    }

    for (const [centerId, title, online, off, lost] of centers.concat(examples)) {
      let position;
      let bestClearance = -1;
      for (let attempt = 0; attempt < 30; attempt++) {
        const angle = random() * 2 * Math.PI;
        const radius = spread * Math.sqrt(random());
        const latitude = origin[0] + Math.sin(angle) * radius;
        const longitude = origin[1] + Math.cos(angle) * radius;
        const clearance = Math.min(...locations.map(({ position: [lat, lng] }) => Math.hypot(latitude - lat, longitude - lng)));
        if (clearance > bestClearance) {
          position = [latitude, longitude];
          bestClearance = clearance;
        }
        if (clearance >= 0.018) break;
      }
      // A center is active while at least one of its cameras is online; otherwise it is disconnected.
      const status = online > 0 ? "active" : "lost";
      locations.push({ id: centerId, name: title, position, online, off, lost, offline: off + lost, status });
    }
    return { id, name, origin, centers: locations };
  });
  window.IOCDashboardData = { LOST_AFTER_DAYS, areas, centers: areas.flatMap((area) => area.centers) };
})();
