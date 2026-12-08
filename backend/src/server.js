require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { initChatSocket } = require('./services/chat.service');
const { startCronJobs } = require('./jobs/cron.jobs');

const PORT = Number(process.env.PORT || 5000);
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
  },
});

initChatSocket(io);
startCronJobs();

server.listen(PORT, () => {
  console.log(`[Nhựa Store Backend] Đang chạy tại http://localhost:${PORT}`);
});
