# Nghiên cứu 01 – Huawei Watch Fit 4 (bản thường, quốc tế) cho FitMap Navigation

Ngày tra cứu: 2026-12-17.

## Phạm vi nguồn đã đọc được

- Đọc được: trang thông số và trang hỗ trợ của Huawei (consumer.huawei.com), codelab Wear Engine của Huawei, tài liệu OpenHarmony cho khung ArkUI.Lite (bản gốc của bộ API lite wearable), mã mẫu `huaweicodelabs/WearEngine`, các kho mẫu `Explore-In-HMOS`, bài viết dev.to / Medium / Qiita, trang Google Play và trang nhà phát triển Mobiteka.
- Không đọc được: toàn bộ trang tài liệu trên `developer.huawei.com/consumer/en/doc/...`, `device.harmonyos.com` và diễn đàn `forums.developer.huawei.com`. Các trang này dựng nội dung bằng JavaScript, công cụ tải trang chỉ trả về phần khung. Danh sách ở mục cuối.
- Hệ quả: mọi kết luận ghi `Tài liệu chính thức` bên dưới lấy từ consumer.huawei.com, codelab Huawei hoặc tài liệu OpenHarmony, không lấy từ bộ "lite-wearable-guides/references" của Huawei.

## Kết luận chính

- Watch Fit 4 cài được ứng dụng bên thứ ba qua Huawei Health → AppGallery (Tài liệu chính thức). Ứng dụng thương mại "Navigation Companion - G Maps" của Mobiteka công bố hỗ trợ "HUAWEI FIT4", có trang bản đồ cập nhật trực tiếp trên đồng hồ (Nguồn cộng đồng).
- Fit 4 thuộc nhóm Lite Wearable: ứng dụng viết bằng HML/CSS/JS, mô hình FA, `deviceType: liteWearable` (Nguồn cộng đồng). Chưa đọc được danh sách thiết bị chính thức của Huawei.
- Cài bản tự phát triển: ký thủ công (keystore, chứng chỉ debug, đăng ký UDID, profile debug) → dựng HAP → chép vào `/sdcard/haps/` trên điện thoại → cài bằng ứng dụng HUAWEI DevEco Assistant qua Huawei Health. Đồng hồ không nối trực tiếp với DevEco Studio, không lấy được log trên máy thật (Nguồn cộng đồng).
- Điện thoại dùng để cài HAP: hai nguồn cộng đồng mâu thuẫn (một nguồn yêu cầu điện thoại Huawei dưới HarmonyOS 5, một nguồn dùng điện thoại Android bất kỳ). Phải thử trên máy thật.
- Wear Engine: nhà phát triển cá nhân nộp đơn được, phải được duyệt trước khi dùng (Nguồn cộng đồng). Phía Android dùng `HiWear`, `P2pClient`, `Permission.DEVICE_MANAGER` (Tài liệu chính thức – codelab).
- Giới hạn P2P: tin nhắn ≤ 1 KB, tệp điện thoại → đồng hồ ≤ 100 MB, tệp đồng hồ → điện thoại ≤ 4 MB (Nguồn cộng đồng). Tần suất gửi, thông lượng, độ trễ: chưa xác minh được.
- `<canvas>` trên khung lite có: `fillRect`, `strokeRect`, `fillText`, `beginPath`, `moveTo`, `lineTo`, `closePath`, `arc`, `rect`, `stroke`, cùng `fillStyle`, `strokeStyle`, `lineWidth`, `font`, `textAlign`. Tài liệu không liệt kê `fill`, `clearRect`, `rotate`, `translate`, `drawImage` (Tài liệu chính thức – OpenHarmony). Hai kho mẫu ghi canvas chạy không ổn định trên đồng hồ thật (Nguồn cộng đồng).
- Không có chạy nền: trang nhận `onHide` khi tắt màn hình, bộ hẹn giờ bị treo. `brightness.setKeepScreenOn` chỉ chặn tự tắt màn hình do hết thời gian chờ, không chặn tắt do người dùng che màn hình (Tài liệu chính thức – OpenHarmony).
- Độ phân giải trong SDK cho Fit 3/4: 408 × 480 (rộng × cao), màn hình chữ nhật (Nguồn cộng đồng). Thông số Huawei: 1,82", 480 × 408 (Tài liệu chính thức).
- Trang "lite-wearable-travel-solution" đã đọc được bằng trình duyệt, xem mục "Bổ sung từ phiên chính".

