# Người chơi tự đăng ký giải

Chỉ chạy trên Cloudflare Worker + D1 (máy chủ Node cũ trả danh sách rỗng nên trang giải tự ẩn). Không thu tiền online, không tài khoản người chơi, không OTP/CAPTCHA.

## Luồng
1. BTC vào **Thanh toán → Mở đăng ký**: chọn giải, bật "Mở đăng ký" cho từng nội dung (mặc định tắt), đặt hạn (giờ Việt Nam) và số đội tối đa nếu cần, viết "Ghi chú đăng ký" (cách nộp lệ phí), bấm **Sao chép link đăng ký** gửi vào nhóm Zalo. Giải phải đang hiển thị công khai.
2. Người chơi mở trang giải → **Đăng ký tham gia** → `register.html` → gửi.
3. Người chơi nhận link riêng `registration.html#<mã>` để xem trạng thái, huỷ khi còn chờ. Trình duyệt cũng nhớ đơn (localStorage) và hiện "Đơn của bạn" trên trang giải.
4. BTC xem **Đơn từ người chơi** (lọc, tìm theo tên/số điện thoại, bấm số để gọi), **Duyệt** (ghép hồ sơ VĐV có sẵn hoặc tạo mới), **Từ chối** kèm lý do, chuyển chờ chỗ ↔ chờ duyệt, đánh dấu đã nộp phí.

Đơn chưa duyệt **không** tạo VĐV, đội hay đăng ký. Khi duyệt, mọi thứ được ghi trong một batch D1; lỗi giữa chừng thì không ghi gì, hai người duyệt cùng lúc chỉ một lần thành công. Nội dung đã chia bảng vẫn duyệt được nhưng có cảnh báo; lịch đấu không bị đụng tới.

## API
| API | Ai gọi | Việc |
|---|---|---|
| `GET /api/public/tournaments/:id/registration` | công khai | nội dung mở/đóng và lý do, hạn, chỗ còn lại, lệ phí, ghi chú |
| `POST /api/public/divisions/:id/register` | công khai | tạo đơn, trả `statusToken` |
| `POST /api/public/registrations/status` | người có mã | trạng thái (mã nằm trong body) |
| `POST /api/public/registrations/cancel` | người có mã | huỷ khi `pending`/`waitlist` |
| `GET`, `PATCH /api/tournaments/:id/registration-settings` | BTC | cài đặt, ghi chú đăng ký |
| `PATCH /api/divisions/:id/registration-settings` | BTC | `open`, `deadline`, `maxTeams` |
| `GET /api/registration-requests` | BTC | danh sách đơn và số đếm |
| `GET /api/registration-requests/:id/candidates` | BTC | gợi ý hồ sơ VĐV theo tên |
| `POST /api/registration-requests/:id/approve` | BTC | `members:[{playerId}\|{create:true}]`, `teamName`, `paymentStatus` |
| `POST /api/registration-requests/:id/reject` | BTC | `reason` |
| `PATCH /api/registration-requests/:id/status` | BTC | `pending`/`waitlist` |
| `DELETE /api/registration-requests/:id` | BTC | xoá đơn không gắn đăng ký còn hiệu lực |

"BTC" = `super_admin` (mọi giải) hoặc `organizer` (chỉ giải của mình). Vai trò khác nhận 403.

