-- ============================================================================
-- NHỰA STORE — POSTGRESQL SCHEMA (16 BẢNG CHUẨN)
-- Bao gồm:
--   - Giữ nguyên tên 16 bảng gốc
--   - Sửa lỗi đảo chiều FK: danh_gia_san_pham.ma_chi_tiet_don -> chi_tiet_don_hang
--   - Tồn kho 2 lớp (so_luong_ton_kho = physical_stock, so_luong_kha_dung = available_stock) + kho lỗi
--   - OTP 6 số, khóa 15 phút (2.5.1, 2.5.2, 2.5.3), Pre-order slot/tiến độ (2.5.4), Flash Sale
--   - Đồng bộ địa chỉ 2 cấp (phuong_xa, tinh_thanh_pho) + mã GHN
--   - Trigger PostgreSQL khóa UPDATE/DELETE trên phieu_nhap_kho & chi_tiet_nhap_kho (Audit Log vĩnh viễn 2.5.8)
-- ============================================================================

-- 1. Bảng người dùng (tích hợp OTP, khóa tạm 15 phút, Refresh Token, tổng chi tiêu xét hạng)
CREATE TABLE IF NOT EXISTS "nguoi_dung" (
  "ma_nguoi_dung" varchar(36) PRIMARY KEY,
  "email" varchar(100) UNIQUE NOT NULL,
  "mat_khau_hash" varchar(255) NOT NULL,
  "ho_ten" varchar(100) NOT NULL,
  "gioi_tinh" varchar(20),
  "ngay_sinh" date,
  "so_dien_thoai" varchar(20),
  "vai_tro" varchar(30) NOT NULL DEFAULT 'KHACH_HANG',
  "hang_thanh_vien" varchar(30) NOT NULL DEFAULT 'NEWBIE',
  "diem_tich_luy" int NOT NULL DEFAULT 0 CHECK ("diem_tich_luy" >= 0),
  "tong_chi_tieu" decimal(14,2) NOT NULL DEFAULT 0 CHECK ("tong_chi_tieu" >= 0),
  "anh_dai_dien" text,
  "trang_thai_tai_khoan" varchar(30) NOT NULL DEFAULT 'CHUA_XAC_THUC',
  "so_lan_dang_nhap_sai" int NOT NULL DEFAULT 0 CHECK ("so_lan_dang_nhap_sai" >= 0),
  "khoa_den_thoi_gian" timestamp,
  "otp_code_hash" varchar(255),
  "otp_loai" varchar(30),
  "otp_het_han" timestamp,
  "otp_so_lan_sai" int NOT NULL DEFAULT 0 CHECK ("otp_so_lan_sai" >= 0),
  "otp_khoa_den" timestamp,
  "refresh_token_hash" varchar(255),
  "ngay_tao" timestamp DEFAULT (now())
);

-- 2. Bảng địa chỉ giao hàng (địa chỉ 2 cấp: phuong_xa, tinh_thanh_pho + mã địa giới GHN/GHTK)
CREATE TABLE IF NOT EXISTS "dia_chi_giao_hang" (
  "ma_dia_chi" varchar(36) PRIMARY KEY,
  "ma_nguoi_dung" varchar(36) NOT NULL,
  "ten_nguoi_nhan" varchar(100) NOT NULL,
  "sdt_nguoi_nhan" varchar(20) NOT NULL,
  "dia_chi_chi_tiet" varchar(255) NOT NULL,
  "phuong_xa" varchar(100) NOT NULL,
  "tinh_thanh_pho" varchar(100) NOT NULL,
  "ma_tinh_ghn" int,
  "ma_quan_ghn" int,
  "ma_phuong_ghn" varchar(20),
  "la_dia_chi_mac_dinh" boolean NOT NULL DEFAULT false,
  "da_xoa" boolean NOT NULL DEFAULT false,
  "thoi_gian_xoa" timestamp
);

