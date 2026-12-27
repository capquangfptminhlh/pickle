# Pickle Tour

Self-hosted tournament operations platform for pickleball. No Supabase dependency.

## Public experience
- tournament discovery
- tournament detail pages
- live score over Socket.IO
- pool standings
- knockout bracket
- player rating leaderboard
- responsive desktop/mobile UI

## Giao diện

Một hệ thiết kế chung: thể thao hiện đại, nền sáng (có bản tối), Barlow / Barlow Condensed nghiêng tự lưu, không CDN.

- `assets/design-system.css`: token (màu, bo góc, khoảng cách, chuyển động) và thành phần dùng chung; mọi trang HTML đều nạp.
- CSS theo khu vực: `site.css` (trang công khai), `admin.css`, `referee-arena.css`, `open-play-ui.css`.
- `prefers-reduced-motion: reduce` tắt mọi animation/transition.
- Hướng chuẩn: `docs/design/huong-giao-dien.html`; chi tiết và đối chiếu trước/sau: `docs/GIAO_DIEN_MOI.md`.
- Test giữ giao diện: `scripts/token-contrast.test.mjs`, `reduced-motion.test.mjs`, `bracket-ui.test.mjs`, `score-motion.test.mjs`, `registry-page-sweep.mjs` (320/375/390/768/1440, sáng/tối).

## Admin
- Secure JWT HttpOnly login with active-account revalidation on every protected request
- login attempt throttling, same-site secure cookies, origin checks, Helmet security headers
- child account management for Super Admin
- delegated roles: Organizer (BTC), Referee, Club Manager and Finance; permissions are enforced server-side
- locked child accounts lose API access immediately, even if an older JWT has not expired
- tournament creation
- multiple divisions / event types
- courts
- players, clubs, teams, seeds and groups
- manual match creation
- automatic round-robin schedule generation
- court/time/referee assignment
- mobile score console
- Best of 1/3/5, 11/15/21 points, win-by-two
- optimistic version locking for concurrent scorers
- finish set / finish match
- bracket advancement
- standings calculated from confirmed match data
- audited Undo with downstream bracket protection
- referee account creation and assignment
- multiple child accounts with role changes, club scope, lock/unlock and password reset; password reset revokes old sessions
- registration and payment reconciliation
- auditable manual player rating adjustment
- password rotation
- audit log
- "Kết thúc giải" (finish a tournament, confirmed and audited) and "Trận treo" (live matches with no score event for 6 hours: enter the result or cancel with a reason, both audited); public pages show "Đã diễn ra" for past, unfinished tournaments and ignore stale matches in LIVE counters
- per-court live camera link (see below)

## Architecture
- Node.js 22 + Express 5
- PostgreSQL 17
- Socket.IO realtime
- JWT HttpOnly cookie authentication
- Docker Compose
- Nginx reverse proxy example
- PostgreSQL backup/restore scripts
- GitHub Actions CI with PostgreSQL integration smoke tests

## Run on VPS
See `docs/VPS_DEPLOY.md`.

Required production environment:
- `POSTGRES_PASSWORD`
- `DATABASE_URL`
- `JWT_SECRET` (use a long random secret; 48+ chars recommended)
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `PUBLIC_BASE_URL`
- `SEED_DEMO=false`

Start:
```
sh scripts/deploy-vps.sh
```

Health:
```
GET /api/health
```

Admin login:
```
/login
```

## Security & database safety
PostgreSQL is bound to the internal Docker network and the application port is bound to `127.0.0.1:8080`; expose the website only through a TLS reverse proxy.

Authentication uses bcrypt password hashes plus short-lived JWTs stored in HttpOnly, SameSite=Strict cookies; production uses the `__Host-` cookie prefix. Sessions are revalidated against the database and carry a credential version, so password changes/resets revoke older sessions immediately. Login attempts are throttled, production state-changing requests enforce the configured origin/fetch metadata, CSP blocks inline script execution, private receipts require authentication, uploaded files are checked by magic bytes, and administrative roles/club scopes are enforced on the server rather than by hiding buttons.

