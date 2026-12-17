# IOC Platform — HTML / CSS Project

Giao diện **Đăng nhập** và **Dashboard** cho hệ thống IOC Platform, được tổ chức thành cấu trúc HTML/CSS/JS thuần, gọn nhẹ và chia sẵn tài nguyên dùng chung (icon, theme, layout) cho các trang tiếp theo.

## Cấu trúc thư mục

```text
IOC_Platform/
├── index.html                  # Điểm vào (chuyển hướng sang login.html)
├── login.html                  # Trang đăng nhập (bấm Đăng nhập -> pages/dashboard.html)
├── package.json                # Cấu hình dev server (npm run dev)
├── dashboard-raw.html          # Bản DOM raw trích xuất từ trang gốc để đối chiếu
├── pages/
│   ├── dashboard.html          # Trang Dashboard chính (HTML/CSS thuần)
│   ├── monitoring.html         # Trang Giám sát trực tiếp (cây camera, lưới video, bố cục)
│   └── _template.html          # File HTML mẫu cho các trang sau
└── assets/
    ├── icons/                  # Thư mục icon SVG dùng chung (50 icons)
    ├── images/
    │   ├── login-bg.jpg        # Ảnh nền trang đăng nhập
    │   ├── logo.png            # Favicon / logo
    │   └── mobifone-logo.webp  # Logo công ty ở sidebar
    ├── css/
    │   ├── tokens.css          # Biến màu sắc, font chữ, bo góc (Light & Dark theme)
    │   ├── base.css            # Reset CSS, typography cơ bản, focus-visible
    │   ├── icons.css           # Class .ioc-icon + .icon-<tên> trỏ tới assets/icons/
    │   ├── components.css      # Component dùng chung (input, button, checkbox, modal...)
    │   ├── layout.css          # App Shell dùng chung (sidebar, header cố định, dropdown)
    │   └── pages/
    │       ├── login.css       # Style riêng cho trang đăng nhập
    │       ├── dashboard.css   # Style riêng cho trang Dashboard
│       └── monitoring.css  # Style riêng cho trang Giám sát trực tiếp
    └── js/
        ├── theme.js            # Đổi giao diện Sáng/Tối (lưu vào localStorage)
        ├── i18n.js             # Đổi ngôn ngữ Tiếng Việt / English theo data-i18n
        ├── layout.js           # Logic App Shell (thu gọn sidebar, mobile drawer, user menu)
        └── pages/
            ├── login.js        # Logic trang đăng nhập
            ├── dashboard.js    # Đồng hồ trực tiếp, làm mới và tương tác bản đồ
            └── monitoring.js   # Cây camera, chọn camera, lưới video phân trang, kéo thả, lưu bố cục
```

## Chạy dev server

```bash
npm install
npm run dev
```
