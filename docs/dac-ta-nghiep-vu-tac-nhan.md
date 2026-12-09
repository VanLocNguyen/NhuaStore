# MÔ TẢ CHI TIẾT NGHIỆP VỤ CỦA TỪNG TÁC NHÂN
> **Dự án:** Hệ thống Thương mại Điện tử Bán Mô Hình Lắp Ráp — **Nhựa Store**  
> **Phạm vi đối chiếu:** Đồng bộ 100% với cơ sở dữ liệu PostgreSQL 16 bảng (`database/schema.sql`, `database/schema.dbml`), Backend Express/Node.js (`backend/src`) và Frontend React/Vite (`frontend/src`).

---

## 2.1. Tác nhân: Khách vãng lai (Guest)

Khách vãng lai là người dùng chưa đăng nhập hệ thống, có thể truy cập toàn bộ thông tin công khai, tìm kiếm sản phẩm, so sánh mô hình và quản lý giỏ hàng tạm trên trình duyệt.

1. **Tra cứu & Xem chi tiết sản phẩm:**
   - Khám phá trang chủ, duyệt danh sách sản phẩm theo cây danh mục cha – con đa cấp (`WITH RECURSIVE` — chọn danh mục cha tự động hiển thị cả sản phẩm thuộc các danh mục con/cháu; dữ liệu mẫu gồm 70 sản phẩm, 16 danh mục, 6 thương hiệu, bao gồm 22 mẫu Blokees & Blind Box).
   - Xem trang chi tiết mô hình bao gồm: giá niêm yết, giá khuyến mãi, giá Flash Sale (nếu đang mở), cấu trúc dữ liệu giá Blind Box (`la_blind_box`, hộp lẻ / Full Box), tình trạng kho 2 lớp (khả dụng/vật lý) hoặc số slot & tiến độ Pre-order (`DAT_NSX` → `VAN_CHUYEN` → `HANG_VE_KHO`), thông số kỹ thuật (thương hiệu, cấp độ Grade áp dụng riêng cho dòng Gundam Bandai, tỉ lệ Scale, chiều cao, độ khó, chất liệu nhựa, phụ kiện kèm theo), thư viện ảnh phân theo 4 nhóm (`ANH_HOP`, `ANH_MO_HINH`, `ANH_RUNNER`, `ANH_PHU_KIEN`), sản phẩm liên quan, sản phẩm đã xem gần đây và các đánh giá đã được duyệt.
2. **Tìm kiếm, Lọc đa tiêu chí & Sắp xếp:**
   - Tìm kiếm theo từ khóa **hỗ trợ tiếng Việt không dấu** trên tên sản phẩm, dòng sản phẩm (Series) và tên thương hiệu.
   - Lọc đồng thời theo nhiều tiêu chí: danh mục, trạng thái hàng (`CO_SAN`, `PRE_ORDER`, `HET_HANG`), khoảng giá, cấp độ Grade Gundam Bandai (`SD`, `EG`, `HG`, `HGUC`, `RG`, `MG`, `MG Ver.Ka`, `MGEX`, `PG`, `PG Unleashed`, `FM`, `RE/100`), tỉ lệ Scale (`1/144`, `1/100`, `1/72`, `1/60`, `1/12`, `Non-scale`), thương hiệu và chương trình Flash Sale.
   - Sắp xếp theo: **Mới nhất**, **Bán chạy nhất**, **Giá tăng dần**, **Giá giảm dần**; hỗ trợ chuyển đổi giao diện xem dạng Lưới (Grid) và Bảng thông số (Bảng Spec).
3. **So sánh sản phẩm:**
   - Chọn tối đa **3 mô hình** đưa vào bảng so sánh đối chiếu song song các tiêu chí: giá bán, thương hiệu, danh mục, cấp độ Grade, tỉ lệ Scale, chiều cao (kèm biểu đồ cột đối chiếu chiều cao trực quan theo cm), độ khó, chất liệu, tình trạng kho/Pre-order và danh sách phụ kiện kèm theo.
   - Hỗ trợ bộ lọc **"Chỉ hiện điểm khác biệt"** và thao tác thêm vào giỏ / mua ngay trực tiếp từ bảng so sánh.
