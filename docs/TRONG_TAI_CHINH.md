# Trọng tài chính

Tài khoản con do quản trị (hoặc ban tổ chức của giải) cấp cho người chuẩn bị giải tại sân.
Mỗi tài khoản gắn với **một giải**.

## Cấp tài khoản

Trang quản trị → **Trọng tài** → **Tạo trọng tài** → chọn giải → tick **Trọng tài chính của giải này**.
Muốn thu quyền: **Sửa / Reset** → bỏ tick. Quyền mất ngay ở lần gọi kế tiếp, không cần đăng xuất.

## Đăng nhập

Cùng một trang đăng nhập (`/login`):

| Tài khoản | Sau khi đăng nhập |
|---|---|
| Ban tổ chức, quản trị | Trang quản trị đầy đủ |
| Trọng tài chính | Trang quản trị rút gọn, mở ngay màn hình ba việc |
| Trọng tài | Màn hình chấm điểm |

## Trọng tài chính làm được gì

Chỉ trong giải được giao:

1. **Nhập danh sách VĐV** – tạo hồ sơ, nhập file CSV, thêm/sửa/rút cặp-đội.
2. **Chia cặp** – bốc thăm ghép đội cân trình.
3. **Quay chia bảng** – thiết lập, quay, đặt lại vòng bảng.

Ngoài ra vẫn nhập điểm các trận được phân công như mọi trọng tài.

## Không làm được

- Sửa giải, nội dung thi đấu, sân, luật, lịch tự xếp sân, sơ đồ loại trực tiếp.
- Tạo/sửa tài khoản, xem hồ sơ đăng ký và thanh toán.
- Sửa rating, khoá hoặc xoá hồ sơ VĐV.
- Xoá đội đã có trận trong lịch (`TEAM_HAS_MATCHES`).
- Bất cứ thao tác nào ở giải khác (máy chủ trả 403).

## Dữ liệu cá nhân

Trọng tài chính thấy tên mọi VĐV để ghép đội, nhưng chỉ thấy số điện thoại của VĐV do mình nhập
hoặc đang thuộc giải được giao. Khi nhập file, hồ sơ VĐV đã có sẵn được giữ nguyên, không bị ghi đè.

## Kỹ thuật

- Migration `0029_chief_referee.sql`: thêm cột `app_users.chief_referee` (mặc định 0).
- Quyền kiểm ở máy chủ: `canSetupTournament` trong `cloudflare/src/auth.js`.
- Bài kiểm: `cloudflare/tests/chief-referee.test.mjs`.