## 1. Hệ điều hành, mô hình ứng dụng, công cụ, độ phân giải

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Thông số màn hình Fit 4 | AMOLED 1,82", 480 × 408, 347 PPI | Tài liệu chính thức | https://consumer.huawei.com/sg/wearables/watch-fit4/specs/ |
| Điện thoại tương thích | Android 8.0 trở lên, iOS 13.0 trở lên | Tài liệu chính thức | https://consumer.huawei.com/sg/wearables/watch-fit4/specs/ |
| Kết nối và cảm biến | Bluetooth 5.2 (BR + BLE); GNSS L1 + L5; gia tốc, con quay, từ kế, khí áp, nhịp tim quang học. Trang thông số không ghi Wi-Fi | Tài liệu chính thức | https://consumer.huawei.com/sg/wearables/watch-fit4/specs/ |
| Tên và phiên bản hệ điều hành | Trang thông số không ghi. Trang tương thích bản Trung Quốc nhắc "đồng hồ HarmonyOS 6.0 trở lên" cho tính năng nhạc; huaweicentral đưa tin dòng Fit 4 nhận gói HarmonyOS 6.1 (không tách bản thường/Pro, không ghi số bản dựng) | Nguồn cộng đồng | https://www.huaweicentral.com/huawei-watch-fit-4-series-gets-harmonyos-6-1-feature-pack/amp/ |
| Hỗ trợ ứng dụng bên thứ ba | Có. Fit 4 nằm trong danh sách đồng hồ cài ứng dụng qua Huawei Health → màn hình chi tiết thiết bị → AppGallery | Tài liệu chính thức | https://consumer.huawei.com/uk/support/content/en-gb16066729 |
| AppGallery khi ghép với điện thoại Android | Bảng tương thích Fit 4 / Fit 4 Pro (bản Trung Quốc) ghi "应用市场" được hỗ trợ với Android 9.0 trở lên | Tài liệu chính thức | https://consumer.huawei.com/cn/support/content/zh-cn16047922/ |
| Fit 4 thuộc nhóm Lite Wearable | Các kho mẫu lite wearable ghi thiết bị hỗ trợ "Huawei Sport (Lite) Fit 3/4"; bài của nhân viên Huawei Japan xếp dòng WATCH FIT vào Lite Wearable (chỉ viết bằng JS). Không nguồn nào trong hai nguồn này nêu riêng bản Fit 4 thường | Nguồn cộng đồng | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| Fit 4 trong danh sách thiết bị Lite Wearable chính thức của Huawei | Chưa xác minh được (trang tài liệu Huawei không đọc được) | Chưa xác minh được | https://developer.huawei.com/consumer/en/multidevice/wearables/get-started/ |
| Mô hình ứng dụng lite wearable | Chỉ mô hình FA: `config.json`, `app.js`, mỗi trang gồm `.hml` + `.css` + `.js`; không chạy ArkTS / Stage | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/Readme-EN.md |
| Cú pháp JS | Chỉ một tập con ES6 (let/const, arrow function, class, destructuring, for-of, template string…) | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-framework-syntax-js.md |
| DevEco Studio | Mẫu chạy với DevEco Studio 5.1.0 đến 6.1.1; tạo dự án bằng mẫu "[Lite]Empty Ability", loại thiết bị Lite Wearable | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| SDK / API level trong mẫu | `build-profile.json5`: `compatibleSdkVersion` "4.0.0(10)" hoặc "5.0.0(12)", `targetSdkVersion` "5.1.0(18)", `runtimeOS` HarmonyOS; module `apiType: "faMode"`; `config.json`: `deviceType: ["liteWearable"]` | Nguồn cộng đồng | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| Giá trị `compatibleSdkVersion` bắt buộc | Một hướng dẫn cộng đồng ghi lỗi cài đặt 47 khi giá trị quá cao và khuyên đặt 3; các kho mẫu lại dùng 4.0.0(10) / 5.0.0(12). Mâu thuẫn, chưa có kết luận cho Fit 4 | Chưa xác minh được | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| Độ phân giải dùng trong SDK | Đồng hồ vuông FIT 3/4/5 và D2: 408 × 480; FIT 2: 336 × 480; đồng hồ tròn: 454 / 466. Kích thước trong media query tính theo điểm ảnh vật lý | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/sportwatch-how-to-implement-adaptive-layout |
| Phân biệt màn hình vuông / tròn | CSS: đặc tính media `round-screen` (`true` = tròn, `false` = không tròn). Lúc chạy: `@system.device` `getInfo` trả `screenShape` (`rect` / `circle`), `windowWidth`, `windowHeight` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-components-common-mediaquery.md |
| Hồ sơ thiết bị Fit 4 trong trình giả lập DevEco | Chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/deveco-studio/ |

