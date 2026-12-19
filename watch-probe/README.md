# FitMap Probe – Hello World và kiểm tra năng lực Watch Fit 4

Ứng dụng Lite Wearable một trang (`bundleName` `vn.fitmap.probe`) dùng ở giai đoạn P0: xác nhận cài được ứng dụng tự phát triển lên Watch Fit 4 và đo các điểm ghi "Chưa xác minh được" trong `docs/research/01-huawei-watch-fit-4.md`.

**Mã trong thư mục này chưa được dựng bằng DevEco Studio và chưa chạy trên đồng hồ hay trình giả lập nào.** Logic JS của trang đã chạy bằng Node với mô-đun hệ thống giả: `node watch-app/tools/check-page.mjs`.

## 1. Thành phần

| Đường dẫn | Nội dung |
|---|---|
| `build-profile.json5`, `hvigorfile.ts`, `oh-package.json5`, `hvigor/`, `entry/*.json5`, `entry/hvigorfile.ts` | Cấu hình dựng, chép từ dự án mẫu `sportwatch-moveo` |
| `entry/src/main/config.json` | `bundleName`, `deviceType` `liteWearable`, quyền rung, khai báo ứng dụng điện thoại |
| `entry/src/main/js/MainAbility/pages/index/` | Trang duy nhất: `index.hml`, `index.css`, `index.js` |
| `entry/src/main/js/MainAbility/common/constants.js` | Tên gói và vân tay ứng dụng điện thoại |
| `entry/src/main/js/MainAbility/wearengine/wearengine.js` | Thư viện Wear Engine cho Lite Wearable, chép nguyên văn từ `sportwatch-moveo` (Apache 2.0) |

## 2. Cách dùng trên đồng hồ

1. Mở ứng dụng: màn 1 hiện "FitMap", giờ hiện tại và dòng "Chạm để chạy kiểm tra". Hiện đúng ba dòng này là đạt bước Hello World.
2. Chạm: màn 2 chạy các phép thử và in 10 dòng kết quả. Chạm lần nữa để chạy lại.
3. Vuốt sang phải: thoát.

| Dòng | Ví dụ | Ý nghĩa |
|---|---|---|
| 1 | `Màn hình: 408x480 rect api 9` | `windowWidth` × `windowHeight`, `screenShape`, `apiVersion` từ `@system.device` `getInfo` |
| 2 | `Vẽ x10: liền 120, hẹn 900 ms` | Thời gian 10 lần vẽ liền nhau; thời gian 10 lần vẽ theo bộ hẹn giờ 50 ms (lý tưởng 500 ms). Mỗi lần vẽ: 200 đoạn thẳng, 1 cung tròn, chữ "Đường Láng" |
| 3 | `fill không, chữ canvas có` | Gọi thử `ctx.fill()`; `fillText` có chạy không |
| 4 | `clear- rotate- transl- image-` | Context có hàm `clearRect`, `rotate`, `translate`, `drawImage` không (`+` có, `-` không) |
| 5 | `Rung: ok` | Kết quả `@system.vibrator` `vibrate`; đồng thời cảm nhận rung trên cổ tay |
| 6 | `Giữ sáng: ok` | Kết quả `@system.brightness` `setKeepScreenOn(true)` |
| 7 | `Nhịp 120/121 s, hở 1012 ms` | Số nhịp của `setInterval` 1 giây / số giây từ lúc mở; khoảng hở lớn nhất giữa hai nhịp |
| 8 | `WE: đăng ký ok, nhận 3, 84 B` | Kết quả `registerReceiver`; số bản tin và số ký tự đã nhận qua Wear Engine |
| 9 | `Cuối: {"v":1,"t":"TX","m":"hel` | 24 ký tự đầu của bản tin nhận gần nhất |
| 10 | `JS: json1 regex1 sort1 forin1` | `JSON.parse`, biểu thức chính quy, `Array.sort` có hàm so sánh, `for…in` (1 đạt, 0 lỗi) |

Vùng canvas phía trên phải hiện: 20 đường gấp khúc màu xám, một vòng tròn xanh, chữ "Đường Láng" màu trắng, và một tam giác cam nếu `fill()` chạy được.

## 3. Điểm cần ghi lại sau khi thử

- Cài: điện thoại dùng để cài, nguồn tải DevEco Assistant, mã lỗi cài đặt nếu có, giá trị `compatibleSdkVersion` đã dùng.
- Chữ tiếng Việt có dấu hiển thị đúng trong các dòng chữ và trong canvas.
- Dòng 1 đến dòng 6 và dòng 10: chép nguyên văn.
- Bộ hẹn giờ: để màn hình tự tắt hoặc che màn hình 30 giây rồi mở lại, đọc dòng 7. Khoảng hở lớn hơn 1 giây nhiều = bộ hẹn giờ bị treo khi màn hình tắt. Thử ở màn 1 (chưa gọi giữ sáng) và ở màn 2 (đã gọi giữ sáng).
- Giữ sáng: ở màn 2, không chạm, đo thời gian đến khi màn hình tắt.
- Wear Engine: thay `PHONE_APP_FINGERPRINT` trong `common/constants.js` và `supportLists` trong `config.json`, gửi bản tin từ ứng dụng Android (ví dụ `{"v":1,"t":"TX","m":"hello"}`), đọc dòng 8 và 9. Gửi bản tin 900 byte để kiểm tra số ký tự nhận đủ. Thử cả khi màn hình đồng hồ đã tắt.

## 4. Dựng và cài

Giống `watch-app/README.md`, mục 2, 4, 5 và 6; tên gói khi tạo profile debug là `vn.fitmap.probe`.
