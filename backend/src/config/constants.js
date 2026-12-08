module.exports = {
  ROLES: {
    CUSTOMER: 'KHACH_HANG',
    STAFF: 'NHAN_VIEN',
    ADMIN: 'QUAN_TRI_VIEN',
  },

  ACCOUNT_STATUS: {
    UNVERIFIED: 'CHUA_XAC_THUC',
    ACTIVE: 'HOAT_DONG',
    LOCKED: 'TAM_KHOA',
  },

  MEMBERSHIP_TIERS: {
    NEWBIE: { code: 'NEWBIE', minSpend: 0 },
    ME_NHUA: { code: 'ME_NHUA', minSpend: 3000000 },
    NGHIEN_NHUA: { code: 'NGHIEN_NHUA', minSpend: 10000000 },
    TRUM_NHUA: { code: 'TRUM_NHUA', minSpend: 25000000 },
  },

  ORDER_TYPE: {
    IN_STOCK: 'IN_STOCK',
    PRE_ORDER: 'PRE_ORDER',
  },

  ORDER_STATUS: {
    PENDING_PAYMENT: 'CHO_THANH_TOAN',
    PENDING_CONFIRM: 'CHO_XAC_NHAN',
    CONFIRMED: 'DA_XAC_NHAN',
    DEPOSITED: 'DA_DAT_COC',
    WAITING_SETTLEMENT: 'CHO_TAT_TOAN',
    PACKING: 'DANG_DONG_GOI',
    SHIPPING: 'DANG_GIAO',
    COMPLETED: 'HOAN_THANH',
    CANCELLED: 'DA_HUY',
  },

  PAYMENT_STATUS: {
    UNPAID: 'CHUA_THANH_TOAN',
    DEPOSITED: 'DA_COC',
    PAID: 'DA_THANH_TOAN',
    REFUNDED: 'DA_HOAN_TIEN',
  },

  PREORDER_PROGRESS: {
    ORDERED_FACTORY: 'DAT_NSX',
    IN_TRANSIT: 'VAN_CHUYEN',
    ARRIVED_WAREHOUSE: 'HANG_VE_KHO',
  },

  PRODUCT_IMAGE_TYPES: {
    BOX: 'ANH_HOP',          // Ảnh hộp (Box Art)
    MODEL: 'ANH_MO_HINH',    // Ảnh mô hình (4-5 hình)
    RUNNER: 'ANH_RUNNER',    // Ảnh runner chi tiết (nếu có)
    ACCESSORY: 'ANH_PHU_KIEN', // Ảnh phụ kiện đi kèm
  },

  // Chỉ áp dụng cho sản phẩm Gundam thuộc thương hiệu Bandai Spirits
  GUNPLA_GRADES: [
    'SD',
    'EG',
    'HG',
    'HGUC',
    'RG',
    'MG',
    'MG Ver.Ka',
    'MGEX',
    'PG',
    'PG Unleashed',
    'FM',
    'RE/100',
  ],

  RULES: {
    OTP_LENGTH: 6,
    OTP_EXPIRE_MINUTES: 5,
    MAX_FAILED_ATTEMPTS: 5,
    LOCKOUT_MINUTES: 15,
    COD_OTP_THRESHOLD_VND: Number(process.env.COD_OTP_THRESHOLD_VND || 3000000),
    ONLINE_PAYMENT_EXPIRE_MINUTES: Number(process.env.ONLINE_PAYMENT_EXPIRE_MINUTES || 20),
    PREORDER_SETTLEMENT_DAYS: Number(process.env.PREORDER_SETTLEMENT_DAYS || 7),
    RETURN_MAX_DAYS: Number(process.env.RETURN_MAX_DAYS || 7),
    POINTS_VND_RATE: 10000, // 10.000đ = 1 điểm
    MAX_COMPARE_PRODUCTS: 3,
    LOW_STOCK_THRESHOLD: Number(process.env.LOW_STOCK_THRESHOLD || 5),
  },
};