## 2. Cài ứng dụng tự phát triển lên Fit 4 quốc tế tại Việt Nam

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Kết nối đồng hồ với DevEco Studio | Không có. Đồng hồ thể thao dòng GT / FIT không có gỡ lỗi qua Wi-Fi, không ký tự động được | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| Ký ứng dụng | Thủ công: tạo `.p12` + `.csr` trong DevEco Studio → tạo chứng chỉ debug `.cer` trên AppGallery Connect → đăng ký thiết bị bằng UDID → tạo profile debug `.p7b` → khai báo trong Signing Configs, bỏ chọn "Automatically generate signature" | Nguồn cộng đồng | https://qiita.com/Rei_2020/items/532305a0b802aa89a4bf |
| Lấy UDID đồng hồ | Ghép đồng hồ qua Huawei Health, mở DevEco Assistant, ứng dụng hiện model và UDID | Nguồn cộng đồng | https://github.com/mariusbalanuca/harmonyOs-litewearable-qrcode |
| Giới hạn chữ ký | Tối đa 10 UDID cho một chữ ký; thiếu UDID hoặc chứng chỉ hết hạn gây lỗi cài đặt 31 | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| Đường cài HAP | Dựng HAP (thư mục `build/outputs/hap`) → chép vào `/sdcard/haps/` trên điện thoại → DevEco Assistant → "Install watch app" | Nguồn cộng đồng | https://dev.to/harmonyos/how-to-test-the-app-on-lite-wearable-watches-d9e |
| Nơi tải DevEco Assistant | Nguồn A: AppGallery, phải đổi vùng AppGallery sang Trung Quốc rồi tìm "DevEco". Nguồn B: tải từ một kho GitCode | Nguồn cộng đồng | https://qiita.com/Rei_2020/items/532305a0b802aa89a4bf |
| Điện thoại dùng để cài | Nguồn A (Qiita, Huawei Japan): điện thoại Android có Huawei Health và AppGallery. Nguồn B (hmos-user-guides): điện thoại Huawei chạy hệ thống thấp hơn HarmonyOS 5. Mâu thuẫn | Chưa xác minh được | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| Gỡ lỗi trên máy thật | Cài và chạy được HAP nhưng không lấy được log, không gỡ lỗi được; log chỉ có trên trình giả lập | Nguồn cộng đồng | https://github.com/Rei2020GitHub/LiteWearableMapDemo |
| Nguồn Huawei Health cho Android hãng khác | Trang Huawei liệt kê: mã QR, AppGallery, Galaxy Store, App Store. Không liệt kê Google Play | Tài liệu chính thức | https://consumer.huawei.com/en/mobileservices/health/ |
| HMS Core có bắt buộc cho Huawei Health hiện nay | Chưa xác minh được (bài báo năm 2020 ghi Huawei Health khi đó cần HMS 4.0.0 trở lên từ AppGallery) | Chưa xác minh được | https://www.notebookcheck.net/Huawei-wearables-will-no-longer-work-unless-you-download-HMS-via-the-AppGallery-instead-of-the-Google-Play-Store-and-people-aren-t-happy-about-it.464901.0.html |
| Phát hành qua AppGallery | Ký bằng chứng chỉ + profile release, tải gói `.app` lên AppGallery Connect, chọn loại thiết bị đồng hồ thể thao, chọn quốc gia phát hành, chờ duyệt | Nguồn cộng đồng | https://dev.to/harmonyos/how-to-release-lite-wearable-app-on-app-gallery-3dl2 |
| Thử nghiệm mở (open testing) trên AppGallery Connect cho lite wearable | Chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/agc-harmonyapp-debugharmonyapp |
| Hạn chế theo vùng với Fit 4 quốc tế tại Việt Nam (cài HAP debug, AppGallery trên đồng hồ) | Chưa xác minh được | Chưa xác minh được | https://consumer.huawei.com/uk/support/content/en-gb16066729 |

## 3. Tài khoản Huawei Developer cá nhân

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Loại tài khoản | Hai loại: Individual và Enterprise (Enterprise cần số DUNS hoặc giấy phép kinh doanh) | Nguồn cộng đồng | https://qiita.com/Rei_2020/items/532305a0b802aa89a4bf |
| Xác minh danh tính cá nhân | Nộp một cặp giấy tờ: CMND/CCCD hoặc hộ chiếu + tài liệu ngân hàng có họ tên; tên nhập bằng chữ Latin. Bài hướng dẫn viết năm 2021 | Nguồn cộng đồng | https://support.mobiroller.com/en/?p=8247 |
| Thời gian duyệt | 1–2 ngày làm việc (nguồn 2021); nguồn khác ghi 1–3 ngày làm việc | Nguồn cộng đồng | https://dev.to/xhunmon/complete-guide-to-developer-qualification-and-account-registration-170g |
| Có cần tài khoản để ký HAP debug | Có: chứng chỉ và profile debug tạo trên AppGallery Connect, cần danh tính đã xác minh | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-index/blob/main/docs/GETTING_STARTED.md |
| Việt Nam có trong danh sách quốc gia được xác minh cá nhân | Chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/start/10104 |
| Chi phí đăng ký | Chưa xác minh được (nguồn 2021 chỉ ghi không trừ tiền từ tài khoản ngân hàng khi xác minh) | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/start/10104 |