4. **Xem tin tức, hướng dẫn & sự kiện:**
   - Đọc danh sách và chi tiết bài viết phân theo 3 chuyên mục: **Tin mở bán & Phát hành** (`TIN_MO_BAN`), **Hướng dẫn lắp ráp** (`HUONG_DAN_RAP`) và **Sự kiện & Workshop** (`SU_KIEN_WORKSHOP`).
5. **Xem thông tin cửa hàng & Chính sách:**
   - Xem địa chỉ showroom, hotline, email hỗ trợ, giờ mở cửa, bản đồ vị trí cửa hàng (`/cua-hang`, `/chinh-sach`).
   - Tra cứu chính sách bảo hành runner gãy & đổi trả 7 ngày (quy định bắt buộc Video Unboxing), chính sách đóng gói chống sốc & vận chuyển GHN/GHTK, chính sách đặt cọc Pre-order và cơ chế hạng thành viên.
6. **Quản lý giỏ hàng tạm (LocalStorage):**
   - Thêm sản phẩm vào giỏ, tăng/giảm số lượng, xóa sản phẩm trong giỏ hàng lưu tạm trên trình duyệt (`LocalStorage`) trước khi đăng nhập.
7. **Xác thực & Khôi phục tài khoản:**
   - **Đăng ký tài khoản mới:** Nhập họ tên, email, SĐT, mật khẩu → hệ thống gửi **mã OTP 6 số qua Email** (hiệu lực 5 phút, cho phép gửi lại sau 60 giây; nhập sai quá 5 lần tự động khóa xác thực OTP trong 15 phút) → xác thực thành công chuyển trạng thái tài khoản sang `HOAT_DONG`.
   - **Đăng nhập:** Xác thực Email + mật khẩu (băm `bcrypt`), cấp cặp JWT Access Token & Refresh Token (Refresh Token lưu băm `SHA-256` kèm cơ chế rotation khi làm mới); đăng nhập sai 5 lần liên tiếp tự động tạm khóa 15 phút.
   - **Quên mật khẩu:** Nhập email tài khoản → nhận mã OTP 6 số khôi phục mật khẩu (`QUEN_MAT_KHAU`, hiệu lực 5 phút) → nhập OTP và mật khẩu mới để đặt lại mật khẩu và thu hồi toàn bộ phiên đăng nhập cũ.
8. **Hỗ trợ & Tư vấn trực tuyến qua Zalo:**
   - Chuyển nhanh sang kênh **Zalo OA** từ nút nổi góc phải màn hình, footer hoặc trang chi tiết sản phẩm để gặp trực tiếp tư vấn viên (khi khách đang ở trang chi tiết sản phẩm, hệ thống tự động sao chép sẵn tên/đường dẫn sản phẩm vào clipboard để tiện gửi cho nhân viên).

---

## 2.2. Tác nhân: Khách hàng thành viên (Member / Customer)

Khách hàng thành viên là người dùng đã xác thực tài khoản (`vai_tro = KHACH_HANG`, `trang_thai_tai_khoan = HOAT_DONG`).

1. **Thừa hưởng:** Kế thừa toàn bộ chức năng của Khách vãng lai.
2. **Quản lý tài khoản & Hồ sơ cá nhân:**
   - Đăng xuất an toàn (thu hồi `refresh_token_hash` phía máy chủ).
   - Đổi mật khẩu tài khoản (xác thực mật khẩu cũ, tự động hủy refresh token cũ).
   - Cập nhật thông tin hồ sơ: họ tên, giới tính, ngày sinh, ảnh đại diện (avatar), số điện thoại (**thay đổi SĐT bắt buộc xác thực mã OTP 6 số** `DOI_THONG_TIN` gửi qua Email).
   - Theo dõi điểm tích lũy (`10.000 VNĐ = 1 điểm`), tổng chi tiêu các đơn hoàn thành và tiến độ 4 hạng thành viên (`NEWBIE`, `ME_NHUA`, `NGHIEN_NHUA`, `TRUM_NHUA`).
