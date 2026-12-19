# AGENTS.md – Ghi chú cho phiên làm việc sau

## Nguyên tắc

- Không ghi một API, giới hạn hay con số nào khi chưa có nguồn. Nguồn và mức xác minh nằm trong `docs/research/`.
- Không ghi "chạy được trên đồng hồ" khi chưa thử trên Watch Fit 4 thật. Kết quả thử ghi vào `docs/testing/bao-cao-kiem-thu.md`.
- `shared/` là mã tham chiếu. Sửa giao thức thì sửa `shared/` trước, cập nhật `docs/api/protocol.md`, chạy `npm test`, `npm run vectors`, `npm run sync:watch`, `npm run build:simulator`, rồi mới sửa bản Kotlin.
- Ứng dụng đồng hồ chỉ dùng thành phần, thuộc tính CSS và API có trong mã mẫu `Explore-In-HMOS` hoặc tài liệu ArkUI.Lite của OpenHarmony.
- Canvas trên đồng hồ: chỉ `fillRect`, `strokeRect`, `fillText`, `beginPath`, `moveTo`, `lineTo`, `closePath`, `stroke`, `arc`, `rect`, `fillStyle`, `strokeStyle`, `lineWidth`, `font`, `textAlign`.
- Không đưa API key, keystore lên Git.
- Tài liệu viết ngắn, cụ thể, mỗi gạch đầu dòng một ý.

## Quyết định đã chốt

| Ngày | Quyết định | Lý do |
|---|---|---|
| 2026-12-17 | Đồng hồ là ứng dụng Lite Wearable (HML, CSS, JS) | Mã mẫu Wear Engine cho Lite Wearable ghi hỗ trợ Fit 3/4 |
| 2026-12-17 | Bản đồ trên đồng hồ: vector theo ô 400 m, vẽ bằng canvas | `docs/architecture/so-sanh-phuong-an-ban-do.md` |
| 2026-12-17 | Khung tin 900 byte, JSON khóa ngắn chỉ gồm ASCII, chia khung có CRC-32 | Giới hạn bản tin 1 KB |
| 2026-12-17 | Hình học đường cho đồng hồ lấy từ OpenStreetMap, không lấy từ VIETMAP | Chưa đọc được điều khoản VIETMAP về chuyển tiếp dữ liệu |
| 2026-12-17 | Mã hướng rẽ dùng bộ hằng số GraphHopper | Phản hồi Route v4 cùng cấu trúc; phải đối chiếu phản hồi thật |
| 2026-12-17 | Ứng dụng Android không dùng Google Play Services | Chạy được trên mọi điện thoại Android |
| 2026-12-17 | Đồng hồ tự nội suy vị trí dọc tuyến giữa hai bản tin, tối đa 1,5 giây | Giảm phụ thuộc vào độ trễ Bluetooth |

## Việc tiếp theo

1. Đăng ký tài khoản Huawei Developer cá nhân, nộp đơn Wear Engine.
2. Dựng và cài `watch-probe` lên Fit 4; điền kết quả vào báo cáo kiểm thử.
3. Dựng APK (Android Studio hoặc GitHub Actions); chạy `:core:test` để xác nhận bản Kotlin trùng `test-vectors.json`.
4. Chạy màn hình thử nghiệm P1: Ping, gửi chữ, gửi GPS, gửi bản đồ mẫu; xuất CSV độ trễ.
5. Theo kết quả đo: chỉnh `DEFAULT_MAX_FRAME`, `MAX_TILES`, chu kỳ gửi, tần suất vẽ.
6. Đăng ký API key VIETMAP; gọi thử Route v4 xe máy; đối chiếu bảng mã `sign`.
7. P3: bản đồ nền, tìm kiếm, tính tuyến thật, giọng nói tiếng Việt, `OverpassRoads` thay `MockMapProvider`.

## Điểm chưa xác minh quan trọng

- Điều khoản sử dụng API của VIETMAP.
- DevEco Assistant trên điện thoại Android không phải Huawei.
- Fit 4 quốc tế tại Việt Nam có nhận HAP debug không.
- Bộ nhớ JS thật và tốc độ vẽ canvas trên Fit 4.
- Thông lượng, độ trễ Wear Engine; hành vi khi điện thoại khóa màn hình.
- Ứng dụng đồng hồ bản debug có dùng được Wear Engine không.
- Cách lấy và định dạng vân tay chứng chỉ mà hai ứng dụng khai cho nhau.
- `OverpassRoads.kt`: cú pháp truy vấn và bảng quy đổi loại đường viết theo hiểu biết chung, có đánh dấu `TODO(CẦN XÁC MINH)`.
- `VietmapApi.kt`: chỉ số điểm rẽ lấy từ `interval[0]`, suy từ cấu trúc GraphHopper.
- `WearEngineLink.kt`: `Receiver` dùng như interface; mã kết quả gửi 207 lấy từ nguồn cộng đồng; chưa khai quyền Bluetooth trong manifest.
- Bộ Gradle 9.3.1 + AGP 8.12.3 + Kotlin 2.0.21 chưa chạy lần nào với dự án này.
- Chữ tiếng Việt có dấu trong `<text>` và `fillText` trên đồng hồ; RegExp và `Array.sort` trong máy JS của đồng hồ.

## Chưa làm trong P1

- Đồng hồ chưa gửi `COMMAND`; chưa tự phát hiện mất kết nối khi đang ở màn hình chờ.
- Ứng dụng Android chưa có bản đồ nền, tìm kiếm thật, tính lại tuyến, bản tin `ARRIVAL`; màn hình hiện có là màn hình thử nghiệm kết nối.
- Mức phóng cấu hình trên điện thoại chưa được truyền xuống đồng hồ (giao thức v1 chưa có trường).

## Kiểm thử không cần thiết bị

- `npm test`, `node scripts/check-simulator.mjs`, `node watch-app/tools/check-page.mjs`.
- `KOTLINC=<thư mục kotlinc> android-app/tools/core-test-kotlinc.sh` khi máy không tải được kho Maven.