-- 3. Bảng thương hiệu
CREATE TABLE IF NOT EXISTS "thuong_hieu" (
  "ma_thuong_hieu" varchar(36) PRIMARY KEY,
  "ten_thuong_hieu" varchar(100) NOT NULL,
  "quoc_gia" varchar(50) DEFAULT 'Nhật Bản',
  "logo_url" varchar(255),
  "da_xoa" boolean NOT NULL DEFAULT false,
  "thoi_gian_xoa" timestamp
);

-- 4. Bảng danh mục (cây cha - con)
CREATE TABLE IF NOT EXISTS "danh_muc" (
  "ma_danh_muc" varchar(36) PRIMARY KEY,
  "ten_danh_muc" varchar(100) NOT NULL,
  "duong_dan_slug" varchar(150) UNIQUE NOT NULL,
  "ma_danh_muc_cha" varchar(36),
  "da_xoa" boolean NOT NULL DEFAULT false,
  "thoi_gian_xoa" timestamp
);

-- 5. Bảng sản phẩm (Tồn kho 2 lớp + Kho lỗi + Pre-order slot/tiến độ + Flash Sale)
CREATE TABLE IF NOT EXISTS "san_pham" (
  "ma_san_pham" varchar(36) PRIMARY KEY,
  "ten_san_pham" varchar(255) NOT NULL,
  "duong_dan_slug" varchar(255) UNIQUE NOT NULL,
  "dong_san_pham" varchar(100),
  "ma_thuong_hieu" varchar(36) NOT NULL,
  "ma_danh_muc" varchar(36) NOT NULL,
  "gia_niem_yet" decimal(12,2) NOT NULL CHECK ("gia_niem_yet" >= 0),
  "gia_khuyen_mai" decimal(12,2) NOT NULL CHECK ("gia_khuyen_mai" >= 0 AND "gia_khuyen_mai" <= "gia_niem_yet"),
  "so_luong_ton_kho" int NOT NULL DEFAULT 0 CHECK ("so_luong_ton_kho" >= 0),
  "so_luong_kha_dung" int NOT NULL DEFAULT 0 CHECK ("so_luong_kha_dung" >= 0),
  "so_luong_kho_loi" int NOT NULL DEFAULT 0 CHECK ("so_luong_kho_loi" >= 0),
  "trang_thai_hang" varchar(30) NOT NULL DEFAULT 'CO_SAN',
  "la_pre_order" boolean NOT NULL DEFAULT false,
  "tien_coc_pre_order" decimal(12,2) DEFAULT 0 CHECK ("tien_coc_pre_order" >= 0),
  "ty_le_coc_pre_order" int NOT NULL DEFAULT 0 CHECK ("ty_le_coc_pre_order" BETWEEN 0 AND 100),
  "so_slot_pre_order" int NOT NULL DEFAULT 0 CHECK ("so_slot_pre_order" >= 0),
  "tien_do_pre_order" varchar(30),
  "ngay_phat_hanh_du_kien" timestamp,
  "gia_flash_sale" decimal(12,2) CHECK ("gia_flash_sale" IS NULL OR "gia_flash_sale" >= 0),
  "flash_sale_bat_dau" timestamp,
  "flash_sale_ket_thuc" timestamp,
  "flash_sale_so_luong" int NOT NULL DEFAULT 0 CHECK ("flash_sale_so_luong" >= 0),
  "la_blind_box" boolean NOT NULL DEFAULT false,
  "so_hop_moi_full_box" int NOT NULL DEFAULT 0 CHECK ("so_hop_moi_full_box" >= 0),
  "gia_hop_le_niem_yet" decimal(12,2) CHECK ("gia_hop_le_niem_yet" IS NULL OR "gia_hop_le_niem_yet" >= 0),
  "gia_hop_le_khuyen_mai" decimal(12,2) CHECK ("gia_hop_le_khuyen_mai" IS NULL OR "gia_hop_le_khuyen_mai" >= 0),
  "gia_full_box_niem_yet" decimal(12,2) CHECK ("gia_full_box_niem_yet" IS NULL OR "gia_full_box_niem_yet" >= 0),
  "gia_full_box_khuyen_mai" decimal(12,2) CHECK ("gia_full_box_khuyen_mai" IS NULL OR "gia_full_box_khuyen_mai" >= 0),
  "cap_do_grade" varchar(50) CHECK (
    "cap_do_grade" IS NULL OR "cap_do_grade" IN (
      'SD', 'EG', 'HG', 'HGUC', 'RG', 'MG', 'MG Ver.Ka', 'MGEX', 'PG', 'PG Unleashed', 'FM', 'RE/100'
    )
  ),
  "ti_le_scale" varchar(50),
  "do_kho" varchar(30) DEFAULT 'TRUNG_BINH',
  "chieu_cao_cm" float,
  "chat_lieu_nhua" varchar(100) DEFAULT 'PS, ABS, PE',
  "phu_kien_kem_theo" text,
  "mo_ta_chi_tiet" text,
  "da_xoa" boolean NOT NULL DEFAULT false,
  "thoi_gian_xoa" timestamp,
  "ngay_tao" timestamp DEFAULT (now())
);

