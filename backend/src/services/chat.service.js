const FAQ_ITEMS = [
  {
    keywords: ['pre-order', 'đặt cọc', 'cọc', 'preorder'],
    answer:
      'Sản phẩm Pre-order tại Nhựa Store đặt cọc online qua MoMo để giữ slot. Khi hàng về kho, hệ thống gửi email nhắc bạn tất toán phần còn lại trong vòng 7 ngày.',
  },
  {
    keywords: ['đổi trả', 'gãy', 'runner', 'unboxing', 'hoàn tiền'],
    answer:
      'Nhựa Store hỗ trợ đổi trả/hoàn tiền trong 3–7 ngày từ khi đơn Hoàn thành. Bạn vui lòng quay video unboxing liền mạch từ lúc nguyên seal và giữ nguyên runner chưa bóc/dán keo.',
  },
  {
    keywords: ['cod', 'otp', '3 triệu', '3.000.000'],
    answer:
      'Đơn hàng thanh toán COD có tổng giá trị trên 3.000.000 VNĐ cần xác thực mã OTP 6 số gửi qua SĐT/Email trước khi tạo đơn để đảm bảo an toàn.',
  },
  {
    keywords: ['điểm', 'hạng', 'thành viên', 'tích điểm'],
    answer:
      'Mỗi 10.000 VNĐ chi tiêu hoàn tất được cộng 1 điểm thưởng. Các hạng thành viên gồm: NEWBIE, ME_NHUA, NGHIEN_NHUA và TRUM_NHUA kèm mã Coupon độc quyền.',
  },
];

function matchFaq(message = '') {
  const normalized = message.toLowerCase();
  const found = FAQ_ITEMS.find((item) => item.keywords.some((kw) => normalized.includes(kw)));
  return found ? found.answer : null;
}

/**
 * Khởi tạo Socket.IO cho Chatbot FAQ 24/7 & Hàng đợi CSKH trực tiếp với Staff.
 */
function initChatSocket(io) {
  const waitingQueue = new Map(); // roomId -> { roomId, customerName, messages, assignedStaff }

  io.on('connection', (socket) => {
    socket.on('chat:join', ({ roomId, customerName = 'Khách hàng' }) => {
      socket.join(roomId);
      if (!waitingQueue.has(roomId)) {
        waitingQueue.set(roomId, { roomId, customerName, assignedStaff: null, messages: [] });
      }
      socket.emit('chat:system', {
        message: 'Chào mừng đến với Nhựa Store! Bạn có thể hỏi Chatbot FAQ 24/7 hoặc bấm "Gặp nhân viên tư vấn".',
      });
    });

    socket.on('chat:message', ({ roomId, sender = 'CUSTOMER', text }) => {
      const session = waitingQueue.get(roomId);
      const msg = { sender, text, timestamp: new Date().toISOString() };
      if (session) session.messages.push(msg);

      io.to(roomId).emit('chat:message', msg);

      // Nếu chưa có nhân viên tiếp nhận, thử trả lời tự động qua Chatbot FAQ
      if (sender === 'CUSTOMER' && (!session || !session.assignedStaff)) {
        const faqAnswer = matchFaq(text);
        if (faqAnswer) {
          const botMsg = { sender: 'BOT_FAQ', text: faqAnswer, timestamp: new Date().toISOString() };
          if (session) session.messages.push(botMsg);
          io.to(roomId).emit('chat:message', botMsg);
        }
      }
    });

    socket.on('chat:request_staff', ({ roomId, customerName }) => {
      const session = waitingQueue.get(roomId) || { roomId, customerName, assignedStaff: null, messages: [] };
      waitingQueue.set(roomId, session);
      io.emit('cskh:queue_updated', Array.from(waitingQueue.values()));
    });

    socket.on('cskh:accept', ({ roomId, staffName }) => {
      const session = waitingQueue.get(roomId);
      if (session) {
        session.assignedStaff = staffName;
        socket.join(roomId);
        io.to(roomId).emit('chat:system', {
          message: `Nhân viên ${staffName} đã tham gia hỗ trợ bạn.`,
        });
        io.emit('cskh:queue_updated', Array.from(waitingQueue.values()));
      }
    });
  });
}

module.exports = {
  initChatSocket,
  matchFaq,
};
