# Hướng dẫn Import 3 Page Figma Nhựa Store (Desktop 1440px + Mobile 390px)

Cấu trúc này khớp chính xác **giới hạn 3 Page miễn phí của gói Figma Starter**, chia rõ theo **3 vai trò** và tách rõ **Bảng Desktop (1440px)** + **Bảng Mobile (390px)** với toàn bộ tên trang, khung và thành phần bằng **Tiếng Việt**.

## 3 Page cần tạo trong file Figma *Nhựa Store | Cửa hàng mô hình Gundam*

| Page trong Figma | File gộp 1 lần kéo (có sẵn Desktop + Mobile) | Thư mục file lẻ (Desktop & Mobile) | Số khung hình |
|---|---|---|---|
| **01 — Khách hàng** | `Page-01-Khach-Hang.html` | `01-Page-Khach-Hang/` | 17 Desktop + 17 Mobile |
| **02 — Nhân viên** | `Page-02-Nhan-Vien.html` | `02-Page-Nhan-Vien/` | 4 Desktop + 4 Mobile |
| **03 — Quản trị viên** | `Page-03-Quan-Tri-Vien.html` | `03-Page-Quan-Tri-Vien/` | 5 Desktop + 5 Mobile |

## Cách đưa vào Figma bằng plugin `html.to.design`

1. Mở file Figma **Nhựa Store | Cửa hàng mô hình Gundam** và tạo đúng 3 Page:
   - `01 — Khách hàng` (đổi tên từ trang mặc định)
   - `02 — Nhân viên`
   - `03 — Quản trị viên`
2. Mở plugin **html.to.design** → chọn tab **File / Drag & drop `.html`**.
3. **Cách nhanh nhất (3 lần kéo-thả)**:
   - Ở Page `01 — Khách hàng`: kéo `Page-01-Khach-Hang.html` vào plugin → tự tạo sẵn 2 khu vực **Bảng Desktop (1440px)** và **Bảng Mobile (390px)** đầy đủ 34 khung hình.
   - Ở Page `02 — Nhân viên`: kéo `Page-02-Nhan-Vien.html` vào plugin (8 khung hình).
   - Ở Page `03 — Quản trị viên`: kéo `Page-03-Quan-Tri-Vien.html` vào plugin (10 khung hình).
4. **Tự động tách Section & nối toàn bộ Prototype trong 1 click** *(Miễn phí gói Starter)*:
   - Mở **Figma Desktop** → *Plugins → Development → Import plugin from manifest...* → chọn `figma-prototype-plugin/manifest.json`.
   - Chạy plugin **Nhựa Store — Tự Động Nối Prototype** trên từng Page: tự động tách **2 Section** (`Bảng Desktop (1440px)` và `Bảng Mobile (390px)`), đặt tên màn hình Tiếng Việt, tạo **2 Flow Starting Point** và nối sẵn toàn bộ mũi tên chuyển màn hình!
   - Chi tiết sơ đồ nối xem tại `PROTOTYPE-LUONG-CHUYEN-MAN-HINH.md`.

> **Xem trước nhanh trên trình duyệt**: Mở `00-Muc-Luc-Figma-3-Page.html`.
> **3 bản demo tương tác** vẫn được giữ nguyên trong thư mục `demo-tuong-tac/`.