-- 6. Bảng hình ảnh sản phẩm (Hard Delete — 4 nhóm: ANH_HOP, ANH_MO_HINH [4-5 hình], ANH_RUNNER [nếu có], ANH_PHU_KIEN)
CREATE TABLE IF NOT EXISTS "hinh_anh_san_pham" (
  "ma_hinh_anh" varchar(36) PRIMARY KEY,
  "ma_san_pham" varchar(36) NOT NULL,
  "duong_dan_anh" varchar(255) NOT NULL,
  "loai_hinh_anh" varchar(30) NOT NULL CHECK ("loai_hinh_anh" IN ('ANH_HOP', 'ANH_MO_HINH', 'ANH_RUNNER', 'ANH_PHU_KIEN')),
  "thu_tu" int NOT NULL DEFAULT 0,
  "la_anh_chinh" boolean NOT NULL DEFAULT false
);

-- 7. Bảng giỏ hàng (Hard Delete + UNIQUE chống trùng khi đồng bộ LocalStorage)
CREATE TABLE IF NOT EXISTS "gio_hang" (
  "ma_muc_gio_hang" varchar(36) PRIMARY KEY,
  "ma_nguoi_dung" varchar(36) NOT NULL,
  "ma_san_pham" varchar(36) NOT NULL,
  "hinh_thuc_mua" varchar(20) NOT NULL DEFAULT 'MAC_DINH' CHECK ("hinh_thuc_mua" IN ('MAC_DINH', 'HOP_LE', 'FULL_BOX')),
  "so_luong" int NOT NULL DEFAULT 1 CHECK ("so_luong" > 0),
  "ngay_cap_nhat" timestamp DEFAULT (now()),
  CONSTRAINT "uq_gio_hang_user_product" UNIQUE ("ma_nguoi_dung", "ma_san_pham")
);

-- 8. Bảng danh sách yêu thích (Hard Delete + UNIQUE)
CREATE TABLE IF NOT EXISTS "danh_sach_yeu_thich" (
  "ma_yeu_thich" varchar(36) PRIMARY KEY,
  "ma_nguoi_dung" varchar(36) NOT NULL,
  "ma_san_pham" varchar(36) NOT NULL,
  "ngay_luu" timestamp DEFAULT (now()),
  CONSTRAINT "uq_wishlist_user_product" UNIQUE ("ma_nguoi_dung", "ma_san_pham")
);

-- 9. Bảng mã giảm giá (Coupon)
CREATE TABLE IF NOT EXISTS "ma_giam_gia" (
  "ma_voucher" varchar(36) PRIMARY KEY,
  "ma_code" varchar(50) UNIQUE NOT NULL,
  "loai_giam_gia" varchar(30) NOT NULL,
  "gia_tri_giam" decimal(12,2) NOT NULL CHECK ("gia_tri_giam" >= 0),
  "don_hang_toi_thieu" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("don_hang_toi_thieu" >= 0),
  "hang_ap_dung" varchar(30) NOT NULL DEFAULT 'TAT_CA',
  "so_luong_con_lai" int NOT NULL DEFAULT 100 CHECK ("so_luong_con_lai" >= 0),
  "ngay_het_han" timestamp NOT NULL,
  "da_xoa" boolean NOT NULL DEFAULT false,
  "thoi_gian_xoa" timestamp
);

