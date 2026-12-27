# Chia sẻ & SEO

## Cách hoạt động

Máy đọc link của Zalo/Facebook và Google không chạy JavaScript. Vì vậy Worker (`cloudflare/src/page-meta.js`) đọc
dữ liệu **công khai** trong D1 rồi dùng `HTMLRewriter` ghi thẻ vào `<head>` của trang công khai, cho mọi yêu cầu GET/HEAD
(không dò User-Agent). Phần còn lại của trang và các header bảo mật/CSP giữ nguyên; trang không cần các thẻ này để chạy.

- Mỗi trang loại dữ liệu dùng tối đa 3 truy vấn chỉ đọc, có tham số; quá hạn hoặc lỗi → thẻ chung. Hạn là 300 ms cho trình duyệt của người dùng (trang tự điền tiêu đề sau đó) và 2,5 giây cho robot xem trước link/tìm kiếm (chúng chỉ đọc một lần rồi lưu lại, nên phải chờ được lúc cơ sở dữ liệu vừa thức dậy).
- Trang đã được ghi thẻ không còn `ETag`/`Last-Modified` và luôn trả 200 kèm nội dung (không 304), vì thẻ đổi theo dữ liệu.
- Địa chỉ trong thẻ lấy từ `PUBLIC_APP_URL` (khi chạy ở `localhost`/`127.0.0.1` thì lấy địa chỉ đang gọi).

## Thẻ theo từng trang

| Trang | Tiêu đề | Mô tả | Ảnh |
|---|---|---|---|
| `/` | tiêu đề trang chủ | mô tả trang chủ | mặc định |
| `tournament.html?id=` | tên giải | ngày · địa điểm · nội dung · vô địch (nếu có) | poster giải |
| `match.html?id=` | `A 11–7 B`, `Đang đấu: …`, `Tạm dừng: …` (treo quá 6 giờ), `A vs B` | vòng · giải · sân | poster giải |
| `player.html?id=` | tên VĐV | rating · thắng/thua | ảnh đại diện |
| `court-board.html?tournament=` | Bảng sân trực tiếp — tên giải | mô tả ngắn | poster giải |
| ranking, open play, about, submit-tournament | tiêu đề riêng | mô tả ngắn | mặc định |

Không có poster/ảnh JPG hoặc PNG đọc được → `assets/og-default.png` (1200×630, tạo lại bằng
`node scripts/build-og-image.mjs`, mẫu ở `docs/design/og-default.html`).

Giải không công khai, id không tồn tại hoặc sai định dạng → thẻ chung và `noindex`. Số điện thoại, email, đăng ký,
thanh toán không bao giờ được đọc.

`GET /robots.txt` và `GET /sitemap.xml` do `cloudflare/src/seo.js` trả. Sitemap gồm các trang tĩnh và mọi giải công khai.
`/api/media/` được mở riêng trong robots vì chứa poster. Trang giải có JSON-LD `SportsEvent`.

## Nút Chia sẻ và ảnh kết quả

- `assets/share.js`: dùng bảng chia sẻ của máy (`navigator.share`); không có thì mở hộp "Sao chép link / Facebook".
- `assets/result-card.js`: vẽ PNG 1080×1350 ngay trong trình duyệt cho trận đã xong (trang trận) và nhà vô địch
  của từng nội dung (trang giải).

## Cách thử

```powershell
curl.exe -s "http://127.0.0.1:8930/tournament.html?id=<ID>" | Select-String 'og:|canonical|<title|ld\+json'
curl.exe -s http://127.0.0.1:8930/robots.txt
curl.exe -s http://127.0.0.1:8930/sitemap.xml
```

Chạy Worker local theo `README.md` (mục "Run the app locally"). Test tự động:
`cd cloudflare; node --test tests/link-preview.test.mjs` (chạy trong workerd) và
`node scripts/verify-local.mjs --only registry-share-ui` (trình duyệt thật + Worker local).

## Giới hạn đã biết

- Facebook/Zalo lưu đệm thẻ cũ; tỉ số trên thẻ có thể chậm. Facebook: dùng Sharing Debugger để làm mới.
- Ảnh xem trước của trận dùng poster/ảnh mặc định, chưa vẽ riêng tỉ số.
- Poster là link ngoài (https JPG/PNG) được dùng nguyên, không có `og:image:width/height` vì Worker không tải ảnh ngoài.
  Poster WEBP/SVG tải lên không có bản JPG/PNG thì dùng ảnh mặc định.
- Trang trận và bảng sân vẫn `noindex` như trước: chia sẻ được, nhưng không đưa vào Google.
- Ảnh vô địch chỉ cho Serie A (chung kết chính); vòng tròn tính điểm không có chung kết nên không có ảnh.
