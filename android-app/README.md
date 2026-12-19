# FitMap Navigation – ứng dụng Android (P1)

**Tình trạng biên dịch**

- Mô-đun `:app` CHƯA được biên dịch và CHƯA chạy trên thiết bị nào: môi trường viết mã không có Android SDK và không tải được thư viện từ kho Maven.
- Dự án CHƯA được dựng bằng Gradle lần nào (`./gradlew` chưa chạy).
- Mô-đun `:core` đã được biên dịch bằng trình biên dịch Kotlin 2.0.21 chạy trực tiếp (không qua Gradle) và chạy đủ 22 test trên JVM, gồm so khớp từng byte với `shared/protocol/test-vectors.json`.

## 1. Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `core/` | Thư viện Kotlin/JVM thuần, gói `vn.fitmap.core`: `geo`, `protocol`, `nav`, `sync`, `map`. Không phụ thuộc Android |
| `core/src/test/` | `ParityTest` (so với bản JS), `MapProviderTest` (dựng URL, phân tích phản hồi bằng lớp HTTP giả) |
| `app/` | Ứng dụng Android, gói `vn.fitmap.navigation`: `watch` (Wear Engine), `location` (GPS), `service` (dịch vụ tiền cảnh), `poc` (màn hình thử nghiệm P1), `settings` |
| `tools/` | Script chạy test `:core` bằng `kotlinc` khi máy không vào được kho Maven |

## 2. Yêu cầu

- JDK 17.
- Android SDK Platform 36 (Android Studio tự tải khi mở dự án).
- Điện thoại Android 8.0 trở lên, đã cài Huawei Health và đã ghép Watch Fit 4.
- Tài khoản Huawei Developer đã được duyệt Wear Engine cho gói `vn.fitmap.navigation` (xem `docs/research/01-huawei-watch-fit-4.md`, mục 4).
- Đồng hồ đã cài `watch-probe` hoặc `watch-app`.

## 3. Tệp `local.properties`

Sao chép `local.properties.example` thành `local.properties` rồi điền. Tệp này không đưa lên Git.

| Khóa | Ý nghĩa | Bắt buộc ở P1 |
|---|---|---|
| `sdk.dir` | Đường dẫn Android SDK | Có khi dựng trên máy cá nhân |
| `watch.pkgName` | `bundleName` của ứng dụng đồng hồ: `vn.fitmap.watch` hoặc `vn.fitmap.probe` | Có |
| `watch.fingerprint` | Vân tay chứng chỉ ký của ứng dụng đồng hồ | Có |
| `vietmap.apiKey` | Services key của VIETMAP | Không (màn hình P1 chưa gọi VIETMAP) |

Giá trị được đưa vào `BuildConfig` lúc dựng. Thiếu khóa thì nhận chuỗi rỗng, màn hình thử nghiệm hiện "Chưa khai báo watch.pkgName và watch.fingerprint".

## 4. Vân tay chứng chỉ

Hai phía phải khai tên gói và vân tay chứng chỉ ký của nhau.

**Vân tay của ứng dụng Android (khai trong ứng dụng đồng hồ, hằng số `PHONE_APP_FINGERPRINT`)**

- Lấy SHA-256 của chứng chỉ ký APK bằng một trong hai lệnh:
  - `./gradlew :app:signingReport`
  - `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`
- Định dạng chuỗi mà `wearengine.js` chấp nhận (có dấu `:` hay không, chữ hoa hay chữ thường): cần xác minh. Mã mẫu Huawei chỉ để trống hằng số này.
- APK dựng trên GitHub Actions ký bằng debug keystore tạo mới ở mỗi lần chạy nên vân tay đổi theo từng lần dựng. Khi thử với đồng hồ, dựng trên một máy cố định hoặc cấu hình keystore riêng.

**Vân tay của ứng dụng đồng hồ (khóa `watch.fingerprint`)**

