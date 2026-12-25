# Giao diện mới (Pickleup.vn)

Trạng thái: **đang làm** (xem `.agent/PROGRESS.md`). Hướng chuẩn: `docs/design/huong-giao-dien.html`.

## Số đo ban đầu (main @ a7cc915)
- CSS trong `assets/`: **674.679 byte** (29 file; `public.css` 129.729, `site-sport.css` 66.664, `styles.css` 56.480…)
- `!important` trong CSS `assets/`: **5.694**
- Mục tiêu: CSS giảm ≥ 35% (≤ 438.541 byte), `!important` giảm ≥ 60% (≤ 2.277).

## 1. Khảo sát: trang → CSS → JS dựng HTML
Mọi trang gốc đã nạp thêm `design-system.css` (lớp `ds-*`, không xung đột lớp cũ). Cột CSS dưới đây là các lớp CŨ còn nạp.

| Trang | CSS cũ nạp | JS dựng HTML (ngoài api/motion/pwa) |
|---|---|---|
| about.html | styles.css, public.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, typography.css, motion-system.css, arena-suite-2026.css |  |
| admin.html | styles.css, tournament-gallery.css, pickleup-ui.css, site-sport.css, admin-sport.css, site-light.css, admin-light.css, theme.css, typography.css, competition-studio.css, timeout-clock.css, team-lineup.css, motion-system.css, arena-suite-2026.css, court-camera.css | tournament-gallery.js, csv-import.js, admin-modules.js, bracket-ui.js, match-format.js, team-lineup.js, timeout-clock.js, admin-crud.js, player-picker.js, player-avatar-input.js, admin-app.js, court-camera.js, operator-launcher.js, draw-reveal.js, draw-flex.js |
| checkin.html | styles.css, public.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, typography.css, motion-system.css, arena-suite-2026.css | checkin.js |
| court-board.html | court-board.css, court-camera.css, site-sport.css, site-light.css, theme.css, typography.css, motion-system.css, arena-suite-2026.css | match-format.js, team-lineup.js, court-board.js, court-camera.js |
| court-timeline.html | court-timeline.css, typography.css, arena-suite-2026.css | court-timeline.js |
| index.html | styles.css, public.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, typography.css, competition-studio.css, motion-system.css, arena-home-2026.css, arena-suite-2026.css | bracket-ui.js, draw-reveal.js, public.js, tournament-discovery.js |
| legacy-migrate.html | site-sport.css, site-light.css, theme.css, typography.css, motion-system.css | legacy-migrate.js |
| login.html | styles.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, typography.css, motion-system.css, arena-suite-2026.css | login.js |
| match.html | match-live.css, court-camera.css, site-sport.css, site-light.css, theme.css, typography.css, motion-system.css, arena-suite-2026.css | match-format.js, team-lineup.js, match-live.js, court-camera.js |
| offline.html | site-sport.css, site-light.css, theme.css, typography.css, motion-system.css |  |
| open-play-admin.html | open-play-ui.css, typography.css, arena-suite-2026.css | open-play-admin.js |
| open-play-discover.html | open-play-ui.css, typography.css, arena-suite-2026.css | open-play-discover.js |
| open-play-referee.html | open-play-ui.css, typography.css, arena-suite-2026.css | open-play-referee.js |
| open-play.html | typography.css, arena-suite-2026.css | open-play-page.js |
| player.html | styles.css, public.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, typography.css, motion-system.css, arena-suite-2026.css | player.js |
| ranking.html | styles.css, public.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, typography.css, motion-system.css, arena-suite-2026.css | ranking.js |
| referee.html | courtside.css, site-sport.css, site-light.css, theme.css, typography.css, referee-arena.css, timeout-clock.css, team-lineup.css, motion-system.css, arena-suite-2026.css | match-format.js, team-lineup.js, timeout-clock.js, referee-courtside.js |
| submit-tournament.html | styles.css, public.css, submit-mobile.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, typography.css, motion-system.css, arena-suite-2026.css | submit-tournament.js |
| tournament.html | styles.css, public.css, pickleup-ui.css, site-sport.css, site-light.css, theme.css, public-refresh.css, tournament-detail.css, tournament-gallery.css, rule-sheet.css, court-camera.css, typography.css, motion-system.css, arena-suite-2026.css | match-format.js, bracket-ui.js, team-lineup.js, tournament-gallery.js, draw-reveal.js, tournament.js, court-camera.js |

`preview/*.html` (bản xem trước tĩnh) dùng chung `assets/*.css`, `preview/preview-public.js`.

