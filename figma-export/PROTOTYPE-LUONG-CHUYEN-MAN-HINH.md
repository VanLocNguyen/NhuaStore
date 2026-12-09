# Bản đồ Prototype 3 Page — Nhựa Store (Desktop 1440px & Mobile 390px)

Tài liệu này mô tả đầy đủ toàn bộ luồng **Prototype chuyển màn hình** (kèm plugin tự động nối 1-click ở thư mục `figma-prototype-plugin/`) cho cả 3 Page trong file Figma **Nhựa Store | Cửa hàng mô hình Gundam**.

---

## Cách tự động nối toàn bộ Prototype chỉ trong 10 giây (Miễn phí gói Starter)

1. Mở file Figma trên **Figma Desktop** và đảm bảo bạn đã kéo `Page-01-Khach-Hang.html`, `Page-02-Nhan-Vien.html`, `Page-03-Quan-Tri-Vien.html` vào đúng 3 Page.
2. Vào menu **Plugins → Development → Import plugin from manifest...**
3. Chọn tệp:
   `d:\Projects_Antigravity\NhuaStore\figma-export\figma-prototype-plugin\manifest.json`
4. Lần lượt mở từng Page (`01 — Khách hàng`, `02 — Nhân viên`, `03 — Quản trị viên`) và chạy plugin **Nhựa Store — Tự Động Nối Prototype (Desktop + Mobile)**.
5. Plugin sẽ tự động:
   - Gom sạch các khung màn hình vào **2 Section Figma chuẩn**: `Bảng Desktop (1440px)` và `Bảng Mobile (390px)` (xóa bỏ hoàn toàn khung bọc thừa).
   - Đặt tên toàn bộ khung màn hình bằng **Tiếng Việt**.
   - Tạo sẵn **2 Flow Starting Point** trên mỗi Page (`Desktop 1440px` và `Mobile 390px`).
   - Nối tự động toàn bộ mũi tên **On Click → Navigate (Dissolve 200ms Ease Out)** cho cả bản Desktop và Mobile!

---

## Luồng Prototype chi tiết từng Page

### Page 01 — Khách hàng (17 màn hình Desktop + 17 màn hình Mobile)
- **Điểm bắt đầu (Flow Starting Point)**: `01. Trang chủ & Cửa hàng`
- **Điều hướng toàn cục (mọi màn hình)**:
  - `NHỰA STORE` / `Trang chủ` → `01. Trang chủ & Cửa hàng`
  - `☰ Danh mục` → `02. Trang chủ — Mở Menu Danh mục` (bấm lại hoặc `Tất cả sản phẩm` → `01. Trang chủ`)
  - `Flash Sale` → `03. Danh sách Flash Sale`
  - `Pre-order` → `04. Danh sách Pre-order`
  - `Tin tức` / `Mở Chatbot FAQ 24/7` / `Hỗ trợ 24/7` → `16. Tin tức & Chat 24/7`
  - `Cửa hàng & Chính sách` / `Showroom, Hotline & Bản đồ cửa hàng` / `Bảo hành Runner & Đổi trả 7 ngày` → `17. Thông tin Cửa hàng & Chính sách`
  - `So sánh` → `07. So sánh Mô hình`
  - `Yêu thích` → `06. Danh sách Yêu thích`
  - `Giỏ hàng` → `08. Giỏ hàng tách Sẵn & Pre-order`
  - `Đơn hàng` → `14. Đơn hàng & Pre-order`
  - `Nguyễn Văn Lộc` → `12. Hồ sơ cá nhân & Hạng thành viên`
- **Luồng mua hàng chính**:
  - `01. Trang chủ` → bấm sản phẩm / `Xem chi tiết` → `05. Chi tiết Sản phẩm`
  - `01. Trang chủ` / `05. Chi tiết SP` → `Mua ngay` / `Đặt cọc ngay` → `09. Thanh toán 2 cấp (GHN/GHTK)`
  - `08. Giỏ hàng` → `Tiến hành Thanh toán` / `Thanh toán Đặt cọc` → `09. Thanh toán 2 cấp (GHN/GHTK)`
  - `09. Thanh toán` → `Hoàn tất Đặt hàng` → `10. Kết quả Thanh toán MoMo 20p`
  - `10. Kết quả MoMo` → `Xem đơn hàng của tôi` → `14. Đơn hàng & Pre-order`
- **Luồng Tài khoản**:
  - `12. Hồ sơ cá nhân` ↔ `13. Sổ địa chỉ 2 cấp` ↔ `14. Đơn hàng & Pre-order` ↔ `15. Yêu cầu Đổi trả 7 ngày` ↔ `11. Đăng nhập & OTP`

### Page 02 — Nhân viên (4 màn hình Desktop + 4 màn hình Mobile)
- **Điểm bắt đầu**: `01. Nhân viên — Xử lý Đơn hàng 4 bước`
- **Chuyển đổi menu trái (2 chiều)**:
  - `1. Xử lý Đơn hàng` ↔ `2. Tồn kho 2 lớp & Audit Log` ↔ `3. Kiểm định Đổi trả` ↔ `4. Quản lý Bài viết CMS`

### Page 03 — Quản trị viên (5 màn hình Desktop + 5 màn hình Mobile)
- **Điểm bắt đầu**: `01. Quản trị — Tổng quan Doanh thu`
- **Chuyển đổi menu trái (2 chiều)**:
  - `1. Tổng quan & Báo cáo` ↔ `2. Sản phẩm, Flash Sale & Pre-order` ↔ `3. Danh mục, Hãng & Coupon` ↔ `4. Duyệt Đổi trả & Hoàn MoMo` ↔ `5. Phân quyền RBAC & Đánh giá`
