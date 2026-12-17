# Dọn dữ liệu 2 giải tháng 10 còn "đang mở"

Tài liệu cho **chủ app / BTC**. Mọi bước dưới đây làm **bằng tay trên trang quản trị** sau khi
bản cập nhật của nhánh `agent/on-dinh-camera` đã được đưa lên site (xem mục cuối). Không có
script nào tự sửa dữ liệu thật. Mỗi thao tác đều hỏi xác nhận và được ghi vào **Nhật ký**.

## 1. Hiện trạng (đọc bằng `GET https://pickleup.vn/api/public/state`, ngày 17/12/2026)

| Giải (tên trên site) | Ngày | Trạng thái | Trận |
|---|---|---|---|
| XÉ TÚI MÙ – MLP CHỊ ĐẸP 20/10 | 11/10/2026 | Đang mở | 23 trận bảng xong, **1 trận "đang đá" Bảng D, tỉ số 2–2** (điểm cuối 11/10 lúc 18:36), 11 trận loại trực tiếp đã được tạo nhưng chưa đá |
| PICKLEUP TOUR BÌNH LỢI | 15/10/2026 | Đang mở | **2 trận "đang đá"** (Bảng D 1–0, Bảng A 0–0, từ 15/10), 22 trận chưa đá, chưa có loại trực tiếp |

Lưu ý khác với mô tả ban đầu của ticket: giải 11/10 **đã có sơ đồ loại trực tiếp** (Tứ kết Serie A
đã điền đội, Bán kết Serie B đã điền đội) dù trận Bảng D vẫn chưa xong. Xem cảnh báo ở bước 3.

Sau khi cập nhật, trang công khai **tự** hiện 2 giải này là **"Đã diễn ra"**, ẩn nút "Đăng ký tham gia",
và không còn tính 3 trận trên là LIVE (hiện "Tạm dừng · chưa có kết quả"). Dữ liệu chưa hề bị đổi.

## 2. Trước khi bấm gì: xác nhận kết quả thật ngoài sân

Với từng trận treo, hỏi trọng tài / hai đội / BTC hôm đó:
- Trận có đá xong không? Nếu có: **tỉ số từng set** là bao nhiêu (luật nội dung giải 11/10: 1 game chạm 27, không cần cách 2).
- Nếu trận không đá tiếp (bỏ về, hết giờ sân, mưa…): ghi lại lý do.

Chưa chắc thì **đừng nhập**. Giữ nguyên còn an toàn hơn nhập sai.

## 3. Xử lý "Trận treo"

1. Đăng nhập `https://pickleup.vn/admin.html` bằng tài khoản super admin hoặc BTC của giải.
2. Menu **Giải đấu**. Ngay đầu trang có khung **"Trận treo"**: liệt kê mọi trận "đang đá" mà
   6 giờ không có điểm mới, kèm giải, sân, tỉ số đang dừng, thời điểm điểm cuối.
3. Với từng trận:
   - **Nhập kết quả**: điền tỉ số từng set đã xác nhận, ghi lý do (VD "Trọng tài Nam xác nhận 27-20 qua điện thoại"),
     bấm *Lưu kết quả* rồi xác nhận. Hệ thống dùng đúng luật tính điểm như trọng tài chấm, sai luật sẽ báo lỗi và không lưu.
   - **Huỷ trận**: ghi lý do (VD "Đội X bỏ về, BTC xác nhận không đá tiếp"), bấm *Huỷ trận* rồi xác nhận.
     Tỉ số đang dừng vẫn giữ trong lịch sử; trận huỷ không tính vào BXH bảng.
4. Nhật ký ghi: người làm, thời gian, tỉ số trước/sau, và lý do (`STALE_RESULT` / `CANCEL_MATCH` "Huỷ trận treo: …").

**Cảnh báo riêng cho giải 11/10:** sơ đồ loại trực tiếp đã được tạo khi Bảng D còn 1 trận. Nếu nhập
kết quả trận Bảng D làm **đổi thứ hạng Bảng D**, các cặp Tứ kết đã điền có thể không còn đúng.
Chủ app cần quyết định:
- (a) Giữ sơ đồ như đã đá thực tế ngoài sân (nếu hôm đó BTC đã xếp cặp như vậy) → chỉ nhập/huỷ trận Bảng D cho đúng sự thật; hoặc
- (b) Nếu các trận loại trực tiếp **chưa từng đá**, có thể huỷ trận Bảng D (không ảnh hưởng thứ hạng) và để nguyên các trận loại trực tiếp ở trạng thái chưa đá.

Agent **không** tự chọn giữa (a) và (b) vì cần biết điều gì đã thực sự xảy ra ở sân hôm 11/10.

## 4. Có tạo loại trực tiếp cho giải 15/10 không?

Giải 15/10 còn 22 trận vòng bảng chưa đá → **không** tạo loại trực tiếp (hệ thống cũng chặn tạo khi bảng chưa xong).
Nếu giải đã đá ngoài sân nhưng không nhập điểm, chủ app có thể nhập từng trận trong **Nhập điểm** trước;
nếu không có kết quả thật thì cứ để "chưa đá" — khi kết thúc giải, các trận này giữ nguyên, không bị xoá.

## 5. Bấm "Kết thúc giải"

1. Menu **Giải đấu** → thẻ giải → nút **🏁 Kết thúc giải**.
2. Hộp xác nhận cho biết số trận đã xong / chưa đá. Bấm OK.
3. Nếu còn trận "đang đá", hệ thống từ chối và nhắc xử lý ở khung "Trận treo" trước (bước 3).
4. Giải chuyển sang **Đã kết thúc**, xuất hiện ở mục *Lịch sử giải*; nhật ký ghi `FINISH_TOURNAMENT`.
   Bấm lần hai sẽ báo "Giải đã kết thúc trước đó" (không ghi trùng).

## 6. Kiểm tra lại

- `https://pickleup.vn/tournament.html?id=<id giải>`: nhãn "ĐÃ KẾT THÚC", không có nút đăng ký.
- Trang chủ: bộ đếm "trận live" không còn tính các trận cũ.
- Admin → **Nhật ký**: thấy các dòng `CANCEL_MATCH` / `STALE_RESULT` / `FINISH_TOURNAMENT` kèm lý do.

## Đưa bản cập nhật lên (chủ app làm)

Thứ tự: review + merge nhánh → deploy Worker như thường lệ (GitHub Actions `cloudflare.yml`).
Phần "Trận treo"/"Kết thúc giải" **không cần migration mới** (dùng cột và bảng nhật ký sẵn có).
Migration camera (`0027_court_stream_url.sql`, xem `docs/CAMERA_LIVE.md`) phải được áp trước khi deploy Worker mới.