## Test ghim cấu trúc/kiểu (cần rà khi đổi từng trang)
`registry-site-design-ui.mjs`, `registry-design-ui.mjs`, `registry-page-sweep.mjs`, `arena-home-2026.test.mjs`, `arena-360.test.mjs`, `registry-theme.test.mjs`, `registry-referee-arena-ui.mjs`, `registry-motion-*.test.mjs`, `registry-global-motion.test.mjs`, `pwa-*.test.mjs`, `registry-camera-ui.mjs`, `open-play-font.test.mjs`.

## Ảnh trước/sau
- Trước: `ui-artifacts/redesign/before/<trang>-<390|1440>-light.png` (chụp bằng `SWEEP_SHOTS_DIR` của `registry-page-sweep.mjs`).
- Sau: `ui-artifacts/redesign/after/` (đã có: index, about, ranking, player, login, checkin, offline, legacy-migrate; 390 và 1440, sáng và tối). Thư mục `ui-artifacts/` nằm trong `.gitignore`.

## Test đã sửa vì ghim hình thức cũ
- `registry-network-ui.test.mjs`: selector số điểm bảng gọi sân `.tv-score b:first-child` → `.tv-score .tv-score-side:first-child .tv-pt` (mỗi bên nay có `<span class="tv-score-side"><b class="tv-pt">`, ghim cấu trúc cũ).
- `arena-360.test.mjs`, `pwa-ios-safe-area.test.mjs`, `registry-motion-runtime.test.mjs`: chỉ số phiên bản `?v=` (arena-suite 1→2, site-sport 10→11, admin-sport 7→8, bracket-motion 2→3).
- `registry-motion-runtime.test.mjs`: số phiên bản `ui-motion.js?v=` 36→37 (chỉ là số phiên bản, ghim cache SW; đổi vì `ui-motion.js` không còn tự dựng thanh dưới thứ hai).

- `arena-home-2026.test.mjs`: trang chủ không còn nạp `arena-home-2026.css`/`public-refresh.css`; khẳng định mới: nạp `design-system.css` rồi `site.css`, không nạp lớp cũ.
- `arena-360.test.mjs`: trang đã chuyển (`index.html`) kiểm `site.css` thay cho `arena-suite-2026.css` (ghim lớp giao diện cũ).
- `registry-site-design-ui.mjs` (chỉ trang đã chuyển): nút chính xanh sân thay vì lime cũ `rgb(217,255,99)`; viền thẻ mảnh `--line` như bản mẫu (tương phản thẻ/viền ≥ 1,25 thay cho 1,5).
- `arena-360.test.mjs`, `registry-site-design-ui.mjs`: thêm about, ranking, player, login, checkin, offline, legacy-migrate vào danh sách `migrated` (không còn nạp `arena-suite-2026.css`, viền `--line`).
- `registry-theme.test.mjs`: nền trang bản thật đổi sang `--bg` của hệ thiết kế (`#F3F5EF` / `#0A130E`); `preview/` (trừ `preview/admin.html`) dùng cùng màu sau khi chuyển.
- `player.js`: nhãn "THẮNG" đổi từ đỏ (`live`) sang nhãn nhấn xanh; đỏ chỉ dành cho LIVE, trận tạm dừng dùng màu hổ phách.

- `pwa-ios-safe-area.test.mjs` (run 16): vùng an toàn iPhone của trang công khai kiểm trên `site.css` thay cho `public-refresh.css` đã xoá (thanh dưới, thân trang, thanh trên).
- `registry-site-design-ui.mjs` (run 16): `preview/` (trừ admin) vào danh sách `migrated`; nút "Đăng ký tham gia" trên trang giải là nút nhấn xanh bóng.
- `registry-theme.test.mjs` (run 16): `preview/offline.html` dùng cùng màu nền với bản thật.

## Trang đã chuyển sang hệ thiết kế
| Trang | CSS đang nạp | Đã gỡ |
|---|---|---|
| index.html | typography, design-system, draw-reveal, site, motion-system | styles, public, pickleup-ui, site-sport, site-light, theme, public-refresh, competition-studio, arena-home-2026, arena-suite-2026 |

- `assets/site.css`: khung trang công khai (thanh trên, thanh dưới, nút, nhãn, thẻ giải, thẻ tỉ số, BXH) dùng chung cho các trang công khai sẽ chuyển tiếp.
- `assets/draw-reveal.css`: tách nguyên khối bốc thăm khỏi `pickleup-ui.css` để trang không cần nạp cả lớp cũ.
- Trang chủ: ba khối hero cũ (desktop, mobile, "Live Center") gộp thành một hero + ô "Nhịp sân".