## 4. Điều kiện đăng ký và sử dụng Wear Engine

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Điều kiện chung | Đăng ký làm nhà phát triển Huawei, ký thoả thuận, chấp nhận điều kiện API rồi nộp đơn xin dịch vụ | Tài liệu chính thức | https://developer.huawei.com/consumer/en/hms/huawei-wearengine |
| Cá nhân có nộp đơn được không | Có. Cá nhân và doanh nghiệp đều nộp đơn; bộ biểu mẫu khác nhau | Nguồn cộng đồng | https://medium.com/huawei-developers/what-is-huawei-wear-engine-how-to-apply-for-huawei-wear-engine-c039a3b02d6d |
| Quy trình | Console → App Services → Wear Engine → "Apply for Wear Engine" → khai ứng dụng điện thoại → tải lên 2 tệp Excel (mô tả quyền dữ liệu và mục đích dùng; mô tả đường cấp quyền của người dùng) → chờ duyệt | Nguồn cộng đồng | https://medium.com/huawei-developers/what-is-huawei-wear-engine-how-to-apply-for-huawei-wear-engine-c039a3b02d6d |
| Phạm vi quyền cho cá nhân | Biểu mẫu cá nhân chỉ có nhóm quyền dữ liệu số 1 và 2; nhóm 3–5 chỉ có ở biểu mẫu doanh nghiệp. Bài viết không nêu tên từng nhóm | Nguồn cộng đồng | https://medium.com/huawei-developers/what-is-huawei-wear-engine-how-to-apply-for-huawei-wear-engine-c039a3b02d6d |
| Thời gian duyệt | Doanh nghiệp khoảng 2 tuần, cá nhân ngắn hơn (không có con số); nguồn khác ghi 3–5 ngày hoặc lâu hơn | Nguồn cộng đồng | https://dev.to/simple_lau_1997/how-to-communicate-with-wearable-devices-in-harmonyos-development-5946 |
| Quyền cần cho quản lý thiết bị và P2P | `Permission.DEVICE_MANAGER`, xin bằng `HiWear.getAuthClient(context).requestPermission(AuthCallback, Permission.DEVICE_MANAGER)` | Tài liệu chính thức | https://developer.huawei.com/consumer/en/codelab/WearEngine/index.html |
| Quyền thông báo, cảm biến | Wear Engine có nhóm năng lực gửi thông báo theo mẫu, theo dõi trạng thái người dùng, cảm biến. Tên hằng số quyền phía Android cho các nhóm này: chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-Guides/applying-wearengine-0000001050777982 |
| Năng lực chỉ dành cho doanh nghiệp | Lấy số sê-ri (SN) của thiết bị đeo | Nguồn cộng đồng | https://dev.to/harmonyos/what-are-the-open-capabilities-of-huawei-wear-engine-sdk-3d8i |
| Ứng dụng đồng hồ bản debug / chưa phát hành có dùng Wear Engine được không | Chưa xác minh được. Nguồn cộng đồng chỉ ghi ứng dụng điện thoại phải được duyệt trước, và hai phía phải khai đúng tên gói + vân tay chứng chỉ ký của nhau | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-Guides/fitnesswatch-dev-0000001051423561 |
| Fit 4 trong danh sách thiết bị Wear Engine | Danh sách trong bài dev.to dừng ở GT 4 / FIT 2 (không có Fit 4). Các kho mẫu Wear Engine cho lite wearable ghi hỗ trợ "Fit 3/4" | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/sportwatch-wear-engine-lite-wearable-to-mobile |