3. **Quản lý Sổ địa chỉ giao hàng (Địa chỉ 2 cấp):**
   - Thêm, sửa, xóa mềm (`da_xoa = true`) địa chỉ giao hàng theo chuẩn 2 cấp hành chính (**Phường/Xã** – **Tỉnh/Thành phố**, kèm mã địa giới GHN nếu có).
   - Thiết lập địa chỉ mặc định (Backend đảm bảo mỗi người dùng chỉ có duy nhất 1 địa chỉ mặc định tại một thời điểm).
4. **Đồng bộ giỏ hàng & Danh sách yêu thích (Wishlist):**
   - Tự động gộp cộng dồn giỏ hàng tạm từ `LocalStorage` vào bảng `gio_hang` trên máy chủ ngay khi đăng nhập (ràng buộc `UNIQUE (ma_nguoi_dung, ma_san_pham)` chống trùng lặp).
   - Lưu/bỏ lưu sản phẩm yêu thích (`danh_sach_yeu_thich`) và quản lý tại trang `/yeu-thich`.
5. **Đặt hàng sản phẩm có sẵn (`IN_STOCK`):**
   - Hỗ trợ 2 chế độ thanh toán độc lập: **Thanh toán từ Giỏ hàng (`CART`)** và **Mua ngay (`BUY_NOW`)** không làm ảnh hưởng đến giỏ hàng hiện có.
   - Hệ thống tự động tách riêng các sản phẩm có sẵn (`IN_STOCK`) và sản phẩm đặt trước (`PRE_ORDER`) thành các đơn hàng độc lập; tự động áp dụng giá Flash Sale nếu còn hiệu lực và còn suất.
   - Tính phí vận chuyển qua API **GHN / GHTK**, chọn áp dụng **Mã giảm giá (Voucher)** (`PHAN_TRAM`, `SO_TIEN_CO_DINH`, `FREESHIP`) phù hợp hạng thành viên và giá trị đơn tối thiểu.
   - Thanh toán qua 2 phương thức:
     - **COD (Thanh toán khi nhận hàng):** Với đơn COD tổng giá trị **trên 3.000.000 VNĐ**, bắt buộc yêu cầu và xác thực **mã OTP 6 số** (`XAC_NHAN_COD`) gửi qua Email trước khi khởi tạo đơn.
     - **Ví điện tử MoMo (QR / App):** Khởi tạo link thanh toán MoMo API v2, hệ thống khóa dòng (`SELECT ... FOR UPDATE`) và giữ tồn kho khả dụng trong **20 phút** (`han_thanh_toan`); sau khi hoàn tất thanh toán MoMo chuyển hướng về trang kết quả `/checkout/result`.
   - Toàn bộ thông tin người nhận, địa chỉ giao hàng và đơn giá tại thời điểm đặt được lưu cố định dạng bản chụp (`snapshot`) để bảo toàn lịch sử vĩnh viễn.
6. **Đặt cọc & Tất toán mô hình Pre-order (`PRE_ORDER`):**
   - Bắt buộc đặt cọc trực tuyến qua **MoMo** theo số tiền cọc cố định (`tien_coc_pre_order`) hoặc tỷ lệ % (`ty_le_coc_pre_order`) của sản phẩm để trừ và giữ slot (`so_slot_pre_order`).
   - Theo dõi tiến độ lô hàng qua 3 chặng (`DAT_NSX` → `VAN_CHUYEN` → `HANG_VE_KHO`).
   - Khi hàng về kho (`CHO_TAT_TOAN`), thực hiện thanh toán phần tiền còn lại qua MoMo trong thời hạn **7 ngày** (`han_tat_toan_pre_order`) để chuyển sang quy trình đóng gói và giao hàng.