## Test mới
- `bracket-ui.test.mjs`: sơ đồ nhánh 4/8/16 đội + bye: đường nối mỗi trận (trừ chung kết), cột theo vòng, đội thắng nền nhấn, trận live viền đỏ + nhãn LIVE, nhãn chờ không xanh dương, 390px cuộn ngang có scroll-snap và trang không tràn, tự cuộn tới vòng đang đá, reduced-motion.
- `registry-one-dock.test.mjs`: ở 390px mỗi trang công khai (/, tournament, ranking, player, about) chỉ có đúng một thanh dưới trong DOM và hiển thị.

## File CSS đã xoá
- `assets/arena-home-2026.css`, `home-v2.css`, `home-mobile.css`, `submit-mobile.css` (run 12), `courtside.css` (run 15).
- `assets/public.css`, `assets/public-refresh.css` (run 16): không còn trang nào nạp; đã gỡ khỏi precache của hai service worker và bỏ `public.css` khỏi bước guard của `verify-local.mjs`. `.github/workflows/ci.yml` vẫn nhắc `public.css` trong lệnh `grep` cấm chuỗi cũ: file không còn thì lệnh chỉ in cảnh báo, không làm trượt (không sửa workflow).

## Việc còn tồn
Xem `.agent/PROGRESS.md`.

## Camera: lớp chồng tỉ số (run 5)
- `assets/court-camera.js` (v=2): thuộc tính `data-camera-overlay` (JSON) dựng bảng tỉ số góc dưới trái + nhãn LIVE/tên sân góc trên + nút toàn màn hình; chỉ cập nhật chữ, không tạo lại iframe/video. `data-camera-empty` → khung gọn "Sân này chưa có camera". `match-live.js` (v=8) đặt các thuộc tính này; trận treo/đã xong không có LIVE.
- Test mới: `scripts/camera-overlay.test.mjs` (đếm lần tạo iframe, tick chỉ số đổi, không LIVE khi tạm dừng, khung trống).
- Test đã sửa vì ghim hình thức cũ: `scripts/registry-camera-ui.mjs` — sân không có camera trước đây ẩn hẳn `#matchCamera`; nay hiện khung trống gọn theo ticket.

## Sơ đồ nhánh đấu (run 6)
- CSS mới ở cuối `assets/design-system.css` (khối “Sơ đồ nhánh đấu”), áp lên DOM hiện có của `bracket-ui.js` (không đổi class/data-*). Đường nối vẫn do `bracket-motion.js` vẽ SVG; nay nét liền `--ink-3`, hiện dần bằng opacity. `bracket-motion.js` v=3 thêm `centerLiveRound` (cuộn ngang trong sơ đồ tới vòng đang đá, một lần).
- Đã gỡ khỏi CSS cũ (public, site-light, site-sport, pickleup-ui, styles, admin-sport, home-mobile, arena-*) mọi luật chọn `bracket*`, `.round`, `.final-cup`, `*-champion`, `is-final-round` (kể cả phần tử trong `:is()`), để không phải thắng bằng !important. Công cụ: `scratch/prune2.mjs` (không commit).

## Trang trận, bảng gọi sân, timeline sân (run 13)

- `match.html`, `court-board.html`, `court-timeline.html` dùng `design-system.css` + `site.css` + CSS riêng viết lại theo token.
- Trận treo ở trang trận và timeline hiện nhãn "Tạm dừng" (hổ phách), không còn hiện đang đấu; bộ đếm "Trận đang đấu" của timeline cũng không tính trận treo.
- Test đã sửa: `arena-360.test.mjs` và `registry-site-design-ui.mjs` (thêm trang vào danh sách `migrated`, vì chỉ ghim lớp giao diện cũ);
  `registry-camera-ui.mjs` chờ iframe trong hộp thoại bị gỡ rồi mới đếm (sự kiện `close` chạy bất đồng bộ nên test trượt chập chờn).

## Open Play (run 14)

- `open-play.html`, `open-play-discover.html`, `open-play-admin.html`, `open-play-referee.html` nạp `typography.css`, `design-system.css`, `open-play-ui.css` (viết lại toàn bộ theo token). Đã gỡ `arena-suite-2026.css`, khối `<style>` trong `open-play.html` và Google Fonts (CDN). Thêm `theme.js` (nút sáng/tối).
- Trận đang đá trong danh sách Open Play hiện nhãn đỏ (`is-live`); nút nguy hiểm dùng màu hổ phách; điểm của trọng tài là số to.
- Test đã sửa vì ghim hình thức cũ: `open-play-font.test.mjs` (trước đòi Google Fonts/Plus Jakarta Sans, nay đòi phông tự lưu và không CDN); `arena-360.test.mjs` (4 trang Open Play kiểm `open-play-ui.css` thay cho `arena-suite`).

