# Giao diện mới (Pickleup.vn)

Hướng chuẩn: `docs/design/huong-giao-dien.html`.

## Số đo trước và sau
| | Trước (main @ a7cc915) | Sau | Yêu cầu |
|---|---|---|---|
| CSS trong `assets/` | 674.679 byte, 29 file | 217.263 byte, 17 file (−68%) | ≤ 438.541 byte |
| `!important` | 5.694 | 48 | ≤ 2.277 |

## Điều hướng, trang chủ, trang giải, chữ
Bố cục các trang công khai đã được sắp xếp lại; quy tắc hiện hành (điều hướng, trang chủ, tab trang giải, khi nào dùng
phông hiển thị) nằm ở [GON_DE_HIEU.md](GON_DE_HIEU.md). Các bảng khảo sát bên dưới là hiện trạng của đợt làm lại giao diện
trước đó.

## Token
Khai báo trong `assets/design-system.css`, sáng ở `:root`, tối ở `html[data-theme="dark"]`.

- Nền và chữ: `--bg`, `--surface`, `--surface-2`, `--surface-raised`, `--ink`, `--ink-2`, `--ink-3`, `--line`, `--line-strong`, `--dark-surface`, `--on-dark`, `--on-dark-2`.
- Nhấn và trạng thái: `--lime`/`--lime-ink` (chỉ làm nền nhấn), `--green`/`--green-deep`, `--live` (chỉ LIVE), `--pause`/`--pause-bg`, `--done`, `--danger`/`--danger-bg`.
- Hình khối: `--r-sm`, `--r`, `--r-lg`, `--r-pill`, `--shadow`, `--s1`…`--s7` (4/8/12/16/24/32/48), `--tap` 44px.
- Chữ: `--display` (Barlow Condensed), `--body` (Barlow), `--fs-xs`…`--fs-score`.
- Chuyển động: `--t-fast`, `--t`, `--t-slow`, `--ease-out`, `--ease-spring`.

## Thành phần dùng chung
Mỗi hình dạng được định nghĩa một lần trong `design-system.css`; tên lớp cũ (móc của JS và test) đứng cạnh tên `ds-*`. CSS riêng của trang chỉ thêm khác biệt về bố cục và cỡ.

| Thành phần | Lớp |
|---|---|
| Nút | `.ds-btn`, `.btn`, `.mini`, `.ref-btn`, `.op-btn`, nút trong trang Open Play |
| Nhãn trạng thái | `.ds-chip`, `.badge`, `.queue-badge`, `.op-chip`, `.live-pill`, `.status-chip`, `.court-state-chip` |
| Thẻ | `.ds-card`, `.op-card`, `.ref-control-card`, `.picker-card`, `.tournament-group-card`, `.live-match-card`, các thẻ admin |
| Ô nhập | `.ds-input`, `.ds-select`, `.ds-textarea` và mọi `input`/`select`/`textarea` dạng chữ |
| Thanh trên | `.ds-top`, `.public-header`, `.topbar`, `.match-topbar`, `.board-header`, `.op-top`, `.courtside-top` |
| Thanh dưới mobile | `.ds-dock`, `.public-mobile-dock`, `.arena-public-dock`, `.arena-mobile-dock`, `.mobile-dock` |
| Khác | tỉ số `.ds-score`, tab `.ds-tab`, hộp thoại `.ds-dialog`, băng chạy `.ds-ticker`, trạng thái rỗng `.ds-state`, sơ đồ nhánh đấu |

`scripts/design-components.test.mjs` giữ quy tắc này.

## Số đo ban đầu (chi tiết)
- CSS trong `assets/`: **674.679 byte** (29 file; `public.css` 129.729, `site-sport.css` 66.664, `styles.css` 56.480…)
- `!important` trong CSS `assets/`: **5.694**

## 1. Khảo sát trước khi sửa: trang → CSS → JS dựng HTML
Bảng này là hiện trạng TRƯỚC khi làm lại (CSS hiện tại xem bảng "Đối chiếu trước/sau").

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

## Đối chiếu trước/sau từng trang
Ảnh nằm trong `ui-artifacts/redesign/` (thư mục này nằm trong `.gitignore`, chỉ có trên máy làm việc). `referee-admin-*` là trang trọng tài khi đăng nhập bằng quản trị.