7. **Quản lý đơn hàng & Hủy đơn:**
   - Xem danh sách đơn hàng, lọc theo trạng thái, theo dõi nhật ký mốc chuyển trạng thái (`lich_su_trang_thai` JSONB) và mã vận đơn GHN/GHTK.
   - **Thanh toán lại đơn MoMo (`POST /api/orders/:id/retry-payment`):** Đối với đơn hàng ở trạng thái `CHO_THANH_TOAN` vẫn còn trong hạn 20 phút, khách có thể tạo lại liên kết thanh toán MoMo trực tiếp tại trang tài khoản.
   - Chủ động hủy đơn hàng khi đơn còn ở trạng thái `CHO_THANH_TOAN` hoặc `CHO_XAC_NHAN`: hệ thống tự động hoàn tồn kho khả dụng (hoặc hoàn slot Pre-order), hoàn lại 1 lượt sử dụng Voucher và tự động gửi lệnh hoàn tiền qua MoMo nếu đơn đã thanh toán/đặt cọc.
8. **Yêu cầu đổi trả / hoàn tiền (Trong 7 ngày):**
   - Gửi yêu cầu đổi trả đối với đơn hàng ở trạng thái `HOAN_THANH` chưa quá **7 ngày** kể từ `ngay_hoan_thanh`.
   - Chọn lý do (`GAY_RUNNER`, `THIEU_PART`, `MOP_HOP_NANG`, `GIAO_SAI_HANG`), nguyện vọng (`DOI_KIT_MOI` hoặc `HOAN_TIEN`), **bắt buộc đính kèm/tải lên Video Unboxing liền mạch từ lúc nguyên seal và ảnh chụp cận cảnh part lỗi**.
   - Theo dõi kết quả kiểm định của Nhân viên kho và quyết định phê duyệt/hoàn tiền của Quản trị viên.
9. **Đánh giá sản phẩm đã mua:**
   - Xem danh sách các sản phẩm thuộc đơn hàng `HOAN_THANH` chưa đánh giá.
   - Chấm điểm từ **1 đến 5 sao**, viết nhận xét và gửi kèm ảnh mô hình thành phẩm sau khi lắp ráp. Ràng buộc kỹ thuật 1-1 với `chi_tiet_don_hang` (`ma_chi_tiet_don [unique]`) đảm bảo chỉ khách đã mua và hoàn thành đơn mới được đánh giá, mỗi dòng sản phẩm chỉ đánh giá duy nhất 1 lần.

---

## 2.3. Tác nhân: Nhân viên cửa hàng (Staff)

Nhân viên cửa hàng (`vai_tro = NHAN_VIEN`) vận hành đơn hàng, kho bãi, kiểm định đổi trả và biên tập tin tức tại cổng nội bộ `/staff`.

1. **Xác thực nội bộ:**
   - Đăng nhập bằng tài khoản được Quản trị viên cấp quyền (`NHAN_VIEN`), đổi mật khẩu cá nhân và đăng xuất an toàn.
2. **Xử lý đơn hàng 4 bước (Quản lý tồn kho 2 lớp):**
   - **Bước 1 — Xác nhận đơn (`CONFIRM`):** Tiếp nhận đơn ở trạng thái `CHO_XAC_NHAN`, hệ thống kiểm tra tồn kho vật lý (`so_luong_ton_kho`) đủ hàng mới cho phép chuyển sang `DA_XAC_NHAN`.
   - **Bước 2 — Đóng gói & In ấn (`PACK`):** Kiểm tra nguyên seal hộp/runner, bọc màng xốp chống sốc, chuyển trạng thái sang `DANG_DONG_GOI`; sử dụng tính năng **In phiếu nhặt hàng (Pick-list) & Tem vận đơn** trực tiếp từ cổng Staff.
   - **Bước 3 — Xuất kho & Bàn giao vận chuyển (`SHIP`):** Hệ thống khóa dòng sản phẩm, thực hiện **trừ tồn kho vật lý (`so_luong_ton_kho`)**, gọi API **GHN / GHTK** khởi tạo và lưu mã vận đơn (`ma_van_don_buu_cuc`), chuyển đơn sang `DANG_GIAO`.
   - **Bước 4 — Hoàn thành đơn (`COMPLETE`):** Xác nhận giao hàng thành công (hoặc tự động hoàn tất qua Webhook vận chuyển), cập nhật `HOAN_THANH`, `DA_THANH_TOAN` và mốc `ngay_hoan_thanh`.