## 5. Wear Engine P2P: giới hạn và API

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Kích thước tin nhắn | Tối đa 1 KB | Nguồn cộng đồng | https://dev.to/harmonyos/p2p-communication-between-android-and-sport-lite-wearable-device-technical-guide-3c00 |
| Kích thước tệp | Điện thoại → đồng hồ tối đa 100 MB; đồng hồ → điện thoại tối đa 4 MB | Nguồn cộng đồng | https://dev.to/harmonyos/p2p-communication-between-android-and-sport-lite-wearable-device-technical-guide-3c00 |
| Tần suất gửi tối đa | Chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-References/point-to-point-message-0000001052164296 |
| Thông lượng / độ trễ Bluetooth đo thực tế | Chưa xác minh được (không tìm thấy số đo nào) | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-Guides/fitnesswatch-dev-0000001051423561 |
| Thư viện Android | `com.huawei.hms:wearengine:5.0.0.300` (codelab); mẫu cộng đồng dùng 5.0.3.302. Kho Maven `https://developer.huawei.com/repo/` | Tài liệu chính thức | https://developer.huawei.com/consumer/en/codelab/WearEngine/index.html |
| API Android: khởi tạo | `HiWear.getAuthClient`, `HiWear.getDeviceClient`, `HiWear.getP2pClient`; `p2pClient.setPeerPkgName(...)`, `p2pClient.setPeerFingerPrint(...)` | Tài liệu chính thức | https://developer.huawei.com/consumer/en/codelab/WearEngine/index.html |
| API Android: thiết bị | `deviceClient.getBondedDevices()` trả danh sách `Device` (`getName`, `getUuid`, `isConnected`) | Mã mẫu chính thức | https://github.com/huaweicodelabs/WearEngine |
| API Android: gửi | `new Message.Builder().setPayload(byte[])` hoặc `setPayload(File)` → `p2pClient.send(device, message, SendCallback)`; `SendCallback.onSendResult(int)`, `onSendProgress(long)` | Mã mẫu chính thức | https://github.com/huaweicodelabs/WearEngine |
| API Android: nhận | `p2pClient.registerReceiver(device, Receiver)`; `Receiver.onReceiveMessage(Message)`; `message.getData()`; huỷ bằng `unregisterReceiver(receiver)` | Mã mẫu chính thức | https://github.com/huaweicodelabs/WearEngine |
| Ping | `p2pClient.ping(device, PingCallback)`; `onPingResult`: 200 = chưa cài, 201 = đã cài chưa mở, 202 = đang chạy. Mã gửi: 207 = thành công, 206 = thất bại | Nguồn cộng đồng | https://dev.to/harmonyos/p2p-communication-between-android-and-sport-lite-wearable-device-technical-guide-3c00 |
| Ping có mở ứng dụng trên đồng hồ không | README mẫu Moveo ghi ping dùng để đánh thức đồng hồ và ứng dụng. Chưa có nguồn chính thức | Nguồn cộng đồng | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| Phía đồng hồ: thư viện | Tệp `wearengine.js` của Huawei (ghi "lite wearable 5.0.2.306"), bọc mô-đun `@system.wearengine`; xuất `P2pClient`, `Message`, `Builder`, `PeerDeviceClient`. SDK lite wearable khác SDK cho đồng hồ thông minh, không dùng chung một dự án | Nguồn cộng đồng | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| Phía đồng hồ: API | `setPeerPkgName`, `setPeerFingerPrint`, `ping({onSuccess,onFailure,onPingResult})`, `registerReceiver({onSuccess,onFailure,onReceiveMessage})`, `send(message,{onSuccess,onFailure,onSendResult,onSendProgress})`, `unregisterReceiver`. Tin nhắn dựng bằng `Builder.setDescription(...)` hoặc `setPayload(...)` | Nguồn cộng đồng | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| Phía đồng hồ: nhận tệp | `onReceiveMessage(data)`: tệp có `data.isFileType === true` và `data.name` là đường dẫn; đọc bằng `@system.file`. Thư mục riêng của ứng dụng: `internal://app/` | Nguồn cộng đồng | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| `@system.interconnect` trên lite wearable | Chưa xác minh được (không mẫu nào dùng) | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-Guides/fitnesswatch-dev-0000001051423561 |
| Điện thoại Android không phải Huawei | Được: Android 6.0–14.0 có cài Huawei Health (phạm vi ghi trong bài; Android mới hơn chưa xác minh). Ứng dụng Mobiteka phát hành trên Google Play, yêu cầu Google Play Services, làm việc với đồng hồ Huawei | Nguồn cộng đồng | https://dev.to/harmonyos/what-are-the-open-capabilities-of-huawei-wear-engine-sdk-3d8i |
| Phiên bản Huawei Health tối thiểu, yêu cầu HMS Core cho Wear Engine | Chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-Guides/service-introduction-0000000000018585 |
| Gửi khi điện thoại tắt màn hình (foreground service) | Chưa xác minh được. Trang Mobiteka yêu cầu bật hoạt động nền và đặt "Manage manually" cho ứng dụng điện thoại, nhấn mạnh với máy Huawei và Xiaomi | Chưa xác minh được | https://mobiteka.pl/index.php/component/k2/item/271-navigation |

## 6. Năng lực của Lite Wearable

