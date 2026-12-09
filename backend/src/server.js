require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { initChatSocket } = require('./services/chat.service');
const { startCronJobs } = require('./jobs/cron.jobs');
const { ensureDatabaseReady } = require('./scripts/initDb');

const PORT = Number(process.env.PORT || 5000);
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || process.env.RENDER_EXTERNAL_URL || true,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

initChatSocket(io);

async function bootstrapDatabaseWithRetry(retries = 5) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const stats = await ensureDatabaseReady();
      console.log('[Nhựa Store DB] Khởi tạo/kiểm tra CSDL thành công:', stats);
      return;
    } catch (err) {
      console.error(`[Nhựa Store DB] Lần thử ${attempt}/${retries} thất bại:`, err.message);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
}

server.listen(PORT, () => {
  console.log(`[Nhựa Store Backend] Đang chạy tại http://localhost:${PORT}`);
  if (process.env.AUTO_INIT_DB === 'true') {
    bootstrapDatabaseWithRetry().then(() => startCronJobs());
  } else {
    startCronJobs();
  }
});
