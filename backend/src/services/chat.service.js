const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { ROLES, ACCOUNT_STATUS } = require('../config/constants');

const FAQ_ITEMS = [
  {
    keywords: ['pre-order', 'đặt cọc', 'cọc', 'preorder'],
    answer:
      'Sản phẩm Pre-order tại Nhựa Store đặt cọc online qua MoMo để giữ slot. Khi hàng về kho, hệ thống gửi email nhắc bạn tất toán phần còn lại trong vòng 7 ngày.',
  },
  {
    keywords: ['đổi trả', 'gãy', 'runner', 'unboxing', 'hoàn tiền'],
    answer:
      'Nhựa Store hỗ trợ đổi trả/hoàn tiền trong vòng 7 ngày kể từ khi đơn Hoàn thành. Bạn vui lòng quay video unboxing liền mạch từ lúc nguyên seal và giữ nguyên runner chưa bóc/dán keo.',
  },
  {
    keywords: ['cod', 'otp', '3 triệu', '3.000.000'],
    answer:
      'Đơn hàng thanh toán COD có tổng giá trị trên 3.000.000 VNĐ cần xác thực mã OTP 6 số gửi qua Email trước khi tạo đơn để đảm bảo an toàn.',
  },
  {
    keywords: ['điểm', 'hạng', 'thành viên', 'tích điểm'],
    answer:
      'Mỗi 10.000 VNĐ chi tiêu hoàn tất được cộng 1 điểm thưởng. Các hạng thành viên gồm: NEWBIE, ME_NHUA, NGHIEN_NHUA và TRUM_NHUA kèm mã Coupon độc quyền.',
  },
];

function matchFaq(message = '') {
  const normalized = String(message || '').toLowerCase();
  const found = FAQ_ITEMS.find((item) => item.keywords.some((kw) => normalized.includes(kw)));
  return found ? found.answer : null;
}

const STAFF_ROOM = 'staff_cskh';
const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 giờ

/**
 * Khởi tạo Socket.IO cho Chatbot FAQ 24/7 & Hàng đợi CSKH trực tiếp với Staff.
 */
