# Nhựa Store — Hệ thống Website Bán Mô Hình Lắp Ráp

Full-stack e-commerce platform cho mô hình lắp ráp (Gunpla, Mecha Girl, Kit hãng thứ 3, Dụng cụ lắp ráp) kèm tin tức, sự kiện và hướng dẫn lắp ráp.

## Kiến trúc & Tech Stack
- **Frontend**: React.js, Vite, Tailwind CSS (Mobile-first), React Router, Socket.IO Client.
- **Backend**: Node.js, Express.js (RESTful API chuẩn `{ success, data, message }`), `pg` (PostgreSQL Pool + `SELECT ... FOR UPDATE`), `node-cron`, `socket.io`.
- **Database**: PostgreSQL (**16 bảng chuẩn** tại `database/schema.sql`, tồn kho 2 lớp, Trigger Audit Log kho bất biến).
- **Tích hợp thực tế (`.env`)**: MoMo Payment Gateway v2 (Sandbox), GHN / GHTK Shipping API & Webhook, SMTP Email (Nodemailer).

## Hướng dẫn chạy nhanh
1. **Khởi tạo PostgreSQL**:
   ```bash
   psql -U postgres -d nhua_store -f database/schema.sql
   psql -U postgres -d nhua_store -f database/seed.sql
   ```
2. **Backend** (`http://localhost:5000`):
   ```bash
   cd backend
   copy .env.example .env   # Điền DB, JWT, MoMo Sandbox, GHN/GHTK, SMTP keys
   npm install
   npm run seed:users       # Tạo sẵn tài khoản Admin / Staff / Customer mẫu
   npm run dev
   ```
3. **Frontend** (`http://localhost:5173`):
   ```bash
   cd frontend
   copy .env.example .env
   npm install
   npm run dev
   ```
