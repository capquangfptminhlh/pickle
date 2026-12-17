# Camera sân trực tiếp — hướng dẫn cho BTC

Mỗi sân có thể gắn **một link phát trực tiếp**. Khi gắn rồi, khán giả thấy video ngay phía trên tỉ số
ở trang trận, có nút **"Xem trực tiếp"** cạnh sân trên trang giải, và màn hình bảng gọi sân (TV) có nút bật/tắt
camera cho từng sân. Tỉ số vẫn cập nhật trực tiếp như bình thường; trang trọng tài không thay đổi gì.

Tất cả cách dưới đây **miễn phí** và không cần mua dịch vụ nào.

## 1. Những loại link được nhận

| Loại | Ví dụ link dán vào | Ghi chú |
|---|---|---|
| YouTube | `https://www.youtube.com/watch?v=ABCDEFGHIJK`, `https://youtube.com/live/ABCDEFGHIJK`, `https://youtu.be/ABCDEFGHIJK`, `https://www.youtube.com/embed/ABCDEFGHIJK` | Cách dễ nhất. Hệ thống tự đổi sang chế độ nhúng `youtube-nocookie.com`. |
| Facebook video / live | `https://www.facebook.com/<trang>/videos/<số>/`, `https://www.facebook.com/watch/?v=<số>`, `https://fb.watch/<mã>/` | Video/buổi live phải để **Công khai**, nếu không khán giả sẽ thấy khung trống. |
| Luồng HLS | `https://camera.clb-cua-ban.vn/san1/index.m3u8` | Chỉ khi bạn tự chạy máy chủ phát (mục 4). |

**Bị từ chối** (kèm thông báo tiếng Việt): link `http://` (không có "s"), `rtsp://`, `rtmp://`, link có mật khẩu,
link trang khác (TikTok, Zalo, Google Drive…), link YouTube không có mã video, link Facebook không phải video.

## 2. Phát từ điện thoại lên YouTube Live (khuyên dùng)

1. Dùng một tài khoản YouTube (Google) của CLB. Lần đầu bật phát trực tiếp, YouTube có thể bắt **chờ tới 24 giờ**
   — hãy làm trước ngày thi đấu ít nhất 1 ngày. Phát trực tiếp từ **điện thoại** thường yêu cầu kênh có đủ số
   người đăng ký theo quy định hiện tại của YouTube; nếu chưa đủ, dùng cách OBS ở mục 3 (không giới hạn).
2. Mở app **YouTube** → nút **+** → **Phát trực tiếp**.
3. Đặt tiêu đề (vd. "Sân 1 – Giải CLB tháng 12"), chế độ hiển thị **Công khai** hoặc **Không công khai**
   (Không công khai vẫn nhúng được; **Riêng tư** thì không).
4. Bấm **Phát trực tiếp**. Sau khi bắt đầu, bấm **Chia sẻ** → **Sao chép đường liên kết**.
   Link có dạng `https://youtube.com/live/xxxxxxxxxxx`.
5. Dán link đó vào sân tương ứng (mục 5).

Mẹo: kẹp điện thoại trên chân máy, cắm sạc, bật chế độ máy bay + Wi‑Fi để không bị cuộc gọi cắt ngang.
Mỗi sân dùng một điện thoại (một buổi live) riêng.

## 3. Phát từ máy tính hoặc camera IP bằng OBS (miễn phí)