Score changes are persisted in `score_events`; account, club, attendance, treasury and other sensitive administrative changes are protected by server authorization and/or `audit_logs`.

## Governance
This project bootstraps from `capquangfptminhlh/seo-web` Website OS. Governance evidence is under `governance/`.

`governance/website-os.manifest.yml` is a snapshot of the central manifest at the
source commit recorded in `.website-os.yml`. Resolve the manifest's standards and
enforcement tools in that central repository, rather than relative to this local
snapshot. Restoring this file does not certify the project's launch completeness.

## Camera sân trực tiếp (live court camera)
- Each court can carry one livestream link (D1 migration `cloudflare/migrations/0027_court_stream_url.sql`,
  column `courts.stream_url`). Admin → **Sân thi đấu** → "Link camera / livestream": validated while typing,
  "Xem thử" preview, save/clear is audited (`UPDATE_COURT_STREAM`). Same permission as editing the court.
- Accepted (https only): YouTube (`watch?v=`, `/live/`, `youtu.be/`, `/embed/` → embedded via
  `youtube-nocookie.com/embed/<id>`), Facebook video/live (official video plugin), HLS `.m3u8`
  (played with the vendored `assets/vendor/hls-1.7.5.light.min.js`, Apache-2.0; Safari plays natively).
  Everything else is refused with a Vietnamese message. One validator (`shared/stream-url.js`) is used by the
  Worker (on write and again on read) and the browser; embed URLs are rebuilt from validated parts.
- Shown on `match.html` (video above the live score), the TV court board (per-court toggle) and the tournament
  page ("Xem trực tiếp" next to a court with a camera). The referee page is unchanged. Public state only carries
  links of public tournaments.
- `/match`, `/court-board`, `/tournament` get a narrow Content-Security-Policy (`frame-src` YouTube-nocookie and
  Facebook only, `media-src`/`connect-src https:` for HLS); `script-src` is `'self'` plus the Cloudflare Web Analytics beacon (`static.cloudflareinsights.com`).
- Operator guide (Vietnamese, non-technical): [`docs/CAMERA_LIVE.md`](docs/CAMERA_LIVE.md).

## Run the app locally (xem thử)

`cloudflare/.dev.vars` cần 4 biến (tự đặt giá trị thử, không commit): `SESSION_SECRET`, `BOOTSTRAP_ADMIN_EMAIL`,
`BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME`.

```powershell
npm ci --ignore-scripts
cd cloudflare
npm ci --ignore-scripts
npm run build:assets
npx wrangler d1 migrations apply DB --local
npx wrangler dev --local --port 8787
```

Mở `http://127.0.0.1:8787/`, đăng nhập ở `/login.html`. Kiểm tra cổng còn trống trước
(`Get-NetTCPConnection -LocalPort 8787`): Windows có thể cho hai máy chủ cùng nghe một cổng.

## Local verification (Windows/macOS/Linux)
Runs everything CI runs, without Postgres or a Cloudflare account:

```powershell
npm ci --ignore-scripts; Push-Location cloudflare; npm ci --ignore-scripts; Pop-Location
npx playwright install chromium
node scripts/verify-local.mjs            # everything; exit code 0 only if every part passes
node scripts/verify-local.mjs --list     # show the plan
node scripts/verify-local.mjs --only camera --jobs 2
```

