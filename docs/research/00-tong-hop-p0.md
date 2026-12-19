# Tổng hợp P0 – Tính khả thi, giới hạn kỹ thuật, chi phí

Chi tiết và nguồn: `01-huawei-watch-fit-4.md`, `02-vietmap-va-phuong-an-ban-do.md`. Mức xác minh ghi trong ngoặc.

## 1. Trả lời các câu hỏi xác minh

| Câu hỏi | Kết luận |
|---|---|
| Fit 4 hỗ trợ SDK, API nào | Lite Wearable: HML, CSS, JS, mô hình FA, `deviceType: liteWearable`; Wear Engine qua `@system.wearengine` (mã mẫu chính thức, cập nhật 2026-11) |
| Cài ứng dụng tự phát triển lên Fit 4 quốc tế tại Việt Nam | Ký thủ công, dựng HAP, cài bằng DevEco Assistant qua Huawei Health (nguồn cộng đồng). Chưa xác minh với bản quốc tế tại Việt Nam |
| Tài khoản Huawei Developer cá nhân | Đăng ký được, phải xác minh danh tính, 1–3 ngày (nguồn cộng đồng). Việt Nam và chi phí: chưa xác minh được |
| Đăng ký Wear Engine | Cá nhân nộp đơn được, phải chờ duyệt, 3–5 ngày tới 2 tuần (nguồn cộng đồng) |
| Chạy nền trên đồng hồ | Không có. Tắt màn hình thì bộ hẹn giờ bị treo (tài liệu OpenHarmony) |
| Canvas, SVG, Bitmap, Polyline | Canvas: đường thẳng, cung tròn, hình chữ nhật, chữ; không có `fill`, `rotate`, `drawImage` (tài liệu OpenHarmony). Không có SVG. Ảnh PNG, JPG, BMP |
| Giới hạn dung lượng, bộ nhớ, Bluetooth | Bản tin ≤ 1 KB, tệp xuống đồng hồ ≤ 100 MB, HAP ≤ 20 MB, bộ nhớ JS khoảng 48 KB (nguồn cộng đồng). Thông lượng và độ trễ Bluetooth: chưa có số liệu |
| Nhận dữ liệu khi điện thoại tắt màn hình | Chưa xác minh được. Thiết kế dùng Foreground Service |
| Rung trên đồng hồ | Có `@system.vibrator` (tài liệu OpenHarmony). Chưa thử trên Fit 4 |
| Điện thoại Android không phải Huawei | Wear Engine hỗ trợ Android khi có Huawei Health (tài liệu chính thức ghi nền tảng Android; phạm vi phiên bản từ nguồn cộng đồng) |
| Điều khoản VIETMAP về lưu tạm, truyền sang đồng hồ | Không tìm thấy bản điều khoản sử dụng API. Chưa xác minh được |
| Chi phí VIETMAP | 60.000 transaction miễn phí khi đăng ký; Trial 500 lượt/ngày mỗi API; trả phí từ 50 VNĐ/transaction (tài liệu chính thức) |

## 2. Kết luận khả thi

- Bản đồ trên Fit 4 có cơ sở khả thi: một ứng dụng thương mại công bố có trang bản đồ trực tiếp trên Fit 4, và Huawei có giải pháp Travel đồng bộ dẫn đường qua Wear Engine cho Lite Wearable.
- Chưa có bằng chứng thực nghiệm của chính dự án. Ba điểm quyết định phải thử trên máy thật: canvas có ổn định không, bộ nhớ JS chứa được bao nhiêu ô bản đồ, Wear Engine chịu được 1 bản tin mỗi giây không.
- Đường cài đặt lên bản quốc tế tại Việt Nam là rủi ro lớn nhất về thủ tục: phụ thuộc tài khoản nhà phát triển, duyệt Wear Engine và DevEco Assistant.

## 3. Giới hạn kỹ thuật ảnh hưởng tới thiết kế

| Giới hạn | Hệ quả trong thiết kế |
|---|---|
| Bản tin ≤ 1 KB | Khung 900 byte, chia khung có CRC |
| Canvas không có `fill`, `rotate` | Mũi tên vị trí vẽ bằng nét; phép xoay bản đồ tính cho từng điểm |
| Không có SVG | Biểu tượng hướng rẽ vẽ bằng nét trên canvas |
| Bộ nhớ JS nhỏ | Giới hạn 16 ô, bỏ ô xa nhất; phải đo lại và có thể giảm |
| Không chạy nền | Giữ sáng màn hình khi dẫn đường; khi mở lại gửi `SYNC_REQUEST` |
| Không lấy được log trên đồng hồ thật | `watch-probe` in kết quả ra màn hình |
| Đồng hồ không có mạng riêng | Điện thoại chuẩn bị toàn bộ dữ liệu |

## 4. Chi phí vận hành cho một người dùng

| Khoản | Chi phí |
|---|---|
| Tìm kiếm, tính tuyến VIETMAP | 0 đồng trong hạn mức miễn phí. Mỗi hành trình dùng 1 lượt Route, thêm 1 lượt cho mỗi lần lệch tuyến, vài lượt Autocomplete và Place |
| Hình học đường cho đồng hồ | 0 đồng (OpenStreetMap) |
| Bản đồ nền điện thoại | VIETMAP: 25 tile = 1 transaction. OpenFreeMap: 0 đồng |
| Tài khoản Huawei Developer, Wear Engine | Chưa xác minh được |
| Máy chủ | Không có. Ứng dụng không gọi model AI và không cần backend khi dùng cá nhân |

Ước tính theo giả định mức dùng nằm trong `02-vietmap-va-phuong-an-ban-do.md`, mục "Chi phí vận hành ước tính".
