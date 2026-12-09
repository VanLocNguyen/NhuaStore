/**
 * @file main.jsx
 * @description Điểm khởi chạy (entry point) của ứng dụng React phía frontend Nhựa Store.
 * Gắn component gốc `App` vào phần tử DOM `#root` với chế độ kiểm tra nghiêm ngặt `React.StrictMode`.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Khởi tạo root React 18 và render toàn bộ cây ứng dụng vào thẻ #root trong index.html
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