It runs `node --check` on every JS file, `cloudflare` `npm test`, every `node --test scripts/*.test.mjs`, every
browser suite of `ci.yml`/`cloudflare.yml` (including the `SITE_THEME`/`SITE_WIDTH`/… variants), the page sweep
(`scripts/registry-page-sweep.mjs`: public + admin/referee pages at 320/375/390/768/1440, light/dark), the HLS camera test
(needs ffmpeg: `FFMPEG_PATH` or `C:\ffmpeg\ffmpeg-8.1.1-essentials_build\bin\ffmpeg.exe`), and the integration
smoke: a temporary `.dev.vars` with the CI test values, `wrangler d1 migrations apply --local`, `wrangler dev --local`,
the `registry-*-api.mjs`, `smoke.mjs` and `permissions-v2.mjs` scripts, then wrangler is stopped and `.dev.vars`
removed. The legacy Node/PostgreSQL server checks are reported as skipped. Logs: `ui-artifacts/verify-local/`.

Feature review results: [`docs/ON_DINH_TINH_NANG.md`](docs/ON_DINH_TINH_NANG.md). Clean-up of the October
tournaments left open on production: [`docs/DON_DU_LIEU_GIAI_THANG_10.md`](docs/DON_DU_LIEU_GIAI_THANG_10.md).

## Dependency maintenance
Use `npm ci --ignore-scripts` at the root and in `cloudflare/` to install the
committed dependency trees. CI audits development tools as well as production
dependencies with `npm audit --audit-level=high`.

Cloudflare overrides Sharp to `0.35.5` because older Wrangler releases resolved the
affected `0.35.4` version (GHSA-wq5f-xc86-pv6w). Wrangler is pinned to `4.175.0`
(earlier 4.x pulled a `ws` affected by GHSA-37g9-w4hg-h9qr through miniflare).
Remove the override when Wrangler's dependency tree includes a patched version,
then repeat the audit, Worker build and local runtime tests.

## Deployment status
The repository contains the production backend/auth stack, but a public secure admin deployment still requires a server runtime + PostgreSQL + HTTPS. GitHub Pages is used only for the public/static presentation and intentionally does not provide a fake secured admin session.

## Trang công khai

- Một bộ điều hướng cho mọi trang (`assets/site-nav.js`): Trang chủ · Giải đấu · Xếp hạng · Tài khoản; "Open Play" chỉ hiện khi có buổi đang mở. Link của ban tổ chức nằm ở chân trang.
- Trang chủ: một nút chính theo tình hình, trận đang đấu, giải sắp tới, giải đã diễn ra (có đội vô địch), 5 người đứng đầu.
- Trang giải: tab thật (Tổng quan, Lịch & tỉ số, Sơ đồ, Xếp hạng, Đội, Ảnh), mở đúng tab theo trạng thái giải.
- Quy tắc, từ ngữ, số đo và việc chờ quyết định: [docs/GON_DE_HIEU.md](docs/GON_DE_HIEU.md).

## Đăng ký giải

- BTC bật **Mở đăng ký** cho từng nội dung (mặc định tắt) ở mục **Thanh toán**, đặt hạn, số đội tối đa và ghi chú nộp phí.
- Người chơi đăng ký ngay trên trang giải, không cần tài khoản, và nhận link riêng để xem trạng thái.
- BTC duyệt (ghép hồ sơ VĐV hoặc tạo mới) hay từ chối; chỉ đội đã duyệt mới hiện công khai. Không thu tiền online.
- Cần áp migration `0028_public_registration.sql` trước khi deploy.
- Luồng, API, giới hạn và dữ liệu cá nhân: [docs/DANG_KY_GIAI.md](docs/DANG_KY_GIAI.md).

## Chia sẻ & SEO

- Dán link giải, trận, VĐV vào Zalo/Facebook sẽ hiện thẻ có tiêu đề, mô tả, ảnh (Worker ghi thẻ `og:*` từ dữ liệu công khai).
- Trang giải, trận, VĐV, bảng xếp hạng có nút **Chia sẻ**.
- Trận đã xong và nội dung đã có nhà vô địch có nút **Tải ảnh kết quả** (PNG 1080×1350).
- Worker trả `/robots.txt`, `/sitemap.xml`; trang giải có JSON-LD `SportsEvent`.
- Chi tiết, cách thử và giới hạn: [docs/CHIA_SE.md](docs/CHIA_SE.md).
