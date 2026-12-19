# Báo cáo kiểm thử

Ngày: 2026-12-17. Môi trường: máy Linux trên đám mây, Node 22, Java 21, Gradle 8.14.3, Chrome không giao diện. Không có Android SDK, DevEco Studio, điện thoại, đồng hồ.

## 1. Đã chạy

| Hạng mục | Lệnh | Kết quả |
|---|---|---|
| Test lõi dùng chung | `npm test` | 12/12 đạt |
| Kịch bản đầu-cuối trên trình mô phỏng | `node scripts/check-simulator.mjs` | 11/11 bước đạt, không lỗi trên trang |
| Ứng dụng đồng hồ với canvas giả | `node watch-app/tools/check-page.mjs` | 90/90 đạt |
| Lõi Kotlin | `android-app/tools/core-test-kotlinc.sh` | 22/22 đạt |

Nội dung test lõi: giải mã polyline, phép chiếu tọa độ, CRC-32, chia và ghép khung khi sai thứ tự, loại khung hỏng, bám tuyến, phát hiện lệch tuyến, đồng bộ đầu-cuối có mất và khôi phục kết nối, loại bản tin cũ.

Kịch bản trên trình mô phỏng (hành trình mô phỏng 3,1 km, xe máy):

| Bước | Kết quả |
|---|---|
| Đồng hồ vào màn hình chờ sau khi kết nối | Đạt |
| Tìm "lang ha", chọn điểm đến, mở màn hình lập kế hoạch | Đạt |
| Bắt đầu, đồng hồ nhận tuyến và ít nhất 4 ô bản đồ | Đạt |
| Đi sai đường, đồng hồ báo đang tính lại, nhận tuyến mới | Đạt |
| Mất Bluetooth, đồng hồ báo mất kết nối sau 5 giây | Đạt |
| Kết nối lại, đồng bộ lại toàn bộ | Đạt |
| Mất GPS, đồng hồ báo đang định vị; có lại GPS | Đạt |
| Chạm đồng hồ, chuyển chế độ chỉ dẫn tối giản | Đạt |
| Đến nơi trên cả hai thiết bị | Đạt |
| Tổng dữ liệu | 354 khung, 39,0 kB trong 302 giây mô phỏng; 0 lỗi CRC |

Ảnh chụp từng bước: `docs/testing/screenshots/`.

Số liệu trên dùng bản đồ mô phỏng và kênh truyền giả định (trễ 180 ms, 3 kB/s). Không dùng để kết luận về thiết bị thật.

## 2. Ứng dụng đồng hồ với canvas giả

Logic trang của `watch-app` chạy trong Node với các mô-đun `@system.*` giả và một canvas giả báo lỗi khi gặp lệnh ngoài danh sách cho phép. Đầu vào là các khung trong `test-vectors.json`.

| Nội dung | Kết quả |
|---|---|
| Số phép kiểm | 90/90 đạt |
| Màn hình đã qua | Chưa kết nối → Chờ → Đang định vị → Đang dẫn đường → Mất kết nối → Đang tính lại → Đã đến → Kết thúc → Chờ |
| Lệnh canvas | 10.955 lệnh, không lệnh nào ngoài danh sách cho phép |
| Tải vẽ | 113 khung hình bản đồ, 2,88 khung/giây, khoảng 95 lệnh mỗi khung |
| Chế độ chỉ dẫn tối giản | Không phát sinh lệnh vẽ bản đồ |

Phép kiểm này không thay cho việc dựng bằng DevEco Studio và chạy trên đồng hồ.

## 2a. Lõi Kotlin

Mô-đun `android-app/core` được biên dịch bằng `kotlinc` 2.0.21 và chạy bằng `android-app/tools/core-test-kotlinc.sh` (bộ chạy test tối giản thay JUnit vì không tải được JUnit).

| Nội dung | Kết quả |
|---|---|
| Biên dịch `:core` | Không lỗi |
| Test đối chiếu với `test-vectors.json` và test nhà cung cấp bản đồ | 22/22 đạt |
| Khung do `WatchSync` (Kotlin) phát ra | Trùng từng byte với bản JavaScript |

Mô-đun `:app` (Compose, Wear Engine SDK) chưa biên dịch được: không có Android SDK và kho Maven. Gradle chưa chạy lần nào với dự án này.

## 3. Chưa chạy – cần thiết bị thật

| Hạng mục | Công cụ | Kết quả |
|---|---|---|
| Dựng APK | Android Studio hoặc GitHub Actions | Chưa chạy |
| Test Kotlin qua Gradle | `./gradlew :core:test` | Chưa chạy (đã chạy bằng kotlinc, mục 2a) |
| Dựng HAP | DevEco Studio | Chưa chạy |
| Cài HAP lên Fit 4 quốc tế | DevEco Assistant | Chưa chạy |
| Canvas: 200 đoạn thẳng, cung tròn, chữ có dấu | `watch-probe` | Chưa chạy |
| Thời gian vẽ lại canvas | `watch-probe` | Chưa chạy |
| Rung, giữ sáng màn hình, bộ hẹn giờ khi tắt màn hình | `watch-probe` | Chưa chạy |
| Ping, gửi dòng chữ, gửi tọa độ GPS | Màn hình thử nghiệm Android | Chưa chạy |
| Độ trễ và tỉ lệ mất khi gửi 1 lần/giây | Xuất CSV | Chưa chạy |
| Gửi khi điện thoại khóa màn hình | Foreground Service | Chưa chạy |
| Số ô bản đồ tối đa đồng hồ giữ được | `watch-app` | Chưa chạy |
| Hành trình dài, mức dùng pin | Đi thực tế | Chưa chạy |