-- 10. Bảng đơn hàng (Tách IN_STOCK/PRE_ORDER, GHN/GHTK, MoMo transId, hạn thanh toán, JSONB timeline)
CREATE TABLE IF NOT EXISTS "don_hang" (
  "ma_don_hang" varchar(36) PRIMARY KEY,
  "ma_hien_thi" varchar(50) UNIQUE NOT NULL,
  "ma_nguoi_dung" varchar(36) NOT NULL,
  "loai_don_hang" varchar(20) NOT NULL DEFAULT 'IN_STOCK',
  "ma_dia_chi_giao" varchar(36),
  "ten_nguoi_nhan_snapshot" varchar(100) NOT NULL,
  "sdt_nguoi_nhan_snapshot" varchar(20) NOT NULL,
  "dia_chi_giao_snapshot" varchar(255) NOT NULL,
  "phuong_xa_snapshot" varchar(100) NOT NULL,
  "tinh_thanh_pho_snapshot" varchar(100) NOT NULL,
  "ma_voucher" varchar(36),
  "tong_tien_hang" decimal(12,2) NOT NULL CHECK ("tong_tien_hang" >= 0),
  "so_tien_giam_gia" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("so_tien_giam_gia" >= 0),
  "phi_van_chuyen" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("phi_van_chuyen" >= 0),
  "tong_thanh_toan" decimal(12,2) NOT NULL CHECK ("tong_thanh_toan" >= 0),
  "tien_coc_da_tra" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("tien_coc_da_tra" >= 0),
  "tien_con_lai_phai_tra" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("tien_con_lai_phai_tra" >= 0),
  "phuong_thuc_thanh_toan" varchar(30) NOT NULL,
  "trang_thai_thanh_toan" varchar(30) NOT NULL DEFAULT 'CHUA_THANH_TOAN',
  "trang_thai_don_hang" varchar(30) NOT NULL DEFAULT 'CHO_XAC_NHAN',
  "don_vi_van_chuyen" varchar(20) NOT NULL DEFAULT 'GHN',
  "ma_van_don_buu_cuc" varchar(100),
  "ma_giao_dich_momo" varchar(100),
  "han_thanh_toan" timestamp,
  "han_tat_toan_pre_order" timestamp,
  "ngay_hoan_thanh" timestamp,
  "lich_su_trang_thai" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "ghi_chu_don_hang" text,
  "ngay_tao" timestamp DEFAULT (now()),
  "ngay_cap_nhat" timestamp DEFAULT (now())
);

-- 11. Bảng chi tiết đơn hàng
CREATE TABLE IF NOT EXISTS "chi_tiet_don_hang" (
  "ma_chi_tiet_don" varchar(36) PRIMARY KEY,
  "ma_don_hang" varchar(36) NOT NULL,
  "ma_san_pham" varchar(36) NOT NULL,
  "hinh_thuc_mua" varchar(20) NOT NULL DEFAULT 'MAC_DINH' CHECK ("hinh_thuc_mua" IN ('MAC_DINH', 'HOP_LE', 'FULL_BOX')),
  "so_luong" int NOT NULL DEFAULT 1 CHECK ("so_luong" > 0),
  "don_gia_snapshot" decimal(12,2) NOT NULL CHECK ("don_gia_snapshot" >= 0),
  "thanh_tien" decimal(12,2) NOT NULL CHECK ("thanh_tien" >= 0)
);

