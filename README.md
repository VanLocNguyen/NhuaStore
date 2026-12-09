# Nhựa Store — Hệ thống Website Bán Mô Hình Lắp Ráp

Full-stack e-commerce platform cho mô hình lắp ráp (Gunpla, Mecha Girl, Kit hãng thứ 3, Dụng cụ lắp ráp) kèm tin tức, sự kiện, hướng dẫn lắp ráp và tư vấn trực tuyến qua Zalo OA.

## Kiến trúc & Tech Stack
- **Frontend**: React.js, Vite, Tailwind CSS (Mobile-first), React Router, Axios (tự động refresh JWT).
- **Backend**: Node.js, Express.js (RESTful API chuẩn `{ success, data, message }`), `pg` (PostgreSQL Pool + `SELECT ... FOR UPDATE`), `node-cron`, Multer, ExcelJS, PDFKit.
- **Database**: PostgreSQL (**16 bảng chuẩn** tại `database/schema.sql`, tồn kho 2 lớp, Trigger Audit Log kho bất biến & ràng buộc Grade Gunpla Bandai). Hỗ trợ cả PostgreSQL local lẫn Cloud (`DATABASE_URL` trên **Neon / Supabase / Render**).
- **Tích hợp thực tế (`.env`)**: MoMo Payment Gateway v2 (Sandbox), GHN / GHTK Shipping API & Webhook, SMTP Email (Nodemailer), Zalo OA.

## Hướng dẫn chạy Local
1. **Cấu hình Backend** (`http://localhost:5000`):
   ```bash
   cd backend
   copy .env.example .env   # Điền DATABASE_URL (Neon) hoặc PGHOST/PGPASSWORD, JWT, SMTP, MoMo, GHN/GHTK
   npm install
   npm run db:init          # Tự động nạp database/schema.sql (16 bảng) + database/seed.sql (70 sản phẩm, 16 danh mục, 6 thương hiệu & tài khoản mẫu)
   npm run dev
   ```
2. **Cấu hình Frontend** (`http://localhost:5173`):
   ```bash
   cd frontend
   copy .env.example .env
   npm install
   npm run dev
   ```

## Deploy trọn bộ lên Render + Neon (1-click Blueprint)
1. Tạo cơ sở dữ liệu PostgreSQL miễn phí tại https://neon.tech (region **Singapore**) và copy chuỗi **Pooled Connection string** (`?sslmode=require`).
2. Vào https://dashboard.render.com → **New + → Blueprint** → chọn repo `NhuaStore` (sử dụng sẵn `render.yaml`).
3. Dán chuỗi Neon vào biến **`DATABASE_URL`** → bấm **Apply**.
   - Render sẽ tự build Frontend React, chạy Backend Express phục vụ cả SPA lẫn API trên cùng một domain và tự khởi tạo CSDL (`AUTO_INIT_DB=true`).

## Tài khoản mẫu (mật khẩu `NhuaStore@123`)
- **Admin:** `admin@nhuastore.vn`
- **Nhân viên (Staff):** `nhanvien@nhuastore.vn`
- **Khách hàng:** `loc.nguyen@example.com`
