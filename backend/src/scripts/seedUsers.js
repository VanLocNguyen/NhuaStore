require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../config/db');

async function seedUsers() {
  const passwordHash = await bcrypt.hash('NhuaStore@123', 10);

  const users = [
    ['user-admin-01', 'admin@nhuastore.vn', 'Quản Trị Nhựa Store', '0901000001', 'QUAN_TRI_VIEN', 'TRUM_NHUA'],
    ['user-staff-01', 'staff@nhuastore.vn', 'Nhân Viên Vận Hành', '0901000002', 'NHAN_VIEN', 'NEWBIE'],
    ['user-cus-01', 'customer@nhuastore.vn', 'Nguyễn Văn Builder', '0901000003', 'KHACH_HANG', 'ME_NHUA'],
  ];

  for (const [id, email, name, phone, role, tier] of users) {
    await db.query(
      `INSERT INTO nguoi_dung (
         ma_nguoi_dung, email, mat_khau_hash, ho_ten, so_dien_thoai,
         vai_tro, hang_thanh_vien, trang_thai_tai_khoan
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'HOAT_DONG')
       ON CONFLICT (email) DO NOTHING`,
      [id, email, passwordHash, name, phone, role, tier]
    );
  }

  console.log('Đã khởi tạo thành công 3 tài khoản mẫu (mật khẩu: NhuaStore@123).');
  process.exit(0);
}

seedUsers().catch((err) => {
  console.error('Lỗi seedUsers:', err);
  process.exit(1);
});