Các dòng ghi `Tài liệu chính thức` trong bảng này lấy từ tài liệu OpenHarmony cho khung ArkUI.Lite và các mô-đun `@system.*` (có ghi chú riêng cho lite wearable), chưa đối chiếu với đồng hồ Fit 4.

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Thành phần `<canvas>` | Có từ API 5; `getContext('2d')` là tham số duy nhất; có sự kiện click, longpress, swipe | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-components-canvas-canvas.md |
| Phương thức 2D được liệt kê | `fillRect`, `strokeRect`, `fillText`, `beginPath`, `moveTo`, `lineTo`, `closePath`, `stroke`, `arc`, `rect`; thuộc tính `fillStyle`, `strokeStyle`, `lineWidth`, `font`, `textAlign` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-components-canvas-canvasrenderingcontext2d.md |
| Phương thức không được liệt kê | `fill`, `clearRect`, `rotate`, `translate`, `scale`, `save`, `restore`, `drawImage` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-components-canvas-canvasrenderingcontext2d.md |
| Cách mẫu cộng đồng vẽ lại khung hình | Xoá khung bằng `fillRect` phủ màu nền, vẽ chấm tròn bằng `arc` + `stroke` nét dày, vẽ lại theo `setInterval`; mẫu parked-here tự tính toạ độ mũi tên theo góc thay cho `rotate` | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/sportwatch-pong-game |
| Canvas trên máy thật | README của hai mẫu dùng canvas ghi: chạy đúng trên trình giả lập, không ổn định trên đồng hồ thể thao thật | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/sportwatch-parked-here |
| Định dạng ảnh | BMP, JPG, PNG. Không có SVG trong danh sách | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-framework-file.md |
| `<image>` đọc tệp lúc chạy | Từ API 5, `<image>` đọc được ảnh trong thư mục riêng `internal://app/` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-framework-file.md |
| Giải mã ảnh nhận lúc chạy | Tài liệu ghi một số thiết bị nhẹ không giải mã được ảnh gốc nên ảnh trong gói được đổi sang bitmap lúc biên dịch. Hiển thị PNG/JPG nhận qua Wear Engine trên Fit 4: chưa xác minh được | Chưa xác minh được | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-components-basic-image.md |
| Biến đổi ảnh | CSS `transform` có `translateX`, `translateY`, `rotate`; chỉ ảnh ở kích thước gốc mới xoay được. Mẫu bản đồ lite wearable ghi không phóng to, thu nhỏ, xoay ảnh được; dùng sẵn nhiều ảnh theo từng mức thu phóng và dịch ảnh bằng `margin-left` / `margin-top`; không dùng được margin âm | Nguồn cộng đồng | https://github.com/Rei2020GitHub/LiteWearableMapDemo |
| Rung | `@system.vibrator`: `vibrate({mode})` với `mode` là `'long'` hoặc `'short'`; quyền `ohos.permission.VIBRATE`; chỉ thử được trên máy thật | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-sensor-service-kit/js-apis-system-vibrate.md |
| Tệp | `@system.file`: move, copy, list, get, delete, writeText, writeArrayBuffer, readText, readArrayBuffer, access, mkdir, rmdir. `readText` mặc định đọc 4096 byte, đọc tiếp bằng `position` + `length` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-core-file-kit/js-apis-system-file.md |
| Ghi chuỗi vào tệp | Mỗi lần ghi chuỗi tối đa khoảng 4 KB, dữ liệu lớn nên ghi một lần bằng `Uint8Array` | Nguồn cộng đồng | https://dev.to/harmonyos/performance-tips-and-techniques-for-huawei-lite-wearable-devices-2931 |
| Lưu khoá–giá trị | `@system.storage`: giá trị phải ngắn hơn 128 byte. Không có SQLite / RDB | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkdata/js-apis-system-storage.md |
| Dung lượng lưu trữ tối đa cho một ứng dụng | Chưa xác minh được | Chưa xác minh được | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-core-file-kit/js-apis-system-file.md |
| Giữ sáng màn hình | `@system.brightness`: `setKeepScreenOn({keepScreenOn: true})`, gọi trong `onShow()`. Trên lite wearable chỉ chặn tắt màn hình tự động do hết thời gian chờ; không chặn tắt do thao tác người dùng (che màn hình) hoặc khi hết thời hạn giữ sáng. Thời hạn giữ sáng tối đa: tài liệu không ghi | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-basic-services-kit/js-apis-system-brightness.md |
| Định vị trên đồng hồ | `@system.geolocation`: `getLocation`, `subscribe`, `unsubscribe`, `getLocationType`; quyền `ohos.permission.LOCATION`; toạ độ WGS-84 | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-location-kit/js-apis-system-location.md |
| Cảm biến trên đồng hồ | `@system.sensor`: gia tốc, la bàn, khí áp, nhịp tim, đếm bước, trạng thái đeo; hướng thiết bị và con quay từ API 6; chỉ thử được trên máy thật | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-sensor-service-kit/js-apis-system-sensor.md |
| Vòng đời | Ứng dụng: `onCreate`, `onDestroy`. Trang: `onInit`, `onReady`, `onShow`, `onHide`, `onDestroy` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-framework-lifecycle.md |
| Chạy nền | Không có quản lý tác vụ nền. Trang nhận `onHide` khi người dùng rời đi, chuyển ứng dụng hoặc màn hình tắt. Mẫu la bàn ghi ứng dụng dừng khi màn hình tắt | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| Nhận tin nhắn Wear Engine khi ứng dụng đồng hồ không ở tiền cảnh hoặc màn hình tắt | Chưa xác minh được | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/connectivity-Guides/fitnesswatch-dev-0000001051423561 |
| Bộ hẹn giờ | `setTimeout` / `setInterval` không chính xác tuyệt đối; khi ứng dụng xuống nền, bộ hẹn giờ đến hạn không chạy, chạy bù lần lượt khi quay lại tiền cảnh | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/common/js-apis-timer.md |
| Bộ nhớ JS | Khoảng 48 KB cho mã JS đang chạy, vượt ngưỡng thì ứng dụng sập; trình xem trước không mô phỏng giới hạn này | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |
| Kích thước HAP | Tối đa 20 MB với đồng hồ thể thao (một ghi chú cá nhân trên GitHub Gist, không ghi năm áp dụng) | Nguồn cộng đồng | https://gist.github.com/megaacheyounes/4c32f4c2eb899379b1d5d52e6ac05376 |
| Phông chữ | `<text>` chỉ hỗ trợ phông `SourceHanSansSC-Regular`. Thuộc tính `font` của canvas nhận `sans-serif`, `serif`, `monospace` | Tài liệu chính thức | https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkui-js-lite/js-lite-components-basic-text.md |
| Gọi mạng từ đồng hồ | `fetch` giới hạn header dưới 2 KB, gói dưới 7 KB; bị tắt trên đồng hồ thể thao bán tại châu Âu. Tình trạng tại Việt Nam: không nguồn nào nêu | Nguồn cộng đồng | https://github.com/Explore-In-HMOS/hmos-user-guides/blob/main/lite-wearable-technical-guide/README.md |

