// ============================================================================
// NHỰA STORE — FIGMA LOCAL PLUGIN: TỰ ĐỘNG TÁCH SECTION & NỐI PROTOTYPE
// Chạy miễn phí trên gói Figma Starter (Figma Desktop -> Plugins -> Development -> Import plugin from manifest...)
// Hỗ trợ tự động cả 3 Page: 01 — Khách hàng | 02 — Nhân viên | 03 — Quản trị viên
// ============================================================================

const SCREEN_NAMES = {
  // Page 1: Khách hàng
  '01-Trang-Chu-Cua-Hang': '01. Trang chủ & Cửa hàng',
  '02-Trang-Chu-Menu-Danh-Muc': '02. Trang chủ — Mở Menu Danh mục',
  '03-Trang-Chu-Flash-Sale': '03. Danh sách Flash Sale',
  '04-Trang-Chu-Pre-Order': '04. Danh sách Pre-order',
  '05-Chi-Tiet-San-Pham': '05. Chi tiết Sản phẩm',
  '06-Danh-Sach-Yeu-Thich': '06. Danh sách Yêu thích',
  '07-So-Sanh-Mo-Hinh': '07. So sánh Mô hình',
  '08-Gio-Hang': '08. Giỏ hàng tách Sẵn & Pre-order',
  '09-Thanh-Toan-Checkout': '09. Thanh toán 2 cấp (GHN/GHTK)',
  '10-Ket-Qua-MoMo': '10. Kết quả Thanh toán MoMo 20p',
  '11-Dang-Nhap-OTP': '11. Đăng nhập & Xác thực OTP',
  '12-Tai-Khoan-Ho-So-Ca-Nhan': '12. Hồ sơ cá nhân & Hạng thành viên',
  '13-Tai-Khoan-So-Dia-Chi': '13. Sổ địa chỉ 2 cấp',
  '14-Tai-Khoan-Don-Hang': '14. Đơn hàng & Pre-order',
  '15-Tai-Khoan-Doi-Tra-7-Ngay': '15. Yêu cầu Đổi trả 7 ngày',
  '16-Tin-Tuc-Va-Chat-24-7': '16. Tin tức & Chat 24/7',
  '17-Cua-Hang-Va-Chinh-Sach': '17. Thông tin Cửa hàng & Chính sách',
  // Page 2: Nhân viên
  '01-Nhan-Vien-Xu-Ly-Don-Hang': '01. Nhân viên — Xử lý Đơn hàng 4 bước',
  '02-Nhan-Vien-Ton-Kho-2-Lop': '02. Nhân viên — Tồn kho 2 lớp & Audit Log',
  '03-Nhan-Vien-Kiem-Dinh-Doi-Tra': '03. Nhân viên — Kiểm định Đổi trả',
  '04-Nhan-Vien-Quan-Ly-Bai-Viet': '04. Nhân viên — Quản lý Bài viết CMS',
  // Page 3: Quản trị viên
  '01-Admin-Tong-Quan-Doanh-Thu': '01. Quản trị — Tổng quan Doanh thu',
  '02-Admin-San-Pham-FlashSale-PreOrder': '02. Quản trị — Sản phẩm & Flash Sale',
  '03-Admin-Danh-Muc-Hang-Coupon': '03. Quản trị — Danh mục, Hãng & Coupon',
  '04-Admin-Duyet-Doi-Tra-MoMo': '04. Quản trị — Duyệt Đổi trả & MoMo',
  '05-Admin-Phan-Quyen-RBAC-Danh-Gia': '05. Quản trị — Phân quyền RBAC & Đánh giá'
};

