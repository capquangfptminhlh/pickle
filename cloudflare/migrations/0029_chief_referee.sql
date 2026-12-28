-- Trọng tài chính: tài khoản trọng tài gắn với một giải, được nhập danh sách VĐV, chia cặp và quay chia bảng.
-- Cột mới mặc định 0 nên mọi tài khoản hiện có giữ nguyên quyền.
ALTER TABLE app_users ADD COLUMN chief_referee INTEGER NOT NULL DEFAULT 0;