## 7. Yếu tố khác ảnh hưởng tới việc hiển thị bản đồ trực tiếp

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Tiền lệ trên Fit 4 | Mobiteka "Navigation Companion - G Maps": hỗ trợ GT6, GT5, Fit 4, Watch 5 NEXT, Ultimate 2, Watch 3/4; đồng hồ có trang Map (bản đồ cập nhật trực tiếp, thu phóng bằng nút +/-) và trang Maneuver (hướng rẽ, khoảng cách). Trang không nêu cách dựng và truyền bản đồ | Nguồn cộng đồng | https://mobiteka.pl/index.php/component/k2/item/273-navigation-companion |
| Cách cài ứng dụng đồng hồ của Mobiteka | Cài từ AppGallery trên đồng hồ; ứng dụng điện thoại từ Google Play, cần Google Play Services và ghép Bluetooth | Nguồn cộng đồng | https://play.google.com/store/apps/details?id=com.mobiteka.gps |
| Ứng dụng Mobiteka đời trước | "Navigation - G Maps Viewer" (hỗ trợ cả Fit 4) không hiển thị bản đồ, chỉ hướng rẽ, khoảng cách, ETA, rung | Nguồn cộng đồng | https://mobiteka.pl/index.php/component/k2/item/271-navigation |
| SDK bản đồ cho lite wearable | Không có | Nguồn cộng đồng | https://github.com/Rei2020GitHub/LiteWearableMapDemo |
| Bố cục động | Bố cục đã dựng gần như không sắp xếp lại được lúc chạy; thuộc tính CSS ngoài danh sách hỗ trợ có thể làm ứng dụng không chạy hoặc không cài được | Nguồn cộng đồng | https://github.com/Rei2020GitHub/LiteWearableMapDemo |
| Tin nhắn 1 KB | Dữ liệu đường đi và đường phố lân cận vượt 1 KB phải chia nhỏ hoặc gửi dạng tệp | Nguồn cộng đồng | https://dev.to/harmonyos/p2p-communication-between-android-and-sport-lite-wearable-device-technical-guide-3c00 |
| Bản đồ có sẵn của hãng | Bảng tương thích Fit 4 / Fit 4 Pro (bản Trung Quốc) có dòng bản đồ ngoại tuyến màu, hỗ trợ với Android. Đây là tính năng của hãng, không phải API cho bên thứ ba | Tài liệu chính thức | https://consumer.huawei.com/cn/support/content/zh-cn16047922/ |
| Dẫn đường có sẵn của hãng | Gói HarmonyOS 6.1 cho dòng Fit 4 có mục "navigation routes" ở màn hình chuẩn bị tập luyện | Nguồn cộng đồng | https://www.huaweicentral.com/huawei-watch-fit-4-series-gets-harmonyos-6-1-feature-pack/amp/ |
| Giải pháp "Travel" cho lite wearable | Chưa xác minh được: trang không đọc được nội dung (thiết bị hỗ trợ, API, điều kiện cho cá nhân đều chưa rõ) | Chưa xác minh được | https://developer.huawei.com/consumer/en/doc/lite-wearable-guides/lite-wearable-travel-solution/ |

## Điểm chưa xác minh được – cần kiểm tra trên thiết bị thật

Kiểm tra trên Fit 4 và điện thoại Android thật:

- DevEco Assistant có cài và hoạt động trên điện thoại Android không phải Huawei không; có phải đổi vùng AppGallery sang Trung Quốc không.
- Fit 4 quốc tế tại Việt Nam có nhận HAP ký debug không; mã lỗi cài đặt (31, 40, 47) nếu có.
- Giá trị `compatibleSdkVersion` mà Fit 4 chấp nhận (3, 4.0.0(10) hay 5.0.0(12)).
- `device.getInfo` trên Fit 4 trả `windowWidth` / `windowHeight` / `screenShape` / `apiVersion` bao nhiêu (kỳ vọng 408 × 480, `rect`).
- Canvas trên Fit 4: có vẽ ổn định không; tốc độ vẽ lại khi dùng `setInterval`; có `fill`, `clearRect`, `drawImage`, `rotate`, `translate` không.
- `<image>` có hiển thị được PNG/JPG nhận qua Wear Engine vào `internal://app/` không; thời gian đổi ảnh; kích thước ảnh tối đa.
- Thời gian thực tế để truyền một tin nhắn 1 KB và một tệp 20–100 KB từ điện thoại sang Fit 4; tần suất gửi ổn định.
- Ứng dụng đồng hồ có nhận tin nhắn khi không ở tiền cảnh hoặc khi màn hình tắt không; ping có mở ứng dụng trên đồng hồ không.
- `setKeepScreenOn` giữ sáng được bao lâu trên Fit 4; hành vi khi hạ cổ tay hoặc che màn hình.
- Ứng dụng Android có gửi tiếp được khi điện thoại tắt màn hình không (foreground service, tối ưu pin của từng hãng).
- Bộ nhớ JS thực tế của Fit 4 (nguồn cộng đồng ghi khoảng 48 KB) và kích thước HAP tối đa.
- Bản debug của ứng dụng đồng hồ và ứng dụng điện thoại có dùng được Wear Engine trước khi phát hành không.