| Trang | CSS đang nạp | Trước | Sau |
|---|---|---|---|
| about.html | typography, design-system, site, motion-system | `before/about-{390,1440}-light.png` | `after/about-{390,1440}-{light,dark}.png` |
| admin.html | tournament-gallery, draw-reveal, typography, design-system, timeout-clock, team-lineup, motion-system, court-camera, admin | `before/admin-{390,1440}-light.png` | `after/admin-{390,1440}-{light,dark}.png` |
| checkin.html | typography, design-system, site, motion-system | `before/checkin-{390,1440}-light.png` | `after/checkin-{390,1440}-{light,dark}.png` |
| court-board.html | court-camera, typography, design-system, site, court-board, motion-system | `before/court-board-{390,1440}-light.png` | `after/court-board-{390,1440}-{light,dark}.png` |
| court-timeline.html | typography, design-system, site, court-timeline | `before/court-timeline-{390,1440}-light.png` | `after/court-timeline-{390,1440}-{light,dark}.png` |
| index.html | typography, design-system, draw-reveal, site, motion-system | `before/index-{390,1440}-light.png` | `after/index-{390,1440}-{light,dark}.png` |
| legacy-migrate.html | typography, design-system, site, motion-system | `before/legacy-migrate-{390,1440}-light.png` | `after/legacy-migrate-{390,1440}-{light,dark}.png` |
| login.html | typography, design-system, site, motion-system | `before/login-{390,1440}-light.png` | `after/login-{390,1440}-{light,dark}.png` |
| match.html | court-camera, typography, design-system, site, match-live, motion-system | `before/match-{390,1440}-light.png` | `after/match-{390,1440}-{light,dark}.png` |
| offline.html | typography, design-system, site, motion-system | `before/offline-{390,1440}-light.png` | `after/offline-{390,1440}-{light,dark}.png` |
| open-play-admin.html | typography, design-system, open-play-ui | `before/open-play-admin-{390,1440}-light.png` | `after/open-play-admin-{390,1440}-{light,dark}.png` |
| open-play-discover.html | typography, design-system, open-play-ui | `before/open-play-discover-{390,1440}-light.png` | `after/open-play-discover-{390,1440}-{light,dark}.png` |
| open-play-referee.html | typography, design-system, open-play-ui | `before/open-play-referee-{390,1440}-light.png` | `after/open-play-referee-{390,1440}-{light,dark}.png` |
| open-play.html | typography, design-system, open-play-ui | `before/open-play-{390,1440}-light.png` | `after/open-play-{390,1440}-{light,dark}.png` |
| player.html | typography, design-system, site, motion-system | `before/player-{390,1440}-light.png` | `after/player-{390,1440}-{light,dark}.png` |
| ranking.html | typography, design-system, site, motion-system | `before/ranking-{390,1440}-light.png` | `after/ranking-{390,1440}-{light,dark}.png` |
| referee.html | typography, design-system, referee-arena, timeout-clock, team-lineup, motion-system | `before/referee-{390,1440}-light.png` | `after/referee-{390,1440}-{light,dark}.png` |
| submit-tournament.html | typography, design-system, site, motion-system | `before/submit-tournament-{390,1440}-light.png` | `after/submit-tournament-{390,1440}-{light,dark}.png` |
| tournament.html | draw-reveal, typography, design-system, site, tournament-detail, tournament-gallery, rule-sheet, court-camera, motion-system | `before/tournament-{390,1440}-light.png` | `after/tournament-{390,1440}-{light,dark}.png` |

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

## Ghi chú chuyển đổi
- `assets/site.css`: khung trang công khai (thanh trên, thanh dưới, nút, nhãn, thẻ giải, thẻ tỉ số, BXH) dùng chung cho các trang công khai.
- `assets/draw-reveal.css`: tách nguyên khối bốc thăm khỏi `pickleup-ui.css` để trang không cần nạp cả lớp cũ.
- Trang chủ: ba khối hero cũ (desktop, mobile, "Live Center") gộp thành một hero + ô "Nhịp sân".

## Test mới
- `bracket-ui.test.mjs`: sơ đồ nhánh 4/8/16 đội + bye: đường nối mỗi trận (trừ chung kết), cột theo vòng, đội thắng nền nhấn, trận live viền đỏ + nhãn LIVE, nhãn chờ không xanh dương, 390px cuộn ngang có scroll-snap và trang không tràn, tự cuộn tới vòng đang đá, reduced-motion.
- `registry-one-dock.test.mjs`: ở 390px mỗi trang công khai (/, tournament, ranking, player, about) chỉ có đúng một thanh dưới trong DOM và hiển thị.