3. **Quản lý kho hàng 2 lớp & Audit Log bất biến:**
   - **Lập phiếu nhập kho (`NHAP_KHO`):** Chọn thương hiệu NCC, sản phẩm, số lượng nhập và đơn giá nhập → tự động cộng đồng thời cả tồn vật lý (`so_luong_ton_kho`) lẫn tồn khả dụng (`so_luong_kha_dung`), tự chuyển sản phẩm `HET_HANG` về `CO_SAN`.
   - **Kiểm kê & Điều chỉnh kho (`KIEM_KE_DIEU_CHINH`):** Nhập số lượng thực đếm tại kho và bắt buộc nhập lý do giải trình → hệ thống tự tính `chenh_lech`, ghi lại tồn trước/sau biến động và đồng bộ lại tồn kho 2 lớp.
   - **Theo dõi cảnh báo tồn kho thấp:** Xem danh sách các sản phẩm có sẵn đang chạm ngưỡng tồn khả dụng thấp (`≤ 5` hộp) ngay trên cổng Staff và bấm **"Nhập bổ sung"** để điền nhanh phiếu nhập.
   - **Tra cứu Audit Log kho bất biến:** Mọi phiếu `NHAP_KHO`, `KIEM_KE_DIEU_CHINH`, `NHAP_KHO_LOI` đều được bảo vệ bởi Trigger PostgreSQL (`trg_immutable_phieu_nhap_kho`, `trg_immutable_chi_tiet_nhap_kho`), nghiêm cấm sửa hoặc xóa vĩnh viễn.
4. **Tiếp nhận & Kiểm định hàng đổi trả:**
   - Xem hồ sơ khiếu nại, mở kiểm tra Video Unboxing và ảnh chụp part lỗi từ khách hàng.
   - Xác nhận kết quả kiểm định:
     - **`NGUYEN_VEN` (Đạt điều kiện):** Hệ thống tự động cộng số lượng vào kho hàng lỗi (`so_luong_kho_loi`), tự lập phiếu `NHAP_KHO_LOI` bất biến và chuyển hồ sơ sang trạng thái chờ Quản trị viên phê duyệt đổi kit/hoàn tiền.
     - **`KHONG_NGUYEN_VEN` (Từ chối):** Từ chối yêu cầu nếu sản phẩm đã bị bóc seal runner, cắt part, dán keo hoặc sơn lỗi.
5. **Biên tập nội dung (CMS):**
   - Tạo mới, chỉnh sửa, tải lên ảnh bìa trực tiếp (`POST /api/uploads/image`) và xóa mềm (`da_xoa = true`) các bài viết thuộc 3 chuyên mục: `TIN_MO_BAN`, `HUONG_DAN_RAP`, `SU_KIEN_WORKSHOP`.
6. **Tư vấn & Hỗ trợ khách hàng:**
   - Tiếp nhận và giải đáp thắc mắc về sản phẩm, dụng cụ lắp ráp và tiến độ đơn hàng trực tiếp qua kênh **Zalo OA**.

---

## 2.4. Tác nhân: Quản trị viên (Admin)

Quản trị viên (`vai_tro = QUAN_TRI_VIEN`) có toàn quyền quản trị hệ thống tại cổng `/admin` (và được phép truy cập cả cổng `/staff`).

1. **Quản trị tài khoản & Phân quyền RBAC:**
   - Xem danh sách toàn bộ tài khoản người dùng (Khách hàng, Nhân viên, Quản trị viên).
   - Tạo mới tài khoản nội bộ (`NHAN_VIEN`, `QUAN_TRI_VIEN`) ở trạng thái `HOAT_DONG`.
   - Khóa tạm (`TAM_KHOA` — tự động thu hồi `refresh_token_hash`), mở khóa (`HOAT_DONG`) hoặc thay đổi vai trò tài khoản.
   - Điều chỉnh thủ công **điểm tích lũy (`diem_tich_luy`)** và **hạng thành viên (`hang_thanh_vien`)** của khách hàng khi cần xử lý nghiệp vụ đặc biệt.
