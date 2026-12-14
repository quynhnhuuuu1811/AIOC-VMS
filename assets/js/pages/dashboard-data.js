// Dashboard snapshot with illustrative positions for the map.
(function () {
  const groups = [
    {
      id: "north", name: "Khu vực I", origin: [11.11, 106.65], spread: 0.108,
      centers: [
        ["my-phuoc", "Trung tâm GDNN Tư Thục Mỹ Phước", 4, 0],
        ["nghiep-vu-bd", "Trường Trung cấp nghề nghiệp vụ Bình Dương", 8, 0],
        ["gdnn-bd", "TT GDNN tư thục Bình Dương", 25, 0],
        ["an-cu", "TTSHLX An Cư", 22, 0],
        ["song-than", "TTSHLX Sóng Thần", 25, 0],
      ],
      emptyCenters: 5,
    },
    {
      id: "coast", name: "Khu vực II", origin: [10.43, 107.19], spread: 0.079,
      centers: [
        ["dang-lam", "Trung tâm Sát hạch lái xe Đặng Lâm", 12, 1],
        ["ba-ria", "Trung tâm sát hạch lái xe thành phố Bà Rịa", 0, 3],
        ["vung-tau", "Trung tâm sát hạch lái xe thành phố Vũng Tàu", 0, 4],
        ["dat-phuc", "Trung tâm sát hạch lái xe Đạt Phúc", 13, 0],
        ["hai-van", "Trung tâm sát hạch lái xe Hải Vân", 14, 0],
      ],
      emptyCenters: 0,
    },
    {
      id: "central", name: "Khu vực Trung Tâm", origin: [10.79, 106.64], spread: 0.095,
      centers: [
        ["phat-tien", "Trung tâm GDNN Phát Tiến", 3, 1],
        ["hiep-phat", "Trung tâm sát hạch lái xe Hiệp Phát", 0, 13],
        ["hoang-gia", "Trung tâm sát hạch lái xe Hoàng Gia", 11, 2],
        ["gtvt-iii", "Trường Cao đẳng Giao thông Vận tải Trung ương III", 0, 21],
        ["csnd", "Trường Trung cấp Cao đẳng Cảnh sát nhân dân II", 0, 2],
        ["cu-chi", "TTSHLX Củ Chi", 0, 22],
        ["hoan-cau", "TTSHLX Hoàn Cầu", 4, 0],
        ["hoc-mon", "TTSHLX Hóc Môn", 13, 16],
        ["mien-dong", "TTSHLX Miền Đông", 0, 11],
        ["mien-tay", "TTSHLX Miền Tây", 0, 3],
        ["tan-phu", "TTSHLX Tân Phú", 3, 0],
        ["thanh-cong", "TTSHLX Thành Công", 0, 16],
        ["lang-nghe", "TTSHLX Làng Nghề", 5, 0],
        ["dai-phuc", "TTSHLX Đại Phúc", 6, 0],
        ["cao-dang-21", "TTSHLX Trường Cao đẳng nghề số 21", 0, 6],
        ["tien-thang", "TTSHLX Tiến Thắng", 3, 0],
        ["gtvt-hcm", "Trường Cao đẳng Giao thông Vận tải TP.HCM", 12, 0],
      ],
      emptyCenters: 4,
    },
  ];
  const areas = groups.map(({ id, name, origin, centers, emptyCenters, spread }, areaIndex) => {
    const examples = Array.from({ length: emptyCenters }, (_, index) => [
      id + "-demo-" + (index + 1), "Trung tâm mẫu " + (index + 1), 0, 0,
    ]);
    const locations = [];
    // Seeded sampling keeps the positions stable across page loads.
    let seed = 12809 + areaIndex * 6343;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    }

    for (const [centerId, title, online, offline] of centers.concat(examples)) {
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
      locations.push({ id: centerId, name: title, position, online, offline });
    }
    return { id, name, origin, centers: locations };
  });
  window.IOCDashboardData = { areas, centers: areas.flatMap((area) => area.centers) };
})();