## Trọng tài (run 15)

- `referee.html` nạp `design-system.css` + `referee-arena.css` (viết lại theo token) + `timeout-clock.css`, `team-lineup.css`. Gỡ `courtside.css` (đã xoá), `site-sport`, `site-light`, `theme.css`, `arena-suite-2026`.
- Thẻ đội nền trắng (thay bảng tối), hai bên cùng màu (không còn xanh dương cho đội B), tỉ số to; trận tạm dừng hiện "Tạm dừng", không đỏ LIVE.
- Trọng tài và admin không còn hiệu ứng trượt vào (chỉ thông báo nổi); `ui-motion.js` v=39.
- Ảnh sau: `ui-artifacts/redesign/after/referee-*` (ảnh "390" chụp ở 375).
- Test đã sửa vì ghim hình thức cũ: `registry-site-design-ui.mjs` (trước đòi thẻ đội nền tối, nay theo nền của giao diện sáng/tối); `arena-360.test.mjs` (trọng tài kiểm `referee-arena.css` thay cho `arena-suite`); `pwa-ios-safe-area.test.mjs` (`bottom:0` không còn cần `!important`, version CSS); `registry-motion-runtime.test.mjs` (version ui-motion).

## Admin (run 17) và kết quả dọn CSS

- `admin.html`, `preview/admin.html` nạp `design-system.css` + một file `assets/admin.css` (viết mới theo token) cùng CSS thành phần sẵn có (draw-reveal, tournament-gallery, team-lineup, timeout-clock, court-camera).
- Đã xoá: `styles.css`, `pickleup-ui.css`, `site-sport.css`, `admin-sport.css`, `site-light.css`, `admin-light.css`, `theme.css`, `competition-studio.css`, `arena-suite-2026.css`; gỡ khỏi precache của hai service worker.
- Token mới: `--line-strong`, `--surface-raised` (viền và nền thẻ thao tác, đủ tách ở giao diện tối). Luật sơ đồ nhánh đấu không còn `!important`.
- `admin-app.js` v=90: màu viết cứng trong `style=""` đổi sang token; nhãn "Hoạt động"/vai trò không còn dùng kiểu LIVE đỏ.
- Số đo trong `assets/*.css`: 674.679 → 223.637 byte (−67%); `!important` còn 58.
- `.github/workflows/ci.yml` còn `grep` vào `styles.css`/`public.css` đã xoá: lệnh chỉ báo "không có file" và bước vẫn đạt; không sửa theo ràng buộc của ticket.

Test đã sửa vì ghim lớp giao diện cũ:
- `arena-360.test.mjs`: admin kiểm `admin.css`; kiểm trợ năng trên `admin.css` + CSS dùng chung thay cho `arena-suite`.
- `pwa-ios-safe-area.test.mjs`: đọc `admin.css`; bỏ assert cho `site-sport.css`.
- `registry-site-design-ui.mjs`: thêm admin vào danh sách `migrated` (màu nút chính, viền thẻ theo token).
- `registry-global-motion.test.mjs`, `registry-realtime.test.mjs`, bước guard của `verify-local.mjs`: đổi tên file `styles.css` → `admin.css`/`site.css`.

## Chuyển động, tương phản, rà lỗi (run 18)

- Gạch chân menu trên thanh trên trượt theo mục (`ui-motion.js` `navInk`, lớp `.ds-nav__ink`).
- `design-system.css`: luật reduced-motion chung cho mọi phần tử (`!important` để thắng CSS riêng của trang).
- Test mới: `reduced-motion.test.mjs` (mọi trang gốc và preview + gạch chân menu), `token-contrast.test.mjs` (AA sáng/tối).
- `registry-page-sweep.mjs`: mặc định thêm bề rộng 320 và 768.
- Sửa lỗi: đồng hồ timeout ở admin gần như không đọc được và màn bốc thăm ở admin chữ sáng trên nền trắng (biến màu cũ không còn); viền ô chọn ở bảng gọi sân/timeline đạt 3:1; "Serie B" ở trang trận không còn bị in hoa; tiêu đề trang admin không còn bị cắt ở 1440.
- Test đã sửa: `pwa-ios-safe-area.test.mjs`, `registry-motion-runtime.test.mjs` (chỉ số phiên bản `?v=`).