-- 12. Bảng yêu cầu đổi trả (kèm kiểm định của Staff & hoàn tiền MoMo của Admin)
CREATE TABLE IF NOT EXISTS "yeu_cau_doi_tra" (
  "ma_yeu_cau" varchar(36) PRIMARY KEY,
  "ma_don_hang" varchar(36) NOT NULL,
  "ma_nguoi_dung" varchar(36) NOT NULL,
  "ly_do_doi_tra" varchar(50) NOT NULL,
  "link_video_unboxing" text NOT NULL,
  "link_anh_part_loi" text NOT NULL,
  "nguyen_vong" varchar(30) NOT NULL,
  "trang_thai_yeu_cau" varchar(30) NOT NULL DEFAULT 'DANG_CHO_DUYET',
  "ma_nhan_vien_kiem_tra" varchar(36),
  "ket_qua_kiem_dinh" varchar(30) NOT NULL DEFAULT 'CHO_KIEM_TRA',
  "da_nhap_kho_loi" boolean NOT NULL DEFAULT false,
  "so_tien_hoan" decimal(12,2) DEFAULT 0 CHECK ("so_tien_hoan" >= 0),
  "ma_hoan_tien_momo" varchar(100),
  "ghi_chu_admin" text,
  "ngay_yeu_cau" timestamp DEFAULT (now()),
  "ngay_xu_ly" timestamp
);

-- 13. Bảng đánh giá sản phẩm (1-1 với chi_tiet_don_hang, 1..5 sao)
CREATE TABLE IF NOT EXISTS "danh_gia_san_pham" (
  "ma_danh_gia" varchar(36) PRIMARY KEY,
  "ma_chi_tiet_don" varchar(36) UNIQUE NOT NULL,
  "ma_nguoi_dung" varchar(36) NOT NULL,
  "so_sao" int NOT NULL CHECK ("so_sao" BETWEEN 1 AND 5),
  "noi_dung_nhan_xet" text,
  "link_anh_thanh_pham" text,
  "trang_thai_duyet" varchar(30) NOT NULL DEFAULT 'CHO_DUYET',
  "ngay_danh_gia" timestamp DEFAULT (now())
);

-- 14. Bảng phiếu nhập kho & kiểm kê điều chỉnh (Audit Log bất biến)
CREATE TABLE IF NOT EXISTS "phieu_nhap_kho" (
  "ma_phieu_nhap" varchar(36) PRIMARY KEY,
  "loai_phieu" varchar(30) NOT NULL DEFAULT 'NHAP_KHO',
  "ma_thuong_hieu_ncc" varchar(36),
  "ma_nhan_vien_nhap" varchar(36) NOT NULL,
  "tong_tien_nhap" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("tong_tien_nhap" >= 0),
  "ghi_chu_nhap" text,
  "ly_do_dieu_chinh" text,
  "audit_log_kho" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "ngay_nhap_kho" timestamp DEFAULT (now())
);

-- 15. Bảng chi tiết nhập kho & kiểm kê (lưu tồn trước/sau & chênh lệch)
CREATE TABLE IF NOT EXISTS "chi_tiet_nhap_kho" (
  "ma_chi_tiet_nhap" varchar(36) PRIMARY KEY,
  "ma_phieu_nhap" varchar(36) NOT NULL,
  "ma_san_pham" varchar(36) NOT NULL,
  "so_luong_nhap" int NOT NULL DEFAULT 0 CHECK ("so_luong_nhap" >= 0),
  "so_luong_thuc_dem" int,
  "chenh_lech" int NOT NULL DEFAULT 0,
  "ton_truoc_bien_dong" int,
  "ton_sau_bien_dong" int,
  "don_gia_nhap" decimal(12,2) NOT NULL DEFAULT 0 CHECK ("don_gia_nhap" >= 0)
);

