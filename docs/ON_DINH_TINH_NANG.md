# Ổn định tính năng — kết quả rà soát (nhánh `agent/on-dinh-camera`)

Ngày rà: 2026-12-16 → 2026-12-17. Mọi kiểm tra chạy trên máy local (Worker + D1 trong bộ nhớ, hoặc
`wrangler dev --local` có seed dữ liệu); **không** ghi gì lên pickleup.vn.

Cách chạy lại toàn bộ: `node scripts/verify-local.mjs` (xem README). Mỗi lỗi đã sửa có test **trượt trên code cũ
và đạt trên code mới** (đã kiểm bằng cách tạm bỏ phần sửa rồi chạy lại test).

## Cách đã kiểm (chung cho mọi khu vực)

1. **Bộ test có sẵn của CI** (worker `cloudflare/tests/*.test.mjs`, `scripts/*.test.mjs`, test trình duyệt,
   smoke tích hợp `registry-*-api.mjs`, `smoke.mjs`, `permissions-v2.mjs`) — chạy hết bằng `verify-local.mjs`.
2. **Dò lỗi 500 trên toàn bộ API**: một script tạm gửi thân yêu cầu rỗng / sai kiểu / giá trị rác tới cả 111 đường
   dẫn API × GET/POST/PATCH/PUT/DELETE bằng tài khoản super admin. Kết quả: chỉ 2 đường upload trả 500 (đã sửa, xem bảng).
3. **Dò lỗ hổng quyền**: gửi yêu cầu ghi tới mọi đường dẫn API bằng (a) khách không đăng nhập, (b) trọng tài.
   Kết quả: không đường nào nhận ghi, ngoài `POST /api/auth/logout`.
4. **Quét giao diện** `scripts/registry-page-sweep.mjs`: 19 trang công khai + 11 mục quản trị/trọng tài ×
   375/390/1440 × sáng/tối, dữ liệu seed 6 sân, 2 bảng, bracket, trận live (không lỗi JS, không request hỏng,
   không tràn ngang, nút ≥ 44px trên điện thoại).
5. Đọc code từng khu vực để tìm lỗi logic, viết test cho từng lỗi tìm được.

## Bảng kết quả