OBS Studio (https://obsproject.com) là phần mềm mã nguồn mở, miễn phí.

1. Trên YouTube Studio (máy tính) → **Tạo** → **Phát trực tiếp** → mục **Phát trực tiếp** → sao chép
   **Khoá sự kiện trực tiếp** (stream key).
2. Mở OBS → **Settings / Cài đặt** → **Stream** → Service: **YouTube - RTMPS** → dán khoá.
3. Trong **Sources / Nguồn**: thêm **Video Capture Device** (webcam, máy quay cắm USB/HDMI) hoặc
   **Media Source** bỏ chọn "Local file" và điền link `rtsp://…` của camera IP (xem trong sách hướng dẫn camera).
4. Bấm **Start Streaming**. Trên YouTube Studio, bấm **Chia sẻ** để lấy link xem và dán vào sân.

Một máy tính có thể chạy nhiều OBS (mỗi sân một khoá phát) nếu máy đủ mạnh và mạng tải lên đủ
(khoảng 3–5 Mbps cho mỗi sân ở 720p).

## 4. Tự chạy HLS bằng MediaMTX (không bắt buộc, cho người rành mạng)

MediaMTX (https://github.com/bluenviron/mediamtx) là phần mềm mã nguồn mở, miễn phí, nhận luồng RTSP/RTMP từ
camera rồi phát lại thành HLS mà trình duyệt xem được.

1. Tải bản Windows/Linux của MediaMTX, giải nén, chạy `mediamtx`.
2. Trong `mediamtx.yml`, khai báo camera, ví dụ:
   ```yaml
   paths:
     san1:
       source: rtsp://user:matkhau@192.168.1.50:554/stream1
   ```
3. HLS sẽ có ở `http://<máy-chủ>:8888/san1/index.m3u8`.
4. **Bắt buộc có https và tên miền**: trang pickleup.vn chạy https nên chỉ phát được luồng https. Hãy đặt
   MediaMTX sau một tên miền có chứng chỉ (ví dụ Cloudflare Tunnel miễn phí, hoặc Caddy tự cấp chứng chỉ),
   để link cuối cùng là `https://camera.clb-cua-ban.vn/san1/index.m3u8`. Địa chỉ IP trần
   (vd. `https://113.1.2.3/…`) bị từ chối vì không có chứng chỉ hợp lệ.
5. Máy chủ phải cho phép trình duyệt từ pickleup.vn đọc luồng (CORS). MediaMTX mặc định đã cho phép
   (`hlsAllowOrigin: '*'`).

Khán giả dùng Chrome/Edge/Firefox/Android sẽ xem qua thư viện hls.js đặt sẵn trong site
(`assets/vendor/hls-1.7.5.light.min.js`, giấy phép Apache-2.0); iPhone/iPad (Safari) phát trực tiếp.

## 5. Dán link vào từng sân

1. Đăng nhập trang quản trị → chọn giải → mục **Sân thi đấu**.
2. Mỗi sân có ô **"Link camera / livestream"**. Dán link vào; dòng dưới ô báo ngay
   "✓ Link YouTube hợp lệ" hoặc lý do bị từ chối.
3. Bấm **Xem thử** để kiểm tra video ngay trong trang quản trị.
4. Bấm **Lưu link**. Trang khán giả đang mở tự cập nhật sau vài giây (nếu không thấy, tải lại trang).
5. Hết buổi: bấm **Gỡ camera** (hoặc xoá ô rồi Lưu) để sân không còn hiện video cũ.

Ai được sửa: những người đang được quyền sửa sân của giải (super admin, BTC của giải). Mỗi lần đổi link
đều được ghi vào nhật ký. Link chỉ hiện công khai khi giải đang ở chế độ công khai.

## 6. Giới hạn cần biết

- **Trình duyệt không xem trực tiếp được link RTSP** (`rtsp://…`) của camera IP. Phải chuyển qua YouTube Live
  (mục 3) hoặc MediaMTX (mục 4) trước.
- Video YouTube/Facebook thường **trễ 5–30 giây** so với thực tế, nên tỉ số trên trang có thể "đi trước" hình.
  HLS tự chạy trễ khoảng 3–10 giây.
- Video tự phát ở chế độ **tắt tiếng** (trình duyệt bắt buộc); người xem bấm vào loa để bật tiếng.
- Video Facebook ở chế độ riêng tư hoặc chỉ bạn bè sẽ không hiện cho khán giả.
- Mạng 4G ở sân yếu thì hình sẽ giật; nên dùng Wi‑Fi hoặc giảm chất lượng phát xuống 720p/480p.