2. **Quản lý Danh mục, Thương hiệu & Sản phẩm (Soft Delete):**
   - Toàn quyền thêm mới, cập nhật và xóa mềm (`da_xoa = true`, bảo toàn toàn bộ lịch sử đơn hàng/nhập kho) đối với sản phẩm, danh mục và thương hiệu.
   - Quản lý thư viện 4 nhóm ảnh sản phẩm (`ANH_HOP`, `ANH_MO_HINH`, `ANH_RUNNER`, `ANH_PHU_KIEN`) hỗ trợ tải ảnh trực tiếp lên máy chủ (`POST /api/uploads/image`) hoặc nhập URL, với cơ chế xóa cứng (`Hard Delete`) khi dọn ảnh lỗi/thừa.
   - Cấu hình giá niêm yết/khuyến mãi, thông số kỹ thuật, cấu hình Pre-order (tiền cọc cố định, % cọc, số slot, ngày phát hành dự kiến). Quy tắc cấp độ `cap_do_grade` chỉ dành cho Gunpla Bandai được kiểm soát chặt ở cả Backend lẫn Database Trigger (`trg_validate_bandai_gunpla_grade`).
3. **Điều phối tiến độ lô hàng Pre-order:**
   - Cập nhật tiến độ sản phẩm Pre-order qua 3 mốc: `DAT_NSX` → `VAN_CHUYEN` → `HANG_VE_KHO`.
   - Khi chuyển sang **`HANG_VE_KHO`**, hệ thống tự động chuyển toàn bộ đơn `DA_DAT_COC` của sản phẩm đó sang `CHO_TAT_TOAN`, thiết lập hạn tất toán **7 ngày** và gửi Email nhắc tất toán hàng loạt cho từng khách hàng đã đặt cọc.
4. **Quản lý Khuyến mãi (Voucher) & Flash Sale:**
   - Tạo mới và xóa mềm mã giảm giá (`ma_giam_gia`) theo 3 loại: giảm theo `%` (`PHAN_TRAM`), giảm số tiền cố định (`SO_TIEN_CO_DINH`) và miễn phí vận chuyển (`FREESHIP`), thiết lập giá trị đơn tối thiểu, số lượng lượt dùng, ngày hết hạn và phân quyền theo **4 hạng thành viên** (`TAT_CA`, `NEWBIE`, `ME_NHUA`, `NGHIEN_NHUA`, `TRUM_NHUA`).
   - Cấu hình chiến dịch **Flash Sale** trên từng sản phẩm (giá Flash Sale, thời điểm bắt đầu – kết thúc và số suất mở bán).
5. **Phê duyệt Đổi trả, Hoàn tiền MoMo & Kiểm duyệt Đánh giá:**
   - Ra quyết định cuối cùng cho các phiếu đổi trả đã qua Staff kiểm định: **Duyệt đổi kit mới (`DA_DUYET_DOI_HANG`)**, **Hoàn tiền (`DA_HOAN_TIEN`)** — tự động gọi **MoMo Refund API** nếu đơn thanh toán qua MoMo, lưu `ma_hoan_tien_momo` và chuyển đơn sang `DA_HOAN_TIEN` — hoặc **Từ chối (`TU_CHOI`)**.
   - Kiểm duyệt danh sách đánh giá sản phẩm của khách hàng: **Duyệt hiển thị (`DA_DUYET`)**, **Ẩn (`BI_TU_CHOI`)** hoặc **Xóa** đánh giá vi phạm/rác.
6. **Dashboard phân tích & Xuất báo cáo:**
   - Theo dõi các chỉ số tổng quan (KPI): doanh thu đơn hoàn thành, tổng đơn hàng, số đơn Pre-order, số yêu cầu đổi trả chờ duyệt.
   - Xem **Biểu đồ doanh thu theo thời gian**, **Biểu đồ phân bố doanh số theo 4 hạng thành viên**, **Tỷ lệ hủy đơn & tỷ lệ đổi trả** và bảng cảnh báo sản phẩm tồn kho khả dụng thấp (`≤ 5` hộp).
   - Xuất file báo cáo doanh thu và danh sách đơn hàng ra định dạng **Excel (`.xlsx`)** và **PDF (`.pdf`)**.