-- 16. Bảng bài viết tin tức, sự kiện & hướng dẫn lắp ráp
CREATE TABLE IF NOT EXISTS "bai_viet_tin_tuc" (
  "ma_bai_viet" varchar(36) PRIMARY KEY,
  "tieu_de" varchar(255) NOT NULL,
  "duong_dan_slug" varchar(255) UNIQUE NOT NULL,
  "chuyen_muc" varchar(50) NOT NULL,
  "noi_dung_bai_viet" text NOT NULL,
  "anh_bia_url" varchar(255),
  "ma_tac_gia" varchar(36) NOT NULL,
  "da_xuat_ban" boolean NOT NULL DEFAULT true,
  "da_xoa" boolean NOT NULL DEFAULT false,
  "thoi_gian_xoa" timestamp,
  "ngay_xuat_ban" timestamp DEFAULT (now())
);

-- ============================================================================
-- KHÓA NGOẠI (FOREIGN KEYS — ĐÃ SỬA LỖI ĐẢO CHIỀU danh_gia_san_pham)
-- ============================================================================

ALTER TABLE "dia_chi_giao_hang" ADD CONSTRAINT "fk_diachi_nguoidung"
  FOREIGN KEY ("ma_nguoi_dung") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "gio_hang" ADD CONSTRAINT "fk_giohang_nguoidung"
  FOREIGN KEY ("ma_nguoi_dung") REFERENCES "nguoi_dung" ("ma_nguoi_dung") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "danh_sach_yeu_thich" ADD CONSTRAINT "fk_wishlist_nguoidung"
  FOREIGN KEY ("ma_nguoi_dung") REFERENCES "nguoi_dung" ("ma_nguoi_dung") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "don_hang" ADD CONSTRAINT "fk_donhang_nguoidung"
  FOREIGN KEY ("ma_nguoi_dung") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "yeu_cau_doi_tra" ADD CONSTRAINT "fk_doitra_nguoidung"
  FOREIGN KEY ("ma_nguoi_dung") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "yeu_cau_doi_tra" ADD CONSTRAINT "fk_doitra_nhanvien"
  FOREIGN KEY ("ma_nhan_vien_kiem_tra") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "danh_gia_san_pham" ADD CONSTRAINT "fk_danhgia_nguoidung"
  FOREIGN KEY ("ma_nguoi_dung") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bai_viet_tin_tuc" ADD CONSTRAINT "fk_baiviet_tacgia"
  FOREIGN KEY ("ma_tac_gia") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "phieu_nhap_kho" ADD CONSTRAINT "fk_phieunhap_nhanvien"
  FOREIGN KEY ("ma_nhan_vien_nhap") REFERENCES "nguoi_dung" ("ma_nguoi_dung") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "danh_muc" ADD CONSTRAINT "fk_danhmuc_cha"
  FOREIGN KEY ("ma_danh_muc_cha") REFERENCES "danh_muc" ("ma_danh_muc") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "san_pham" ADD CONSTRAINT "fk_sanpham_thuonghieu"
  FOREIGN KEY ("ma_thuong_hieu") REFERENCES "thuong_hieu" ("ma_thuong_hieu") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "san_pham" ADD CONSTRAINT "fk_sanpham_danhmuc"
  FOREIGN KEY ("ma_danh_muc") REFERENCES "danh_muc" ("ma_danh_muc") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "hinh_anh_san_pham" ADD CONSTRAINT "fk_hinhanh_sanpham"
  FOREIGN KEY ("ma_san_pham") REFERENCES "san_pham" ("ma_san_pham") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "gio_hang" ADD CONSTRAINT "fk_giohang_sanpham"
  FOREIGN KEY ("ma_san_pham") REFERENCES "san_pham" ("ma_san_pham") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "danh_sach_yeu_thich" ADD CONSTRAINT "fk_wishlist_sanpham"
  FOREIGN KEY ("ma_san_pham") REFERENCES "san_pham" ("ma_san_pham") ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "don_hang" ADD CONSTRAINT "fk_donhang_diachi"
  FOREIGN KEY ("ma_dia_chi_giao") REFERENCES "dia_chi_giao_hang" ("ma_dia_chi") ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "don_hang" ADD CONSTRAINT "fk_donhang_voucher"
  FOREIGN KEY ("ma_voucher") REFERENCES "ma_giam_gia" ("ma_voucher") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "chi_tiet_don_hang" ADD CONSTRAINT "fk_ctdh_donhang"
  FOREIGN KEY ("ma_don_hang") REFERENCES "don_hang" ("ma_don_hang") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "chi_tiet_don_hang" ADD CONSTRAINT "fk_ctdh_sanpham"
  FOREIGN KEY ("ma_san_pham") REFERENCES "san_pham" ("ma_san_pham") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "yeu_cau_doi_tra" ADD CONSTRAINT "fk_doitra_donhang"
  FOREIGN KEY ("ma_don_hang") REFERENCES "don_hang" ("ma_don_hang") DEFERRABLE INITIALLY IMMEDIATE;

