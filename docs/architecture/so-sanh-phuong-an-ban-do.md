# So sánh phương án hiển thị bản đồ trên Watch Fit 4

Nguồn của từng giới hạn: `docs/research/01-huawei-watch-fit-4.md`. Chưa phương án nào được chạy trên đồng hồ thật.

## 1. Ba phương án

| Phương án | Cách làm |
|---|---|
| 1. Truyền ảnh | Điện thoại vẽ bản đồ thành ảnh 408 × 480, gửi tệp qua Wear Engine, đồng hồ hiển thị bằng `<image>` |
| 2. Đồng hồ tự tải | Đồng hồ tải dữ liệu bản đồ qua HTTP và tự vẽ |
| 3. Vector theo ô | Điện thoại cắt hình học đường thành ô 400 m, gửi một lần; đồng hồ giữ ô trong bộ nhớ, vẽ bằng `<canvas>`; vị trí gửi riêng mỗi giây |

## 2. Đánh giá

| Tiêu chí | 1. Truyền ảnh | 2. Đồng hồ tự tải | 3. Vector theo ô |
|---|---|---|---|
| Triển khai trên Fit 4 | Chưa xác minh `<image>` hiển thị được tệp nhận lúc chạy. Không xoay được ảnh trên đồng hồ | Không khả thi: không có SDK bản đồ, chỉ có HTTP qua Huawei Health, bộ nhớ JS rất nhỏ | Dùng đúng tập lệnh canvas có trong tài liệu. Hai kho mẫu ghi canvas không ổn định trên máy thật |
| Độ trễ | Mỗi khung hình là một lần truyền tệp. Chưa đo | – | Vị trí là bản tin dưới 150 byte. Chưa đo |
| Tốc độ cập nhật | Phụ thuộc thông lượng Bluetooth. Xoay bản đồ theo hướng đi buộc gửi ảnh mới liên tục | – | Đồng hồ tự nội suy vị trí giữa hai bản tin, không cần dữ liệu mới để xoay và phóng |
| Dung lượng truyền | Một ảnh mỗi lần cập nhật | – | Hành trình mô phỏng 3,1 km: 39 kB trong 302 giây. Bản đồ thật dày hơn bản đồ mô phỏng |
| Pin | Điện thoại vẽ và nén ảnh liên tục, Bluetooth truyền liên tục | – | Điện thoại chỉ gửi số; đồng hồ vẽ lại canvas 2–4 lần mỗi giây. Chưa đo |
| Chất lượng hình | Cao nhất, giống bản đồ điện thoại | – | Đường, tuyến, mũi tên, tối đa 3 tên đường. Không có nhà, sông, công viên |
| Chi phí API | Tile bản đồ nền tính phí theo nhà cung cấp | – | Hình học đường lấy từ OpenStreetMap, miễn phí |
| Điều khoản dữ liệu | Chuyển ảnh bản đồ VIETMAP sang thiết bị khác: chưa đọc được điều khoản | – | ODbL cho phép sao chép, truyền, lưu tạm khi ghi nguồn |
| Mạng yếu | Cần mạng để tải tile cho từng khung | – | Ô đã gửi dùng lại được; chỉ cần mạng khi tới ô mới hoặc tính lại tuyến |

## 3. Quyết định

- Chọn phương án 3 làm phương án chính.
- Giữ chế độ chỉ dẫn tối giản (mũi tên, khoảng cách, tên đường) làm phương án dự phòng, chỉ dùng `<text>` và nét vẽ đơn giản.
- Phương án 1 chỉ thử khi canvas không dùng được trên máy thật.
- Loại phương án 2.

## 4. Rủi ro của phương án 3 phải kiểm tra bằng `watch-probe`

| Rủi ro | Cách kiểm tra | Hướng xử lý nếu không đạt |
|---|---|---|
| Canvas vẽ sai hoặc treo trên Fit 4 | Trang thử canvas: 200 đoạn thẳng, cung tròn, chữ có dấu | Chuyển sang phương án 1 hoặc chế độ tối giản |
| Vẽ lại chậm | Đo thời gian 10 lần vẽ lại | Giảm số đoạn mỗi ô, chỉ vẽ trục chính, giảm tần suất vẽ |
| Bộ nhớ JS không đủ cho 16 ô | Tăng dần số ô nhận cho tới khi lỗi | Giảm `MAX_TILES`, giảm kích thước ô, lọc bỏ ngõ |
| Bản tin đến chậm hoặc mất khi gửi 1 lần/giây | Bảng đo độ trễ trong ứng dụng Android | Giãn chu kỳ gửi; đồng hồ đã tự nội suy tới 1,5 giây |
| Màn hình tắt làm treo ứng dụng | Bộ đếm 1 Hz trong `watch-probe` | Gọi `setKeepScreenOn`; khi mở lại, đồng hồ gửi `SYNC_REQUEST` |
