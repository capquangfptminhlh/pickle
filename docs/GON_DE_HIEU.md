# Gọn và dễ hiểu

Sắp xếp lại trang công khai để người chơi mở link từ nhóm Zalo hiểu ngay: đây là gì, giải nào đang hoặc sắp diễn ra,
trận của mình ở đâu, kết quả ra sao. Không thêm tính năng, không migration, không API mới.

## Điều hướng

Một nguồn duy nhất: `assets/site-nav.js`. Thanh dưới (điện thoại) và thanh trên (màn hình rộng) giống hệt nhau.

```
Trang chủ (/) · Giải đấu (/#tournaments) · [Open Play] · Xếp hạng (/ranking.html) · Tài khoản (/login)
```

`Open Play` chỉ hiện khi `/api/open-play/public/sessions` trả về ít nhất một buổi; lỗi mạng thì coi như không có. Khi
mục này hiện, trang chủ cũng có nút "Tìm Open Play". Trang Open Play vẫn mở được bằng link trực tiếp.

| Trang | Mục được đánh dấu | Ghi chú |
|---|---|---|
| Trang chủ | Trang chủ (`/#tournaments`: Giải đấu) | |
| Trang giải, trận, bảng sân, timeline sân, đăng ký giải, trạng thái đơn, đăng giải | Giải đấu | timeline sân đặt thanh trong đầu trang sẵn có |
| Xếp hạng, hồ sơ VĐV | Xếp hạng | |
| Đăng nhập | Tài khoản | |
| Open Play (công khai) | Open Play, hoặc Trang chủ khi mục đang ẩn | |
| Giới thiệu | Trang chủ | |

Chân trang công khai có link "Giới thiệu" và khối **Dành cho ban tổ chức**: Đăng giải, Đăng nhập quản trị, Chấm điểm
giải, Điều hành Open Play, Chấm điểm Open Play. Không còn mục của ban tổ chức hay trọng tài trong điều hướng.

## Từ ngữ thống nhất

| Dùng | Không dùng |
|---|---|
| Trực tiếp | Live, Live score (trừ tên riêng "YouTube Live", "Facebook Live") |
| Xếp hạng; tiêu đề trang: Bảng xếp hạng | BXH |
| Giải đấu | Giải (làm tên mục điều hướng) |
| Lịch & tỉ số | Lịch & Live |
| bạn | anh, anh/chị |

`scripts/public-wording.test.mjs` quét HTML và chuỗi JS của trang công khai.

## Trang chủ

Từ trên xuống: đầu trang ngắn → Đang diễn ra → Giải sắp tới → Giải đã diễn ra → Xếp hạng (5 người) → chân trang.

Nút chính (chỉ một), xét theo thứ tự:

| Tình huống | Nút | Đi tới |
|---|---|---|
| Có trận đang đấu thật | Xem trực tiếp | mục Đang diễn ra |
| Có giải đang mở đăng ký | Đăng ký giải | khối đăng ký của giải đó (nhiều giải: danh sách) |
| Có giải sắp diễn ra | Xem giải sắp tới | trang giải gần nhất |
| Còn lại | Xem các giải | danh sách giải |

- "Đang diễn ra": tối đa 3 trận, bấm vào trang trận. Trận treo (hiện "Tạm dừng") không tính.
- Giải đã diễn ra: mỗi giải một hàng có ảnh nhỏ, tên, ngày, đội vô địch nếu đã có; hiện 5 giải mới nhất, còn lại sau nút
  "Xem thêm". Ô tìm giải tìm được cả giải đang gấp lại.
- Poster: ô tên giải màu chanh luôn nằm dưới ảnh. Ảnh chưa tải xong, lỗi, hoặc giải không có poster thì thấy tên giải.
- Tin của ban tổ chức (gấp lại) và nhà tài trợ chỉ hiện khi có dữ liệu.
- Bỏ: ba thẻ vai trò, danh sách trận không đấu, bốn ô số liệu, băng tỉ số chạy, bảng xếp hạng vòng bảng và sơ đồ (đã có
  trong trang giải).

**Về ô đen poster:** trên site thật ngày 27/12, file ảnh trả về bình thường và hiện được trong Chromium. Ô đen là nền tối
của khung, lộ ra trong lúc ảnh tải lười chưa về hoặc khi ảnh lỗi. Chưa thử được trên Safari/trình duyệt trong Zalo.

## Trang giải

Tab thật (`assets/tournament-tabs.js`): Tổng quan · Lịch & tỉ số · Sơ đồ · Xếp hạng · Đội · Ảnh. Tab không có dữ liệu thì
ẩn. Địa chỉ cũ `#overview`, `#participants`, `#memories`, `#knockout`, `#standings`, `#schedule`, `#dang-ky` vẫn chạy; đổi
tab dùng `history.replaceState`.

| Trạng thái giải | Tab mặc định | Nút chính |
|---|---|---|
| Chưa diễn ra | Tổng quan | Đăng ký (khi mở); nếu không: xem lịch hoặc đội |
| Đang diễn ra | Lịch & tỉ số | Xem lịch & tỉ số |
| Đã xong | Tổng quan, vô địch / á quân / hạng ba lên đầu | Xem kết quả |

Lịch theo sân: trận đang đấu, 2 trận sắp tới, 2 kết quả mới nhất; phần còn lại trong "Xem thêm".

## Chữ

Phông hiển thị (in hoa nghiêng) chỉ còn cho h1, h2, con số và nhãn rất ngắn. Tên đội, tên người, tên giải, mô tả, nút, ô
nhập dùng phông thường. Quy tắc nằm cuối `assets/design-system.css`. Trang quản trị và trọng tài giữ kiểu cũ (công cụ làm
việc).

## Số đo trước và sau

| | Trước | Sau |
|---|---|---|
| Chiều cao trang giải (16 đội, 4 bảng, 32 trận, 4 sân) | 13.829px (site thật, 375px) | cao nhất một tab: 4.012px (390px, lịch khi đang đấu); tổng quan 1.751–1.970px |
| Số mục thanh dưới | 5, mỗi trang một bộ khác nhau | 4 (5 khi có buổi Open Play), mọi trang như nhau |
| Trang trận, trang đăng nhập | không có điều hướng | có |
| Đầu trang chủ (390px) | ba nút, hai khối | 196px, một nút chính |

Số "sau" lấy từ `scripts/tournament-tabs-ui.test.mjs` và `scripts/home-ui.test.mjs`.

## Việc cần chủ app quyết định

1. Có muốn hiện **Open Play** thường trực trong điều hướng, kể cả khi chưa có buổi nào không? (Hiện: chỉ khi có buổi.)
2. Giải đã diễn ra giữ trên trang chủ bao lâu? (Hiện: giữ hết, hiện 5 giải mới nhất, còn lại sau nút "Xem thêm".)
3. Có muốn **đổi phông hiển thị** (in hoa nghiêng) ở tiêu đề không?
4. Site chưa có **thông tin liên hệ chung** (số điện thoại, Zalo, email). Chân trang chưa ghi vì không được bịa; cho biết
   thông tin nào muốn công khai. Liên hệ của từng giải vẫn hiện ở trang giải.
5. Hai giải trên site thật đã qua ngày nhưng chưa được "Kết thúc giải", nên hiện "Đã diễn ra" mà chưa có đội vô địch. Kết
   thúc giải trong trang quản trị nếu đã đấu xong.