Tra cứu tiếp bằng trình duyệt (trang chính thức không đọc được trong đợt này):

- Giải pháp Travel cho lite wearable: https://developer.huawei.com/consumer/en/doc/lite-wearable-guides/lite-wearable-travel-solution/
- Danh sách thiết bị và hướng dẫn bắt đầu: https://developer.huawei.com/consumer/en/multidevice/wearables/get-started/
- Đơn xin Wear Engine (quyền cho cá nhân, thời gian duyệt): https://developer.huawei.com/consumer/en/doc/connectivity-Guides/applying-wearengine-0000001050777982
- Giới thiệu Wear Engine (thiết bị, điện thoại, phiên bản Huawei Health): https://developer.huawei.com/consumer/en/doc/connectivity-Guides/service-introduction-0000000000018585
- Phát triển lite wearable với Wear Engine: https://developer.huawei.com/consumer/en/doc/connectivity-Guides/fitnesswatch-dev-0000001051423561
- Tham chiếu P2P (giới hạn tin nhắn, tệp, tần suất): https://developer.huawei.com/consumer/en/doc/connectivity-References/point-to-point-message-0000001052164296
- Thực hành tốt cho lite wearable (bộ nhớ, HAP): https://developer.huawei.com/consumer/en/doc/best-practices/bpta-lite-wearable-guide
- Tham chiếu canvas lite của Huawei: https://developer.huawei.com/consumer/en/doc/harmonyos-references/arkui-js-lite-comp
- Đăng ký thiết bị bằng UDID: https://developer.huawei.com/consumer/en/doc/app/agc-help-add-device-0000002283189937
- Đăng ký và xác minh nhà phát triển cá nhân (Việt Nam, chi phí): https://developer.huawei.com/consumer/en/doc/start/10104


## Bổ sung từ phiên chính

Các nội dung dưới đây được đọc trực tiếp bằng trình duyệt Chrome hoặc từ mã mẫu đã tải về `refs/`, ngày 2026-12-17.

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Giải pháp Travel cho Lite Wearable | Lite wearable hỗ trợ Wear Engine Kit để đồng bộ thông tin dẫn đường từ ứng dụng điện thoại xuống ứng dụng đồng hồ theo thời gian thực. Trang cập nhật 2026-08-17 | Tài liệu chính thức | https://developer.huawei.com/consumer/en/doc/lite-wearable-guides/lite-wearable-travel-solution/ |
| Mạng trên Lite Wearable | Chỉ có HTTP, đi qua Huawei Health trên điện thoại; một số quốc gia không hỗ trợ. Trang không nêu Việt Nam thuộc nhóm nào | Tài liệu chính thức | https://developer.huawei.com/consumer/en/doc/lite-wearable-guides/lite-wearable-travel-solution/ |
| Wear Engine phía điện thoại | Trang sản phẩm ghi nền tảng hỗ trợ là Android; có chức năng trao đổi tin nhắn và tệp giữa ứng dụng điện thoại và đồng hồ | Tài liệu chính thức | https://developer.huawei.com/consumer/en/hms/huawei-wearengine |
| Fit 4 trong mã mẫu Wear Engine cho Lite Wearable | README kho `sportwatch-moveo` (cập nhật 2026-11-25) liệt kê "Huawei Sport (Lite) Fit 3/4" là thiết bị hỗ trợ; ứng dụng dùng `@system.wearengine` qua `wearengine.js`, `deviceType: liteWearable`, `compatibleSdkVersion 4.0.0(10)`, `targetSdkVersion 5.1.0(18)`, DevEco Studio 6.0.0 | Mã mẫu chính thức | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
| Thư viện Wear Engine phía Android hiện hành | `com.huawei.hms:wearengine:5.0.3.302`, kho `https://developer.huawei.com/repo/`, Kotlin + Jetpack Compose, minSdk 24 | Mã mẫu chính thức | https://github.com/Explore-In-HMOS-Wearable/moveo-mobile |
| Nhận tệp trên đồng hồ | Bộ nhận trả `isFileType` và tên tệp; mã mẫu đọc tệp bằng `@system.file` `readText` | Mã mẫu chính thức | https://github.com/Explore-In-HMOS-Wearable/sportwatch-moveo |
