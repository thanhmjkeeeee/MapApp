# Cài đặt lên điện thoại và đồng hồ

Các bước cho đồng hồ lấy từ nguồn cộng đồng, chưa thử trên Watch Fit 4 bản quốc tế tại Việt Nam. Nguồn từng bước: `docs/research/01-huawei-watch-fit-4.md`, mục 2, 3, 4.

## 1. Chuẩn bị tài khoản

| Việc | Cách làm | Thời gian chờ |
|---|---|---|
| Tài khoản Huawei Developer cá nhân | Đăng ký tại developer.huawei.com, xác minh danh tính bằng CCCD hoặc hộ chiếu và tài liệu ngân hàng có họ tên | 1–3 ngày làm việc |
| Quyền Wear Engine | Console → App Services → Wear Engine → Apply for Wear Engine; khai ứng dụng điện thoại `vn.fitmap.navigation`; nộp 2 tệp Excel theo mẫu cá nhân | 3–5 ngày tới 2 tuần |

Chưa xác minh: Việt Nam có trong danh sách quốc gia được xác minh cá nhân hay không; chi phí đăng ký.

## 2. Ứng dụng điện thoại

1. Cài Android Studio, JDK 17.
2. Điền `android-app/local.properties` theo `docs/guides/api-key.md`.
3. Chạy `./gradlew :core:test :app:assembleDebug` trong `android-app/`.
4. Cài `app/build/outputs/apk/debug/app-debug.apk` lên điện thoại.
5. Không có máy dựng: đẩy repository lên GitHub, workflow `.github/workflows/android.yml` dựng APK và đính kèm vào lần chạy.
6. Cài Huawei Health từ AppGallery hoặc mã QR trên trang Huawei, ghép đồng hồ.

## 3. Ứng dụng đồng hồ

1. Cài DevEco Studio 6.0.0, mở `watch-probe/` trước, sau đó `watch-app/`.
2. Tạo khóa `.p12` và tệp `.csr` trong DevEco Studio.
3. Trên AppGallery Connect: tạo chứng chỉ debug `.cer`, đăng ký UDID của đồng hồ, tạo profile debug `.p7b`.
4. Lấy UDID: ghép đồng hồ qua Huawei Health, mở ứng dụng HUAWEI DevEco Assistant trên điện thoại.
5. Khai báo khóa, chứng chỉ, profile trong Signing Configs; bỏ chọn tự tạo chữ ký.
6. Dựng HAP, chép tệp vào `/sdcard/haps/` trên điện thoại.
7. DevEco Assistant → Install watch app.

Chưa xác minh: DevEco Assistant chạy được trên điện thoại Android không phải Huawei hay không (hai nguồn mâu thuẫn); bản Fit 4 quốc tế tại Việt Nam có nhận HAP debug hay không.

## 4. Ghép hai ứng dụng

| Phía | Giá trị cần khai | Vị trí |
|---|---|---|
| Đồng hồ | Tên gói ứng dụng điện thoại, vân tay chứng chỉ ký APK | `watch-app/entry/src/main/js/MainAbility/common/constants.js` |
| Điện thoại | Tên gói ứng dụng đồng hồ, vân tay chứng chỉ ký HAP | `android-app/local.properties` |

## 5. Thứ tự kiểm tra trên máy thật

1. Cài `watch-probe`, ghi lại kết quả từng dòng vào `docs/testing/bao-cao-kiem-thu.md`, mục 3.
2. Mở màn hình thử nghiệm trong ứng dụng điện thoại: cấp quyền Wear Engine, tìm đồng hồ, Ping.
3. Gửi dòng chữ, gửi tọa độ GPS liên tục, gửi dữ liệu bản đồ mẫu; xuất CSV độ trễ.
4. Cài `watch-app`, chạy lại bước 3 với màn hình điện thoại tắt.