7. **Cấu hình vận hành & Tích hợp ngoài:**
   - Quản lý các tham số kết nối hệ thống (CSDL PostgreSQL local hoặc Cloud **Neon** qua `DATABASE_URL`, JWT, MoMo Sandbox/Production API, GHN/GHTK API & Webhook, SMTP Email, ngưỡng cảnh báo tồn kho, thời hạn thanh toán và `AUTO_INIT_DB` khi triển khai trọn bộ trên **Render** bằng `render.yaml`) thông qua bộ cấu hình môi trường (`.env`) của máy chủ.

---

## 2.5. Tác nhân: Tiến trình tự động (Automated System — Cron Workers & Webhooks)

Tác nhân hệ thống vận hành tự động ở tầng nền (Background Worker bằng `node-cron` và Webhook Listeners), không cần can thiệp thủ công.

1. **Tự động hủy đơn thanh toán trực tuyến quá hạn (`* * * * *` — mỗi 1 phút):**
   - Quét các đơn hàng ở trạng thái `CHO_THANH_TOAN` đã vượt quá mốc `han_thanh_toan` (mặc định **20 phút**).
   - Tự động chuyển trạng thái đơn sang `DA_HUY`, ghi nhận lịch sử trạng thái JSONB, hoàn lại số lượng vào `so_slot_pre_order` (với đơn `PRE_ORDER`) hoặc `so_luong_kha_dung` (với đơn `IN_STOCK`) và hoàn lại 1 lượt sử dụng mã Voucher (nếu có).
2. **Tự động hủy đơn Pre-order quá hạn tất toán (`*/15 * * * *` — mỗi 15 phút):**
   - Quét các đơn `PRE_ORDER` ở trạng thái `CHO_TAT_TOAN` đã quá thời hạn `han_tat_toan_pre_order` (**7 ngày** kể từ khi Admin bật `HANG_VE_KHO` và gửi email nhắc tất toán).
   - Tự động chuyển đơn sang `DA_HUY` và ghi nhận lý do quá hạn tất toán theo chính sách cọc.
3. **Tự động đồng bộ điểm thưởng & Xét nâng/hạ hạng thành viên (`0 * * * *` — mỗi 1 giờ):**
   - Tổng hợp `tong_chi_tieu` từ tất cả các đơn hàng đạt trạng thái `HOAN_THANH` của từng khách hàng (`KHACH_HANG`).
   - Tự động quy đổi điểm tích lũy (**10.000 VNĐ = 1 điểm**) và cập nhật hạng thành viên tương ứng:
     - `NEWBIE`: dưới 3.000.000 VNĐ
     - `ME_NHUA`: từ 3.000.000 VNĐ
     - `NGHIEN_NHUA`: từ 10.000.000 VNĐ
     - `TRUM_NHUA`: từ 25.000.000 VNĐ
4. **Tự động quét & cảnh báo tồn kho thấp (`0 */6 * * *` — mỗi 6 giờ):**
   - Quét các sản phẩm có sẵn (`la_pre_order = false`, `da_xoa = false`) có tồn khả dụng chạm ngưỡng an toàn (`so_luong_kha_dung ≤ 5` hộp).
   - Ghi nhận cảnh báo hệ thống và tự động gửi Email bảng danh sách sản phẩm cần nhập bổ sung tới các tài khoản `NHAN_VIEN` và `QUAN_TRI_VIEN` đang hoạt động (khi SMTP được cấu hình).
5. **Đồng bộ Webhook Thanh toán MoMo IPN (`POST /api/webhooks/momo`):**
   - Tiếp nhận và kiểm tra chữ ký điện tử IPN từ cổng thanh toán MoMo.
   - Tự động cập nhật `ma_giao_dich_momo` (`transId`), xóa `han_thanh_toan`, ghi lịch sử JSONB và chuyển trạng thái tương ứng:
     - Đơn hàng thường: `CHO_THANH_TOAN` → `CHO_XAC_NHAN` (`DA_THANH_TOAN`).
     - Đơn đặt cọc Pre-order: `CHO_THANH_TOAN` → `DA_DAT_COC` (`DA_COC`), cập nhật `tien_coc_da_tra` và `tien_con_lai_phai_tra`.
     - Đơn tất toán Pre-order (`-SETTLE`): `CHO_TAT_TOAN` → `CHO_XAC_NHAN` (`DA_THANH_TOAN`, `tien_con_lai_phai_tra = 0`).