-- FIXED: danh_gia_san_pham tham chiếu chi_tiet_don_hang (bằng chứng đã mua hàng)
ALTER TABLE "danh_gia_san_pham" ADD CONSTRAINT "fk_danhgia_ctdh"
  FOREIGN KEY ("ma_chi_tiet_don") REFERENCES "chi_tiet_don_hang" ("ma_chi_tiet_don") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "phieu_nhap_kho" ADD CONSTRAINT "fk_phieunhap_ncc"
  FOREIGN KEY ("ma_thuong_hieu_ncc") REFERENCES "thuong_hieu" ("ma_thuong_hieu") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "chi_tiet_nhap_kho" ADD CONSTRAINT "fk_ctnk_phieunhap"
  FOREIGN KEY ("ma_phieu_nhap") REFERENCES "phieu_nhap_kho" ("ma_phieu_nhap") DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "chi_tiet_nhap_kho" ADD CONSTRAINT "fk_ctnk_sanpham"
  FOREIGN KEY ("ma_san_pham") REFERENCES "san_pham" ("ma_san_pham") DEFERRABLE INITIALLY IMMEDIATE;

-- ============================================================================
-- TRIGGER BẢO VỆ NHẬT KÝ KHO VĨNH VIỄN (QUY TRÌNH 2.5.8 — APPEND-ONLY AUDIT LOG)
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_prevent_inventory_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Nhật ký kho (phieu_nhap_kho / chi_tiet_nhap_kho) là dữ liệu Audit Log vĩnh viễn, không được phép sửa hoặc xóa!';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_phieu_nhap_kho ON "phieu_nhap_kho";
CREATE TRIGGER trg_immutable_phieu_nhap_kho
  BEFORE UPDATE OR DELETE ON "phieu_nhap_kho"
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_inventory_audit_mutation();

DROP TRIGGER IF EXISTS trg_immutable_chi_tiet_nhap_kho ON "chi_tiet_nhap_kho";
CREATE TRIGGER trg_immutable_chi_tiet_nhap_kho
  BEFORE UPDATE OR DELETE ON "chi_tiet_nhap_kho"
  FOR EACH ROW EXECUTE FUNCTION fn_prevent_inventory_audit_mutation();

-- ============================================================================
-- TRIGGER RÀNG BUỘC CẤP ĐỘ (GRADE): CHỈ ÁP DỤNG CHO GUNDAM THUỘC THƯƠNG HIỆU BANDAI
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_validate_bandai_gunpla_grade()
RETURNS TRIGGER AS $$
DECLARE
  v_brand_name text;
  v_is_gunpla boolean;