// Luật nối Prototype theo nội dung nút/chữ Tiếng Việt (áp dụng riêng cho từng viewport Desktop -> Desktop, Mobile -> Mobile)
const LINK_RULES = [
  // --- PAGE 01: KHÁCH HÀNG ---
  { match: /^trang chủ$|^tiếp tục mua sắm|^← tiếp tục mua sắm|^tất cả sản phẩm$|^nhựa store$/i, target: '01-Trang-Chu-Cua-Hang' },
  { match: /^☰\s*danh mục|^danh mục$/i, target: '02-Trang-Chu-Menu-Danh-Muc', altWhenOnTarget: '01-Trang-Chu-Cua-Hang' },
  { match: /^flash sale$/i, target: '03-Trang-Chu-Flash-Sale' },
  { match: /^pre-order$/i, target: '04-Trang-Chu-Pre-Order' },
  { match: /^xem chi tiết$|^rg 1\/144 rx-93|^mg 1\/100 msn-04|^motor nuclear|^frame arms girl/i, target: '05-Chi-Tiet-San-Pham' },
  { match: /^yêu thích$/i, target: '06-Danh-Sach-Yeu-Thich' },
  { match: /^so sánh$|^đối chiếu ngay|^đối chiếu mẫu khác/i, target: '07-So-Sanh-Mo-Hinh' },
  { match: /^giỏ hàng$|^← quay lại giỏ hàng|^chuyển mẫu có sẵn vào giỏ/i, target: '08-Gio-Hang' },
  { match: /^mua ngay|^đặt cọc ngay|^tiến hành thanh toán|^thanh toán đặt cọc/i, target: '09-Thanh-Toan-Checkout' },
  { match: /^hoàn tất đặt hàng|^xác nhận đặt cọc momo/i, target: '10-Ket-Qua-MoMo' },
  { match: /^đăng nhập$|^đăng xuất$/i, target: '11-Dang-Nhap-OTP' },
  { match: /^nguyễn văn lộc$|^hồ sơ & hạng thành viên|^hạng thành viên/i, target: '12-Tai-Khoan-Ho-So-Ca-Nhan' },
  { match: /^sổ địa chỉ|^quản lý sổ địa chỉ/i, target: '13-Tai-Khoan-So-Dia-Chi' },
  { match: /^đơn hàng|^xem đơn hàng của tôi$|^tra cứu đơn hàng/i, target: '14-Tai-Khoan-Don-Hang' },
  { match: /^đổi trả 7 ngày|^quy định đổi trả|^yêu cầu đổi trả/i, target: '15-Tai-Khoan-Doi-Tra-7-Ngay' },
  { match: /^tin tức$|^xem tất cả|^mở chat hỗ trợ trực tuyến$|^mở chatbot faq|^hỗ trợ 24\/7$/i, target: '16-Tin-Tuc-Va-Chat-24-7' },
  { match: /^cửa hàng & chính sách$|^showroom, hotline & bản đồ cửa hàng$|^bảo hành runner & đổi trả 7 ngày$/i, target: '17-Cua-Hang-Va-Chinh-Sach' },

  // --- PAGE 02: NHÂN VIÊN ---
  { match: /^1\.\s*xử lý đơn hàng/i, target: '01-Nhan-Vien-Xu-Ly-Don-Hang' },
  { match: /^2\.\s*tồn kho 2 lớp/i, target: '02-Nhan-Vien-Ton-Kho-2-Lop' },
  { match: /^3\.\s*kiểm định đổi trả/i, target: '03-Nhan-Vien-Kiem-Dinh-Doi-Tra' },
  { match: /^4\.\s*quản lý bài viết/i, target: '04-Nhan-Vien-Quan-Ly-Bai-Viet' },

  // --- PAGE 03: QUẢN TRỊ VIÊN ---
  { match: /^1\.\s*tổng quan & báo cáo/i, target: '01-Admin-Tong-Quan-Doanh-Thu' },
  { match: /^2\.\s*sản phẩm, flash sale/i, target: '02-Admin-San-Pham-FlashSale-PreOrder' },
  { match: /^3\.\s*danh mục, hãng/i, target: '03-Admin-Danh-Muc-Hang-Coupon' },
  { match: /^4\.\s*duyệt đổi trả/i, target: '04-Admin-Duyet-Doi-Tra-MoMo' },
  { match: /^5\.\s*phân quyền rbac/i, target: '05-Admin-Phan-Quyen-RBAC-Danh-Gia' }
];

function extractScreenKey(nodeName) {
  const clean = String(nodeName || '').trim();
  const m = clean.match(/^(?:Desktop|Mobile)-(.+)$/);
  if (m && SCREEN_NAMES[m[1]]) return { mode: clean.startsWith('Desktop-') ? 'Desktop' : 'Mobile', key: m[1] };
  // Also match already-promoted Vietnamese names
  for (const [k, label] of Object.entries(SCREEN_NAMES)) {
    if (clean === label + ' — Desktop') return { mode: 'Desktop', key: k };
    if (clean === label + ' — Mobile') return { mode: 'Mobile', key: k };
  }
  return null;
}

function findClickableHost(textNode, screenFrame) {
  // Climb up to nearest compact button/container (so user can click the whole button, not just the letters)
  let cur = textNode;
  while (cur.parent && cur.parent !== screenFrame && cur.parent.type === 'FRAME') {
    const p = cur.parent;
    if (p.width <= 340 && p.height <= 96 && p.width < screenFrame.width * 0.85) {
      cur = p;
    } else {
      break;
    }
  }
  return cur;
}