## Luật
- **Thành viên**: đơn 1; đôi 2; đôi nam nữ đúng 1 nam + 1 nữ; đồng đội đúng `relay_team_size`, không đặt thì 1–4.
- **Trường**: họ tên 2–80 ký tự (NFC, không ký tự điều khiển); trình độ tự khai 1.0–8.0 (tuỳ chọn, mặc định 3.0 khi tạo hồ sơ, hạng B); số điện thoại Việt Nam chuẩn hoá về `0…`; CLB ≤ 80; ghi chú ≤ 500; body ≤ 16 KB.
- **Trùng**: cùng số điện thoại + cùng nội dung + cùng các thành viên (không kể thứ tự, hoa thường, dấu) + đơn đang `pending`/`approved`/`waitlist` → 409 (khoá bằng unique index). Một đầu mối CLB dùng một số điện thoại đăng ký nhiều đội khác nhau thì được. Gửi lại đúng đơn đó từ cùng form (cùng `submissionKey`) nhận lại mã cũ. BTC huỷ đăng ký rồi thì đội đó đăng ký lại được.
- **Đủ chỗ**: số đăng ký `approved` đạt số đội tối đa → đơn mới vào `waitlist`. BTC vẫn duyệt vượt được (có cảnh báo).
- **Tần suất**: ≤ 20 đơn / 10 phút / người gửi (IP băm HMAC), ≤ 200 đơn đang chờ / nội dung → 429 kèm `Retry-After`. Ô bẫy `website` có giá trị → trả thành công giả, không ghi.
- **Đóng đăng ký**: chưa bật, đã tới hạn, giải `completed`/`cancelled`, nội dung ngừng hoạt động hoặc giải ẩn.

## Dữ liệu cá nhân
| Dữ liệu | Nơi lưu | Ai xem |
|---|---|---|
| Số điện thoại, tên liên hệ, ghi chú | `registration_requests` | BTC của giải, `super_admin` |
| Họ tên, giới tính, trình độ, năm sinh | đơn; sau duyệt vào `players` | BTC; sau duyệt tên/đội công khai như mọi VĐV |
| CLB tự khai | đơn; sau duyệt thành CLB nếu chưa có | công khai sau duyệt |
| IP | chỉ bản băm có khoá | không hiển thị |
| Mã trạng thái | chỉ bản băm SHA-256 | người giữ link (thấy tên thành viên, số đã che `09xx xxx 123`) |

Số liên hệ không được chép vào hồ sơ VĐV, không vào log, audit, API công khai, thẻ xem trước hay sitemap. `register.html`, `registration.html` có `noindex` và bị chặn trong `robots.txt`.

**Xoá/huỷ**: đơn chưa duyệt, bị từ chối hoặc đã huỷ → nút **Xoá đơn** (mất luôn số điện thoại). Đơn đã duyệt → huỷ đăng ký ở **Đăng ký & Check-in** trước (đội vẫn còn, muốn bỏ thì rút/xoá đội), sau đó mới Xoá đơn. Xoá nội dung hoặc giải thì đơn bị xoá theo.

## Giới hạn đã biết
- Câu trả lời 409 cho biết đúng số điện thoại đó đã gửi đơn cho đúng các thành viên đó; người dò phải biết trước cả số lẫn tên. Việc dò bằng 409 chưa bị giới hạn tần suất.
- Nhiều người chung một IP (mạng di động, wifi sân) dùng chung hạn mức 20 đơn / 10 phút.
- Cùng một người gõ tên khác hẳn (ví dụ thêm biệt danh) thì thành hai đơn; BTC thấy trùng số điện thoại khi duyệt.
- Số chỗ chỉ tính đăng ký đã duyệt; đội BTC tạo tay mà không tạo đăng ký thì không tính, đơn đang chờ cũng không giữ chỗ.
- Mất link và xoá dữ liệu trình duyệt thì không lấy lại được mã; người chơi liên hệ BTC.
- Không có thông báo tự động khi được duyệt.

## Triển khai
Cần migration `0028_public_registration.sql` (chỉ thêm) áp lên D1 **trước** khi deploy Worker: theo quy trình deploy có sao lưu của repo, do chủ app cho phép.

## Việc cần chủ app quyết định
1. Có bật Cloudflare Turnstile chống bot không (cần nới CSP, thêm SDK ngoài).
2. Giữ số điện thoại bao lâu sau giải; có tự xoá không.
3. Có gửi thông báo Zalo/SMS khi được duyệt không.
4. Trình độ tự khai 1.0–8.0 và mặc định 3.0 đã phù hợp chưa.
5. Hạn mức 20 đơn / 10 phút mỗi địa chỉ mạng đã phù hợp chưa (thấp hơn thì chặn rác tốt hơn nhưng dễ chặn nhầm cả CLB dùng chung wifi).