function initChatSocket(io) {
  const waitingQueue = new Map(); // roomId -> { roomId, customerName, messages, assignedStaff, needsStaff, updatedAt }

  function pruneOldSessions() {
    const now = Date.now();
    for (const [key, session] of waitingQueue.entries()) {
      if (now - (session.updatedAt || 0) > ROOM_TTL_MS) {
        waitingQueue.delete(key);
      }
    }
  }

  function getStaffQueuePayload() {
    pruneOldSessions();
    return Array.from(waitingQueue.values())
      .filter((s) => s.needsStaff)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function emitQueueToStaff() {
    io.to(STAFF_ROOM).emit('cskh:queue_updated', getStaffQueuePayload());
  }

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake?.auth?.token;
      if (!token) {
        socket.data.isStaff = false;
        socket.data.user = null;
        return next();
      }
      const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      const { rows } = await db.query(
        `SELECT ma_nguoi_dung, ho_ten, vai_tro, trang_thai_tai_khoan FROM nguoi_dung WHERE ma_nguoi_dung = $1`,
        [decoded.sub]
      );
      if (rows.length > 0 && rows[0].trang_thai_tai_khoan === ACCOUNT_STATUS.ACTIVE) {
        socket.data.user = rows[0];
        socket.data.isStaff =
          rows[0].vai_tro === ROLES.STAFF || rows[0].vai_tro === ROLES.ADMIN;
      } else {
        socket.data.isStaff = false;
        socket.data.user = null;
      }
    } catch {
      socket.data.isStaff = false;
      socket.data.user = null;
    }
    return next();
  });

  io.on('connection', (socket) => {
    if (socket.data.isStaff) {
      socket.join(STAFF_ROOM);
      socket.emit('cskh:queue_updated', getStaffQueuePayload());
    }

    socket.on('cskh:join_queue', () => {
      if (!socket.data.isStaff) return;
      socket.join(STAFF_ROOM);
      socket.emit('cskh:queue_updated', getStaffQueuePayload());
    });

    socket.on('chat:join', (payload = {}) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId || roomId.length > 100) return;
      const customerName = String(payload?.customerName || socket.data.user?.ho_ten || 'Khách hàng').slice(0, 80);

      socket.join(roomId);
      const existed = waitingQueue.has(roomId);
      if (!existed) {
        waitingQueue.set(roomId, {
          roomId,
          customerName,
          assignedStaff: null,
          needsStaff: false,
          messages: [],
          updatedAt: Date.now(),
        });
      } else {
        const s = waitingQueue.get(roomId);
        s.updatedAt = Date.now();
        if (customerName && customerName !== 'Khách hàng') s.customerName = customerName;
      }

      if (!existed) {
        socket.emit('chat:system', {
          message:
            'Chào mừng đến với Nhựa Store! Bạn có thể hỏi Chatbot FAQ 24/7 hoặc bấm "Gặp nhân viên tư vấn".',
        });
      }
    });

    socket.on('chat:message', (payload = {}) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
      if (!roomId || !text || text.length > 2000) return;

      const requestedSender = payload?.sender === 'STAFF' ? 'STAFF' : 'CUSTOMER';
      if (requestedSender === 'STAFF' && !socket.data.isStaff) {
        return;
      }
      const sender = requestedSender;
      const senderName =
        sender === 'STAFF'
          ? socket.data.user?.ho_ten || 'Nhân viên CSKH'
          : socket.data.user?.ho_ten || undefined;

      let session = waitingQueue.get(roomId);
      if (!session) {
        session = {
          roomId,
          customerName: senderName || 'Khách hàng',
          assignedStaff: null,
          needsStaff: false,
          messages: [],
          updatedAt: Date.now(),
        };
        waitingQueue.set(roomId, session);
      }

      const msg = { sender, senderName, text, timestamp: new Date().toISOString() };
      session.messages.push(msg);
      if (session.messages.length > 100) session.messages = session.messages.slice(-100);
      session.updatedAt = Date.now();

      io.to(roomId).emit('chat:message', msg);

      if (session.needsStaff) {
        emitQueueToStaff();
      }

      // Nếu chưa có nhân viên tiếp nhận, thử trả lời tự động qua Chatbot FAQ
      if (sender === 'CUSTOMER' && !session.assignedStaff) {
        const faqAnswer = matchFaq(text);
        if (faqAnswer) {
          const botMsg = { sender: 'BOT_FAQ', text: faqAnswer, timestamp: new Date().toISOString() };
          session.messages.push(botMsg);
          if (session.messages.length > 100) session.messages = session.messages.slice(-100);
          io.to(roomId).emit('chat:message', botMsg);
        }
      }
    });

    socket.on('chat:request_staff', (payload = {}) => {
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId || roomId.length > 100) return;
      const customerName = String(payload?.customerName || socket.data.user?.ho_ten || 'Khách hàng').slice(0, 80);

      let session = waitingQueue.get(roomId);
      if (!session) {
        session = {
          roomId,
          customerName,
          assignedStaff: null,
          needsStaff: true,
          messages: [],
          updatedAt: Date.now(),
        };
        waitingQueue.set(roomId, session);
      } else {
        session.needsStaff = true;
        session.customerName = customerName || session.customerName;
        session.updatedAt = Date.now();
      }

      socket.join(roomId);
      io.to(roomId).emit('chat:system', {
        message: 'Đã gửi yêu cầu kết nối nhân viên tư vấn Nhựa Store. Vui lòng đợi trong giây lát...',
      });
      emitQueueToStaff();
    });

    socket.on('cskh:accept', (payload = {}) => {
      if (!socket.data.isStaff) return;
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId) return;

      const session = waitingQueue.get(roomId);
      if (!session) return;

      const staffName = socket.data.user?.ho_ten || String(payload?.staffName || 'Nhân viên CSKH').slice(0, 80);
      session.assignedStaff = staffName;
      session.needsStaff = true;
      session.updatedAt = Date.now();
      socket.join(roomId);

      io.to(roomId).emit('chat:system', {
        message: `Nhân viên ${staffName} đã tham gia hỗ trợ bạn.`,
      });
      emitQueueToStaff();
    });

    socket.on('cskh:close', (payload = {}) => {
      if (!socket.data.isStaff) return;
      const roomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      if (!roomId) return;

      const session = waitingQueue.get(roomId);
      if (session) {
        session.needsStaff = false;
        session.assignedStaff = null;
        io.to(roomId).emit('chat:system', {
          message: 'Phiên hỗ trợ trực tiếp đã kết thúc. Bạn vẫn có thể hỏi Chatbot FAQ 24/7 bất cứ lúc nào.',
        });
        emitQueueToStaff();
      }
    });
  });
}

module.exports = {
  initChatSocket,
  matchFaq,
};