async function run() {
  const page = figma.currentPage;

  // 1. Discover all Desktop & Mobile screen frames on current page
  const desktopMap = new Map();
  const mobileMap = new Map();
  const candidates = page.findAll((n) => n.type === 'FRAME' && !!extractScreenKey(n.name));

  for (const frame of candidates) {
    const info = extractScreenKey(frame.name);
    if (!info) continue;
    if (info.mode === 'Desktop' && !desktopMap.has(info.key)) desktopMap.set(info.key, frame);
    if (info.mode === 'Mobile' && !mobileMap.has(info.key)) mobileMap.set(info.key, frame);
  }

  if (desktopMap.size === 0 && mobileMap.size === 0) {
    figma.notify('Không tìm thấy khung màn hình Nhựa Store trên Page hiện tại. Hãy kéo file Page-01/02/03 vào trước nhé!', { error: true, timeout: 6000 });
    figma.closePlugin();
    return;
  }

  // 2. Promote frames into 2 clean native Figma Sections (Bảng Desktop 1440px & Bảng Mobile 390px)
  //    so every screen is a valid top-level Prototype screen & flowStartingPoint!
  const oldRoots = page.children.filter((n) => n.type === 'FRAME' && !extractScreenKey(n.name));

  const promoteToSection = (sectionName, map, gap, startY) => {
    const orderedKeys = Object.keys(SCREEN_NAMES).filter((k) => map.has(k));
    if (!orderedKeys.length) return { section: null, firstFrame: null, bottomY: startY };

    let sec = page.children.find((n) => n.type === 'SECTION' && n.name === sectionName);
    if (!sec) {
      sec = figma.createSection();
      sec.name = sectionName;
      sec.fills = [{ type: 'SOLID', color: { r: 0.925, g: 0.937, b: 0.953 } }];
    }

    let curX = 64;
    let maxH = 0;
    const isDesk = sectionName.includes('Desktop');
    const suffix = isDesk ? ' — Desktop' : ' — Mobile';

    for (const k of orderedKeys) {
      const fr = map.get(k);
      fr.name = SCREEN_NAMES[k] + suffix;
      if (fr.parent !== sec) sec.appendChild(fr);
      fr.x = curX;
      fr.y = 64;
      curX += Math.round(fr.width) + gap;
      if (fr.height > maxH) maxH = Math.round(fr.height);
    }

    sec.x = 0;
    sec.y = startY;
    sec.resizeWithoutConstraints(curX - gap + 64, maxH + 128);
    return { section: sec, firstFrame: map.get(orderedKeys[0]), bottomY: startY + maxH + 240 };
  };

  const deskRes = promoteToSection('Bảng Desktop (1440px)', desktopMap, 80, 0);
  const mobRes = promoteToSection('Bảng Mobile (390px)', mobileMap, 60, deskRes.bottomY);

  // Clean up now-empty outer html.to.design wrapper frames (including old caption wrappers)
  for (const old of oldRoots) {
    try { old.remove(); } catch (_) {}
  }

  // 3. Wire Prototype Reactions (ON_CLICK -> NAVIGATE with DISSOLVE 200ms EASE_OUT)
  let linkedCount = 0;
  async function wireViewport(map) {
    for (const [srcKey, srcFrame] of map.entries()) {
      const textNodes = srcFrame.findAll((n) => n.type === 'TEXT');
      const wiredHosts = new Set();

      for (const tn of textNodes) {
        const txt = String(tn.characters || '').replace(/\s+/g, ' ').trim();
        if (!txt || txt.length > 60) continue;

        for (const rule of LINK_RULES) {
          if (!rule.match.test(txt)) continue;
          let targetKey = rule.target;
          if (targetKey === srcKey && rule.altWhenOnTarget) targetKey = rule.altWhenOnTarget;
          if (targetKey === srcKey) break;

          const destFrame = map.get(targetKey);
          if (!destFrame) break;

          const host = findClickableHost(tn, srcFrame);
          if (wiredHosts.has(host.id)) break;
          wiredHosts.add(host.id);

          try {
            await host.setReactionsAsync([
              {
                trigger: { type: 'ON_CLICK' },
                actions: [
                  {
                    type: 'NODE',
                    destinationId: destFrame.id,
                    navigation: 'NAVIGATE',
                    transition: {
                      type: 'DISSOLVE',
                      easing: { type: 'EASE_OUT' },
                      duration: 0.2
                    },
                    resetScrollPosition: true
                  }
                ]
              }
            ]);
            linkedCount++;
          } catch (_) {}
          break;
        }
      }
    }
  }

  await wireViewport(desktopMap);
  await wireViewport(mobileMap);

  // 4. Register 2 Prototype Flow Starting Points (Desktop + Mobile)
  const roleLabel = desktopMap.has('01-Trang-Chu-Cua-Hang') || mobileMap.has('01-Trang-Chu-Cua-Hang')
    ? 'Khách hàng'
    : desktopMap.has('01-Nhan-Vien-Xu-Ly-Don-Hang') || mobileMap.has('01-Nhan-Vien-Xu-Ly-Don-Hang')
      ? 'Nhân viên'
      : 'Quản trị viên';

  const flows = [];
  if (deskRes.firstFrame) flows.push({ nodeId: deskRes.firstFrame.id, name: `${roleLabel} — Desktop (1440px)` });
  if (mobRes.firstFrame) flows.push({ nodeId: mobRes.firstFrame.id, name: `${roleLabel} — Mobile (390px)` });
  if (flows.length) page.flowStartingPoints = flows;

  figma.viewport.scrollAndZoomIntoView([deskRes.section, mobRes.section].filter(Boolean));
  figma.notify(`✓ Hoàn tất ${roleLabel}: ${desktopMap.size} Desktop + ${mobileMap.size} Mobile, đã nối tự động ${linkedCount} liên kết Prototype!`, { timeout: 6000 });
  figma.closePlugin();
}

run();