- Mã mẫu `moveo-mobile` truyền cho `setPeerFingerPrint` một chuỗi dạng `<tên gói đồng hồ>_<chuỗi Base64>`.
- Cách lấy chuỗi này từ chứng chỉ ký HAP: cần xác minh (hai dự án tham chiếu không nêu).

## 5. Lệnh dựng

```
cd android-app
./gradlew :core:test            # test lõi, cần ../shared/protocol/test-vectors.json
./gradlew :app:assembleDebug    # APK: app/build/outputs/apk/debug/app-debug.apk
```

- GitHub Actions: `.github/workflows/android.yml` chạy hai lệnh trên và lưu APK (artifact `fitmap-navigation-debug-apk`).
- Máy không vào được kho Maven: `KOTLINC=/đường/dẫn/kotlinc tools/core-test-kotlinc.sh` (chỉ chạy `ParityTest`).

## 6. Chạy màn hình thử nghiệm P1

1. Mở ứng dụng. Mục "Kết nối đồng hồ" phải hiện Huawei Health "Đã cài".
2. Bấm "Cấp quyền Wear Engine", đồng ý trong Huawei Health.
3. Bấm "Tìm đồng hồ". Dòng "Đồng hồ" hiện tên máy và "đang kết nối".
4. Mở ứng dụng trên đồng hồ, bấm "Ping". Mã 202 = ứng dụng đồng hồ đang chạy, 201 = chưa mở, 200 = chưa cài (nguồn cộng đồng).
5. Bấm "Gửi dòng chữ": gửi `{"v":1,"t":"TX","m":"..."}`.
6. Bấm "Gửi dữ liệu bản đồ mẫu": gửi `NS` → `RD` → 9 bản tin `MD` của bản đồ mô phỏng, gốc tọa độ tại vị trí GPS gần nhất (chưa có GPS thì dùng gốc mặc định 21.0105, 105.8005).
7. Bấm "Gửi tọa độ GPS liên tục", cấp quyền vị trí và thông báo. Ứng dụng dựng một tuyến thẳng 5 km từ vị trí hiện tại, gửi `NS` → `RD` → `MD`, sau đó gửi `LU` theo chu kỳ đã chọn. Tắt màn hình điện thoại để thử gửi nền.
8. Đọc mục "Độ trễ và thông lượng", bấm "Xuất CSV". Tệp nằm trong `Android/data/vn.fitmap.navigation/files/`, tên `fitmap-do-tre-<ngày>-<giờ>.csv`.

Cột của tệp CSV: `time_ms`, `type`, `bytes`, `queue_ms`, `latency_ms`, `result_code`, `ok`.

| `result_code` | Ý nghĩa |
|---|---|
| 207 | Wear Engine báo gửi thành công (nguồn cộng đồng) |
| 206 | Wear Engine báo gửi thất bại (nguồn cộng đồng) |
| -1 | Hàng đợi của ứng dụng đầy (128 khung) |
| -2 | Không có đồng hồ đang kết nối |
| -3 | Tác vụ gửi của Wear Engine báo lỗi |
| -4 | Quá 8 giây không nhận `onSendResult` |

- `latency_ms`: từ lúc gọi `P2pClient.send` tới lúc nhận `SendCallback.onSendResult`.
- `queue_ms`: thời gian khung chờ trong hàng đợi của ứng dụng. Ứng dụng gửi lần lượt từng khung, khung sau chờ kết quả của khung trước.

## 7. Chưa xác minh

**Dựng**

- Bộ phiên bản lấy theo `moveo-mobile`: Gradle 9.3.1, AGP 8.12.3, Kotlin 2.0.21, Compose BOM 2024.09.00. Chưa dựng thử với plugin `org.jetbrains.kotlin.jvm` của `:core` trên Gradle 9.3.1.
- `kotlinx-coroutines-android 1.9.0` không có trong dự án tham chiếu.
- `gradle-wrapper.jar` sao chép từ `moveo-mobile`; workflow có bước đối chiếu checksum.