| Khu vực | Đã kiểm thế nào | Kết quả | Lỗi đã sửa (test chứng minh) | Việc còn lại |
|---|---|---|---|---|
| Đăng nhập, phân quyền (super admin, BTC, trọng tài, quản lý CLB, thu ngân), tài khoản con, khoá tài khoản | `auth`, `accounts`, `account-self-protection`, `qa-200-scenarios` (146–155), `permissions-v2.mjs`, `registry-accounts-api.mjs`; dò quyền toàn API; đọc `auth.js` | Đạt. Khoá tài khoản (active=0) hay đổi mật khẩu (`auth_version`) làm phiên cũ hết hiệu lực ngay | — | — |
| Giải đấu, nội dung, luật thi đấu (chạy điểm, điểm cuối cầm giao, hạng ba, khoá luật khi đã đá) | `match-format-rules`, `stage-scoring`, `tournament-core`, `tournament-day-scenarios`, `qa-100/200` | Đạt. Không đổi luật tính điểm | — | — |
| Giải bị treo (bước 5) | `stale-tournament` (7 test), `registry-stale-tournament-ui.mjs` | Đạt | Tính năng mới: Kết thúc giải, Trận treo, "Đã diễn ra" | Chủ app dọn dữ liệu thật theo `docs/DON_DU_LIEU_GIAI_THANG_10.md` |
| VĐV, đội, nhập CSV/JSON, ảnh đại diện | `registry-api`, `team-player-selection`, `legacy-import`, `qa-100` (27, 30, 38), `registry-player-avatar-ui.mjs`, `registry-ui.mjs`, `registry-legacy-ui.mjs` | Đạt | Upload ảnh/biên lai gửi thân không phải multipart trả 500 → nay 400 `FILE_REQUIRED`; đường `/api/media/` với mã hoá URL hỏng trả 500 → nay 404 (`feature-stability.test.mjs` › "uploads with a non-multipart body and malformed media keys are client errors, not 500") | — |
| Đăng ký, check-in QR, thanh toán | `checkin-lifecycle`, `qa-200` (116–141), `registry-checkin-ui.test.mjs`, `public-operations` | Đạt sau sửa | Lệ phí đăng ký nhận số âm / chữ (`-1`, `"abc"`) → nay 400 `INVALID_AMOUNT`, vẫn cho 0 (miễn phí) và xoá (`null`) (`feature-stability.test.mjs` › "money and time fields are validated…") | — |
| Bốc thăm chia bảng, lịch, xếp sân 6 sân, kéo thả sân, thời gian nghỉ | `draw-input`, `draw-resilience`, `draw-reset`, `skill-team-draw`, `relay-draw`, `manual-six-court`, `court-scheduling-safety`, `match-assignment`, `registry-court-scheduling-ui.mjs`, `court-timeline-ui.test.mjs` | Đạt sau sửa | (1) Giờ nhập ở ô datetime-local lưu không múi giờ → Worker và trình duyệt hiểu lệch 7 tiếng (`match-assignment.test.mjs` › "zone-less datetime-local schedule…"). (2) **Xoá sân đang có trận đang đá / đã gọi** (vd. giảm "số sân" 6→4 trong admin) làm trận mất sân âm thầm → nay 409 `COURT_IN_USE`, admin báo tiếng Việt (`feature-stability.test.mjs` › "a court with a live or called match cannot be deleted…") | — |
| Chấm điểm: trọng tài, Undo, timeout, hai người chấm cùng lúc, mất mạng rồi đồng bộ | `scoring` ("every scoring route observes supplied stale versions", "undo after reset…"), `timeout-clock`, `live-court-guard`, `referee-court-queue`, `warmup-roster-guard`, `registry-network-ui.test.mjs`, `registry-scoring-ui.mjs`, `registry-timeout-clock-ui.mjs`, `registry-referee-arena-ui.mjs` | Đạt. Hai người chấm cùng lúc: bản cũ bị từ chối theo `version`, không ghi đè | — | — |
| BXH vòng bảng, phá thế hoà, loại trực tiếp, tranh hạng ba, vô địch | `standings`, `standings-state-safety`, `bracket-safety`, `series-b-bracket`, `knockout-reset`, `tournament-day-scenarios`, `registry-bracket-api.mjs` | Đạt | — | — |
| Bảng gọi sân (TV), trang trận công khai, realtime khi mất kết nối | `registry-realtime.test.mjs`, `realtime-close`, `registry-network-ui.test.mjs`, page sweep | Đạt sau sửa | Thêm camera làm danh sách cache ngoại tuyến (`service-worker.js`) lệch phiên bản file → đã cập nhật (`registry-realtime.test.mjs` › "PWA updates wait for user acceptance…") | — |
| Camera sân trực tiếp (bước 6) | `scripts/stream-url.test.mjs`, `cloudflare/tests/court-stream.test.mjs`, `scripts/registry-camera-ui.mjs` (HLS do ffmpeg tạo phát thật + tỉ số cập nhật) | Đạt sau sửa | Tính năng mới. Lỗi tìm được khi chạy `wrangler dev --local`: file vào của Worker xuất một hằng chuỗi (`CAMERA_PAGE_CSP`) → workerd từ chối khởi động (sẽ hỏng deploy). Đã chuyển sang `cloudflare/src/camera-csp.js` (`feature-stability.test.mjs` › "the Worker entry module exports only handlers…") | Xem `docs/CAMERA_LIVE.md` |
| Trang công khai, BXH cộng đồng, hồ sơ VĐV, tin tức, nhà tài trợ | `public-operations`, `registry-public-api.mjs`, `registry-site-design-ui.mjs` (+ biến thể), `registry-design-ui.mjs`, page sweep | Đạt | — | — |
| Open play | `open-play.test.mjs` (worker), `scripts/open-play*.test.mjs`, `registry-open-play-ui.mjs` | Đạt | — | — |
| Booking sân | đọc `operations.js`, test mới | Đạt sau sửa | Giờ không đọc được (`"garbage"`) lọt qua kiểm tra "kết thúc sau bắt đầu" (so sánh NaN) và được lưu; sân không tồn tại → nay 400/404 (`feature-stability.test.mjs` › "money and time fields are validated…") | Giờ booking lưu dạng admin gửi (datetime-local không múi giờ). Kiểm tra trùng giờ so sánh chuỗi nên đúng khi mọi booking cùng dạng; **không** đổi sang UTC để tránh trộn dạng với dữ liệu thật đã có. Nếu sau này có nguồn tạo booking khác, cần migration chuẩn hoá |
| CLB, sự kiện CLB, thu chi | `qa-200` (104–105, 147–149), `registry-operations-api.mjs`, test mới | Đạt sau sửa | Sự kiện CLB nhận loại/trạng thái sai (gây lỗi CHECK của D1 → 500), phí âm, ngày rác, số người âm → nay 400 (`feature-stability.test.mjs` › "money and time fields are validated…") | — |

## Lỗi chập chờn đã sửa nguyên nhân (bước 2)

- `scripts/court-timeline-ui.test.mjs`: chặn đường dẫn dùng `root+"/"` → 403 trên Windows; đổi sang `path.sep`.
- `scripts/registry-legacy-ui.mjs`: bỏ `waitForTimeout(50)`, chờ lần đọc cũ thật sự xong.
- `scripts/registry-motion-ui.test.mjs` › "fallback route exit navigates … within 220ms": test đo cả thời gian
  Playwright bấm/chờ (đạt khi máy rảnh, trượt 2,3s khi `verify-local` chạy song song 3 luồng). Nay đo **trong trình duyệt**
  từ lúc sự kiện click tới lúc trang đích chạy script; giữ nguyên mốc 220ms.
- `service-worker.js`: chuỗi `pickleup-v86-source` là mốc cố định để bước build thay bằng hash
  (`registry-motion-runtime.test.mjs` khoá), không được tăng tay.