BEGIN
  IF NEW.cap_do_grade IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT ten_thuong_hieu INTO v_brand_name
  FROM thuong_hieu
  WHERE ma_thuong_hieu = NEW.ma_thuong_hieu;

  IF v_brand_name IS NULL OR v_brand_name NOT ILIKE '%bandai%' THEN
    RAISE EXCEPTION 'Cấp độ (SD, EG, HG, RG, MG, PG...) chỉ áp dụng cho sản phẩm Gundam thuộc thương hiệu Bandai!';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM danh_muc dm
    LEFT JOIN danh_muc parent ON parent.ma_danh_muc = dm.ma_danh_muc_cha
    WHERE dm.ma_danh_muc = NEW.ma_danh_muc
      AND (
        dm.duong_dan_slug = 'gunpla'
        OR parent.duong_dan_slug = 'gunpla'
        OR (
          dm.duong_dan_slug = 'gunpla-mecha'
          AND (NEW.ten_san_pham ILIKE '%gundam%' OR COALESCE(NEW.dong_san_pham, '') ILIKE '%gundam%')
        )
      )
  ) INTO v_is_gunpla;

  IF NOT v_is_gunpla THEN
    RAISE EXCEPTION 'Cấp độ (SD, EG, HG, RG, MG, PG...) chỉ áp dụng cho sản phẩm thuộc dòng Gundam (Gunpla) của Bandai!';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_bandai_gunpla_grade ON "san_pham";
CREATE TRIGGER trg_validate_bandai_gunpla_grade
  BEFORE INSERT OR UPDATE OF "cap_do_grade", "ma_thuong_hieu", "ma_danh_muc", "ten_san_pham", "dong_san_pham" ON "san_pham"
  FOR EACH ROW EXECUTE FUNCTION fn_validate_bandai_gunpla_grade();

-- ============================================================================
-- CHỈ MỤC TỐI ƯU TRUY VẤN (INDEXES)
-- ============================================================================
CREATE INDEX IF NOT EXISTS "idx_san_pham_filter" ON "san_pham" ("da_xoa", "trang_thai_hang", "ma_danh_muc", "ma_thuong_hieu", "cap_do_grade");
CREATE INDEX IF NOT EXISTS "idx_hinh_anh_san_pham_main" ON "hinh_anh_san_pham" ("ma_san_pham", "la_anh_chinh" DESC, "thu_tu" ASC);
CREATE INDEX IF NOT EXISTS "idx_don_hang_user_status" ON "don_hang" ("ma_nguoi_dung", "trang_thai_don_hang", "ngay_tao" DESC);
CREATE INDEX IF NOT EXISTS "idx_don_hang_cron_online" ON "don_hang" ("trang_thai_don_hang", "han_thanh_toan") WHERE "trang_thai_don_hang" = 'CHO_THANH_TOAN';
CREATE INDEX IF NOT EXISTS "idx_don_hang_cron_preorder" ON "don_hang" ("loai_don_hang", "han_tat_toan_pre_order") WHERE "loai_don_hang" = 'PRE_ORDER';
CREATE INDEX IF NOT EXISTS "idx_don_hang_tracking" ON "don_hang" ("ma_van_don_buu_cuc");
CREATE INDEX IF NOT EXISTS "idx_chi_tiet_don_hang_order" ON "chi_tiet_don_hang" ("ma_don_hang");
CREATE INDEX IF NOT EXISTS "idx_chi_tiet_don_hang_product" ON "chi_tiet_don_hang" ("ma_san_pham");
CREATE INDEX IF NOT EXISTS "idx_dia_chi_user" ON "dia_chi_giao_hang" ("ma_nguoi_dung") WHERE "da_xoa" = false;
CREATE UNIQUE INDEX IF NOT EXISTS "uq_dia_chi_default_per_user" ON "dia_chi_giao_hang" ("ma_nguoi_dung") WHERE "la_dia_chi_mac_dinh" = true AND "da_xoa" = false;
CREATE INDEX IF NOT EXISTS "idx_doi_tra_order" ON "yeu_cau_doi_tra" ("ma_don_hang");
CREATE INDEX IF NOT EXISTS "idx_doi_tra_user" ON "yeu_cau_doi_tra" ("ma_nguoi_dung");
CREATE INDEX IF NOT EXISTS "idx_chi_tiet_nhap_kho_phieu" ON "chi_tiet_nhap_kho" ("ma_phieu_nhap");
CREATE INDEX IF NOT EXISTS "idx_bai_viet_chuyen_muc" ON "bai_viet_tin_tuc" ("da_xoa", "da_xuat_ban", "chuyen_muc");