**Wear Engine**

- Mọi lời gọi Wear Engine viết theo hai dự án tham chiếu, chưa biên dịch với AAR thật.
- `Receiver` được dùng như một interface (`object : Receiver`). Mã Java tham chiếu viết `new Receiver() {...}`, không cho biết đó là interface hay lớp trừu tượng.
- Hai dự án tham chiếu không có API theo dõi trạng thái kết nối. Ứng dụng gọi lại `getBondedDevices` mỗi 5 giây khi bật "Tự kết nối lại", rồi hủy và đăng ký lại bộ nhận. Chi phí của cách này chưa đo.
- Gửi nhiều khung liên tiếp không chờ kết quả có được không: chưa thử, nên ứng dụng gửi lần lượt.
- Wear Engine có gửi được khi điện thoại tắt màn hình không: chưa thử. Ứng dụng không giữ wake lock riêng.
- Manifest của hai dự án tham chiếu không khai báo quyền Bluetooth hay "thiết bị lân cận"; README của `moveo-mobile` lại liệt kê hai quyền này. Ứng dụng này không khai báo: cần thử trên máy thật.
- Mã mẫu cũ `huaweicodelabs/WearEngine` khai `meta-data com.huawei.hms.client.appid` trong manifest, `moveo-mobile` thì không. Ứng dụng này không khai: cần xác minh.
- Mã 200/201/202 của Ping và 206/207 của gửi lấy từ nguồn cộng đồng.

**Android**

- Luồng quyền trên Android 13, 14 và việc khởi động dịch vụ tiền cảnh kiểu `location`: chưa chạy thử.
- Ứng dụng không xin `ACCESS_BACKGROUND_LOCATION`: dịch vụ tiền cảnh được khởi động khi ứng dụng đang mở. Máy Huawei, Xiaomi có thể cần tắt tối ưu pin cho ứng dụng (chưa thử).

**Bản đồ**

- `VietmapApi`: chưa gọi với key thật. Cấu trúc phản hồi lấy theo bảng trong `docs/research/02`. Bảng mã `sign` dùng hằng số GraphHopper. Điểm rẽ lấy tại phần tử đầu của `interval` (suy luận theo GraphHopper).
- `OverpassRoads`: cú pháp truy vấn Overpass QL, cách gửi POST, cấu trúc phản hồi và bảng quy đổi `highway` → lớp đường không có trong tài liệu nghiên cứu, chưa gọi thử. Xem các dòng `TODO(CẦN XÁC MINH)` đầu tệp.

## 8. Khác biệt so với bản JS và việc còn lại

- `Assembler`: phần đầu khung có chỉ số không phải số nguyên hoặc nằm ngoài `[0, n)` bị tính là lỗi phân tích (bản JS dùng `parseInt` nên nhận cả chuỗi như `3abc`).
- `WatchSync.turnAlertsEnabled`: thuộc tính thêm so với bản JS, mặc định `true` = hành vi bản JS. Thiết lập "Rung báo sắp rẽ" tắt thì không gửi `MU` có `al` = 1.
- Loại bản tin `TX` chỉ có trong màn hình thử nghiệm, không thuộc `docs/api/protocol.md`.
- Thiết lập "Mức thu phóng gợi ý" được lưu trên điện thoại nhưng chưa gửi sang đồng hồ: giao thức v1 chưa có trường cho giá trị này.
- P1 không tính lại tuyến khi lệch tuyến và không gửi `AR` khi tới cuối tuyến thử.
- `OverpassRoads` chỉ cache trong RAM và gọi mạng ngay trong `roadsInTile`: phải thêm bước tải trước trước khi nối vào `WatchSync`.
- Chưa có bản đồ nền, tìm kiếm, tính tuyến thật, giọng nói (P3).