6. **Đồng bộ Webhook Vận chuyển GHN / GHTK (`POST /api/webhooks/shipping/:carrier`):**
   - Lắng nghe tín hiệu Webhook cập nhật hành trình theo `ma_van_don_buu_cuc` từ API GHN và GHTK, tự động nối sự kiện vào `lich_su_trang_thai`.
   - Khi đơn vị vận chuyển báo **Giao hàng thành công**, hệ thống tự động chuyển đơn sang `HOAN_THANH`, cập nhật `trang_thai_thanh_toan = DA_THANH_TOAN`, `tien_con_lai_phai_tra = 0` và ghi mốc `ngay_hoan_thanh` (làm cơ sở tính hạn 7 ngày đổi trả và mở quyền đánh giá sản phẩm).

---

## 2.6. Bảng tổng hợp quy tắc nghiệp vụ cốt lõi (Business Rules)

| Mã quy tắc | Nội dung ràng buộc trong hệ thống | Tầng thực thi |
| :--- | :--- | :--- |
| **BR-01 (OTP & Lockout)** | Mã OTP gồm 6 số, hiệu lực 5 phút, giới hạn gửi lại sau 60 giây. Nhập sai OTP hoặc mật khẩu 5 lần liên tiếp tự động tạm khóa 15 phút; Refresh Token lưu băm SHA-256 kèm rotation. | Backend (`auth.routes.js`) + DB (`nguoi_dung`) |
| **BR-02 (COD OTP > 3 triệu)** | Đơn thanh toán COD có tổng thanh toán `> 3.000.000 VNĐ` bắt buộc xác thực OTP 6 số (`XAC_NHAN_COD`). | Backend (`order.routes.js`) + Frontend (`CheckoutPage.jsx`) |
| **BR-03 (Tồn kho 2 lớp)** | Đặt đơn trừ `so_luong_kha_dung` (`SELECT ... FOR UPDATE`); xuất kho (`SHIP`) trừ `so_luong_ton_kho`; hủy đơn hoàn `so_luong_kha_dung` / `so_slot_pre_order`. | Backend (`order.routes.js`, `staff.routes.js`, `cron.jobs.js`) |
| **BR-04 (Audit Log bất biến)** | Bảng `phieu_nhap_kho` và `chi_tiet_nhap_kho` chỉ cho phép `INSERT`, chặn tuyệt đối `UPDATE`/`DELETE`. | PostgreSQL Trigger (`trg_immutable_*`) |
| **BR-05 (Grade Gunpla Bandai)** | `cap_do_grade` chỉ được phép gán cho sản phẩm Gundam thuộc thương hiệu Bandai Spirits. | Backend (`admin.routes.js`) + PostgreSQL Trigger (`trg_validate_bandai_gunpla_grade`) |
| **BR-06 (Đánh giá 1-1)** | Chỉ chủ đơn hàng ở trạng thái `HOAN_THANH` mới được đánh giá; mỗi `chi_tiet_don_hang` chỉ đánh giá đúng 1 lần (`UNIQUE`). | Backend (`review.routes.js`) + DB (`danh_gia_san_pham`) |
| **BR-07 (Đổi trả 7 ngày)** | Chỉ chấp nhận trong 7 ngày từ `ngay_hoan_thanh`, bắt buộc có Video Unboxing và ảnh part lỗi. | Backend (`order.routes.js`, `staff.routes.js`, `admin.routes.js`) |
| **BR-08 (Soft Delete & Snapshot)** | Không xóa cứng đơn hàng, chi tiết đơn và sản phẩm/danh mục/thương hiệu/voucher đã phát sinh giao dịch; lưu snapshot giá & địa chỉ tại thời điểm đặt. | PostgreSQL Schema (`database/schema.sql`) |