## File CSS đã xoá
- `assets/arena-home-2026.css`, `home-v2.css`, `home-mobile.css`, `submit-mobile.css` (run 12), `courtside.css` (run 15).
- `assets/public.css`, `assets/public-refresh.css` (run 16): không còn trang nào nạp; đã gỡ khỏi precache của hai service worker và bỏ `public.css` khỏi bước guard của `verify-local.mjs`. `.github/workflows/ci.yml` vẫn nhắc `public.css` trong lệnh `grep` cấm chuỗi cũ: file không còn thì lệnh chỉ in cảnh báo, không làm trượt (không sửa workflow).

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

## Gộp thành phần dùng chung
- Nút, nhãn, thẻ, ô nhập, thanh trên, thanh dưới chuyển về `design-system.css`; CSS riêng của trang bỏ phần lặp. Đối chiếu bằng kiểu tính được trước/sau: khác biệt chủ yếu là bề rộng nhãn/nút vài px và nút "Bốc thăm" ở trọng tài (trước là nút mặc định của trình duyệt).
- Test đã sửa: `pwa-ios-safe-area.test.mjs` (chỉ số phiên bản `?v=`).
- Gỡ lớp ghi đè cũ `html:root body.site-sport.site-sport …` trong `typography.css` (ép nút về Barlow thường, menu về 700). File này nay chỉ còn `@font-face`; phông mặc định khai báo ở `design-system.css`. Test mới: `display-font.test.mjs`.
- Nút thao tác xoá/đặt lại dùng màu hổ phách; đỏ chỉ còn ở LIVE và thông báo lỗi.

- Sửa lỗi: số điểm đang nhảy (dịch xuống lúc bắt đầu) đè lên nút bên dưới và nuốt cú bấm "Thắng rally"; nay số đang chạy hiệu ứng không nhận chuột/chạm.

## Việc còn tồn
- `ui-smoke.mjs` (máy chủ Node + Postgres) chỉ chạy trên CI, chưa chạy ở máy này.
- `.github/workflows/ci.yml` còn `grep` vào file CSS đã xoá (chỉ cảnh báo).
- Khung "Sân này chưa có camera" chỉ có ở trang trận; trang giải và bảng gọi sân chỉ hiện nút camera khi sân có link.

## Sửa sau khi chạy thử thật (26/12)

- **Sơ đồ nhánh:** trận đang đấu / tạm dừng hiện điểm game hiện tại (dùng chuyển động tỉ số chung), trận xong giữ số set thắng; nhãn "Tạm dừng" màu hổ phách; thiếu giờ/sân thì bỏ phần đó, không in gạch.
- **Admin → Sân:** kiểm tra tín hiệu HLS bằng hls.js khi trình duyệt không phát HLS gốc (8 giây), luôn huỷ instance sau khi thử.
- **Camera:** chú thích YouTube/Facebook là "Nguồn: …", không còn "Đang phát từ …".
- **PWA:** lần cài service worker đầu tiên không tải lại trang; bản cập nhật vẫn tải lại như cũ.
- **Test thêm:** `bracket-ui.test.mjs`, `pwa-registration-ui.test.mjs`, `registry-camera-ui.mjs`.

## Sửa sau QA vòng 1 (26/12)
- Bảng gọi sân: ô chọn giải co theo màn hình, tên giải dài không còn đẩy trang tràn ngang; page-sweep thêm một giải tên rất dài.
- "Thể thức & cách chơi": bỏ qua nội dung không có đội/trận; các nội dung khác luật hiện thành từng khối có tên, trùng luật thì gộp (`howToGroups`).
- Sơ đồ nhánh: giữ vị trí cuộn ngang khi vẽ lại; chỉ tự cuộn lại khi trận live sang vòng khác.
- Suất miễn: nhãn "Suất miễn", không còn 0–0; đội chưa xác định hiện mờ; trận chưa đấu không còn hàng bị tô "thắng".
- Nút "Xem trực tiếp"/"Camera" dùng phông thể thao nghiêng.
- Test thêm vào: `bracket-ui.test.mjs`, `howto-play.test.mjs`, `display-font.test.mjs`, `registry-page-sweep.mjs`.
- `audit-production-release.mjs` cũng đã sửa: kiểm `design-system.css`/`site.css` thay cho hai file CSS `arena-*` đã xoá.
- Còn tồn: `.github/workflows/ci.yml` vẫn `grep` hai file CSS đã xoá (chỉ in cảnh báo của grep, không làm trượt CI); không sửa vì ticket chỉ cho sửa workflow khi thêm test.
