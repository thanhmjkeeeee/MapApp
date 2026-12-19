# FitMap Navigation – ứng dụng đồng hồ

Ứng dụng Lite Wearable cho Huawei Watch Fit 4: nhận tuyến đường, ô bản đồ và vị trí từ ứng dụng Android qua Wear Engine, vẽ bản đồ dẫn đường trên `<canvas>`.

**Mã trong thư mục này chưa được dựng bằng DevEco Studio và chưa chạy trên đồng hồ hay trình giả lập nào.** Phần đã kiểm tra: logic JS của trang, chạy bằng Node với mô-đun hệ thống giả (mục 9). Danh sách việc phải thử trên thiết bị thật: mục 11.

Mức xác minh ghi trong tài liệu này lấy từ `docs/research/01-huawei-watch-fit-4.md`.

## 1. Thành phần

| Đường dẫn | Nội dung |
|---|---|
| `build-profile.json5`, `hvigorfile.ts`, `oh-package.json5`, `hvigor/`, `entry/*.json5`, `entry/hvigorfile.ts` | Cấu hình dựng, chép từ dự án mẫu `sportwatch-moveo` |
| `entry/src/main/config.json` | `bundleName` `vn.fitmap.watch`, `deviceType` `liteWearable`, quyền rung, khai báo ứng dụng điện thoại ghép đôi |
| `entry/src/main/js/MainAbility/app.js` | Vòng đời ứng dụng |
| `.../pages/index/index.hml`, `index.css`, `index.js` | Trang duy nhất: `<stack>` gồm `<canvas>` 408 × 480 và các ô chữ |
| `.../common/constants.js` | Tên gói và vân tay ứng dụng điện thoại, kích thước, chu kỳ vẽ, số ô bản đồ |
| `.../common/format.js` | Chữ khoảng cách, thời gian, hướng dẫn rẽ |
| `.../common/turn-icons.js` | Biểu tượng hướng rẽ vẽ bằng nét |
| `.../shared/` | Bản chép của `shared/geo.js`, `codec.js`, `watch-state.js`, `watch-renderer.js` |
| `.../wearengine/wearengine.js` | Thư viện Wear Engine cho Lite Wearable của Huawei (mục 12) |
| `tools/check-page.mjs` | Kiểm tra bằng Node |

## 2. Công cụ và SDK

| Nội dung | Giá trị | Mức xác minh |
|---|---|---|
| DevEco Studio | 5.1.0 đến 6.1.1 | Nguồn cộng đồng |
| Mẫu dự án tương ứng | "[Lite]Empty Ability", loại thiết bị Lite Wearable | Nguồn cộng đồng |
| `build-profile.json5` | `compatibleSdkVersion` "4.0.0(10)", `targetSdkVersion` "5.1.0(18)", `runtimeOS` HarmonyOS | Nguồn cộng đồng (dự án mẫu) |
| `entry/build-profile.json5` | `apiType` "faMode" | Nguồn cộng đồng (dự án mẫu) |
| `compatibleSdkVersion` mà Fit 4 chấp nhận | Lỗi cài đặt 47: đổi thành 3 rồi dựng lại | Chưa xác minh được |

## 3. Chép mô-đun dùng chung

Chạy tại thư mục gốc của kho mã, sau mỗi lần `shared/` thay đổi:

```
node scripts/sync-shared.mjs
```

Không sửa tay các tệp trong `MainAbility/shared/`. `tools/check-page.mjs` báo lỗi khi bản chép khác `shared/`.

## 4. Khai báo ứng dụng điện thoại ghép đôi

Sửa cả hai nơi, giá trị phải trùng nhau:

| Tệp | Khóa | Giá trị |
|---|---|---|
| `MainAbility/common/constants.js` | `PHONE_APP_PACKAGE_NAME` | `vn.fitmap.navigation` |
| `MainAbility/common/constants.js` | `PHONE_APP_FINGERPRINT` | Vân tay chứng chỉ ký của ứng dụng Android. Hiện là giá trị giữ chỗ `YOUR_PHONE_APP_FINGERPRINT` |
| `entry/src/main/config.json` | `module.metaData.customizeData` → `supportLists` | `<tên gói>:<vân tay>` |

- Phía Android khai ngược lại: `p2pClient.setPeerPkgName("vn.fitmap.watch")` và `setPeerFingerPrint(<vân tay của ứng dụng đồng hồ>)` (Tài liệu chính thức – codelab).
- Định dạng chuỗi vân tay của ứng dụng Android: chưa có trong các nguồn đã đọc. Tra tại trang "Lite Wearable App Development via Wear Engine" liệt kê ở cuối `docs/research/01-huawei-watch-fit-4.md`.
- Mục `supportLists` có trong dự án mẫu `sportwatch-wear-engine-lite-wearable-to-mobile`, không có trong `sportwatch-moveo`. Chưa xác minh mục này có bắt buộc không.
- Ứng dụng điện thoại phải được duyệt Wear Engine trước (Nguồn cộng đồng).

## 5. Mở, ký, dựng

1. Chạy `node scripts/sync-shared.mjs`.
2. DevEco Studio: mở thư mục `watch-app` (thư mục chứa `build-profile.json5`).
3. Ký thủ công (Nguồn cộng đồng); đồng hồ dòng FIT không ký tự động được:
   - DevEco Studio: tạo `.p12` và `.csr`.
   - AppGallery Connect: tạo chứng chỉ debug `.cer`; đăng ký đồng hồ bằng UDID; tạo profile debug `.p7b` cho tên gói `vn.fitmap.watch`.
   - DevEco Studio: Project Structure → Signing Configs, bỏ chọn "Automatically generate signature", khai `.p12`, `.cer`, `.p7b`.
   - Lấy UDID: ghép đồng hồ qua Huawei Health, mở DevEco Assistant, ứng dụng hiện model và UDID.
   - Một chữ ký chứa tối đa 10 UDID.
4. Dựng HAP. Tệp kết quả nằm trong thư mục `build/outputs/hap` (Nguồn cộng đồng).

Không đưa `.p12`, `.cer`, `.p7b`, `.csr` lên kho mã (đã khai trong `.gitignore`).

## 6. Cài lên đồng hồ

Đường cài theo Nguồn cộng đồng:

1. Chép HAP đã ký vào `/sdcard/haps/` trên điện thoại.
2. Mở HUAWEI DevEco Assistant trên điện thoại đã ghép đồng hồ qua Huawei Health → "Install watch app".

| Điểm cần biết | Mức xác minh |
|---|---|
| Đồng hồ không nối trực tiếp với DevEco Studio; không lấy được log trên máy thật | Nguồn cộng đồng |
| Điện thoại dùng để cài: một nguồn ghi điện thoại Android có Huawei Health và AppGallery, một nguồn ghi điện thoại Huawei chạy hệ thống thấp hơn HarmonyOS 5 | Chưa xác minh được |
| Nơi tải DevEco Assistant: AppGallery vùng Trung Quốc hoặc một kho GitCode | Nguồn cộng đồng |
| Lỗi cài 31: thiếu UDID trong chữ ký hoặc chứng chỉ hết hạn. Lỗi 40: sai định dạng cấu hình, tên nhãn dài quá 22 ký tự, sai cỡ biểu tượng. Lỗi 47: `compatibleSdkVersion` quá cao | Nguồn cộng đồng |

Thứ tự thử: cài `watch-probe` trước, ghi lại kết quả, rồi mới cài `watch-app`.

## 7. Màn hình và thao tác

| Trạng thái | Tiêu đề | Dòng phụ | Canvas |
|---|---|---|---|
| DISCONNECTED | Chưa kết nối điện thoại | Mở FitMap trên điện thoại | Nền đen |
| IDLE | Chờ bắt đầu hành trình | Chọn điểm đến trên điện thoại; bên dưới là nội dung bản tin thử `TX` gần nhất | Nền đen |
| LOCATING | Đang định vị GPS | Giữ điện thoại ở nơi thoáng | Nền đen |
| NAVIGATING, chế độ bản đồ | – | – | Bản đồ xoay theo hướng đi, vẽ lại mỗi 350 ms |
| NAVIGATING, chế độ chỉ hướng rẽ | – | – | Biểu tượng rẽ 170 px, chỉ vẽ lại khi đổi mã rẽ |
| RECALCULATING | Đang tính lại tuyến đường | – | Bản đồ mờ, vẽ một lần |
| LINK_LOST | Mất kết nối | Đang chờ điện thoại | Bản đồ mờ, vẽ một lần |
| ARRIVED | Đã đến điểm đích | Tên điểm đến | Nền đen |
| ENDED | Kết thúc hành trình | Chạm để về màn hình chờ | Nền đen |

Chế độ bản đồ:

- Hàng trên: giờ (trái), tốc độ km/h (giữa), GPS (phải), trên nền tối.
- Khối dưới cao 156 px: biểu tượng rẽ và khoảng cách đến điểm rẽ; dòng hướng dẫn ("Rẽ phải vào Đường Láng"); dòng tóm tắt ("3,2 km · 12 phút · 08:30").
- Mũi tên vị trí đặt tại (204, 248).
- Giữa hai bản tin vị trí, vị trí được nội suy dọc tuyến theo tốc độ, tối đa 1,5 giây.

Thao tác:

- Chạm khi đang dẫn đường: đổi giữa chế độ bản đồ và chế độ chỉ hướng rẽ.
- Chạm ở màn hình Kết thúc hành trình: về màn hình chờ.
- Vuốt sang phải: thoát ứng dụng.

Rung: sắp rẽ rung ngắn; lệch tuyến và đến nơi rung dài.

Giữ sáng màn hình: bật ở LOCATING, NAVIGATING, RECALCULATING và 60 giây đầu của LINK_LOST; tắt ở các trạng thái khác và khi trang bị ẩn.

Đồng bộ lại: đồng hồ gửi `SYNC_REQUEST` khi đăng ký nhận bản tin xong, khi trang hiện lại, mỗi 10 giây ở DISCONNECTED và LINK_LOST, và theo các quy tắc của `shared/watch-state.js`.

## 8. Hằng số điều chỉnh và bộ nhớ

Sửa trong `MainAbility/common/constants.js`:

| Hằng số | Mặc định | Tác dụng |
|---|---|---|
| `FRAME_MS` | 350 | Chu kỳ vẽ lại bản đồ. Tăng lên nếu đồng hồ vẽ không kịp |
| `STILL_REDRAW_MS` | 2000 | Khi đứng yên, bản đồ chỉ vẽ lại sau khoảng này |
| `WATCH_MAX_TILES` | 16 | Số ô bản đồ giữ trong bộ nhớ. Hạ xuống 9 hoặc 6 nếu ứng dụng sập do thiếu bộ nhớ |
| `MAP_LABELS` | `true` | `false`: không vẽ tên đường, bớt cấp phát bộ nhớ mỗi khung hình |

Bộ nhớ JS của Lite Wearable được ghi khoảng 48 KB (Nguồn cộng đồng), chưa đo trên Fit 4.

- Trạng thái chạy (tuyến, ô bản đồ, canvas) nằm ở biến mức mô-đun, không nằm trong `data` của trang.
- Tham số vẽ, hàm gọi lại và đối tượng bản tin gửi đi được tạo một lần và dùng lại; không tạo hàm mới trong mỗi khung hình.
- Các mô-đun trong `shared/` chỉ dùng `for…in`, mảng thường và `JSON.parse`/`JSON.stringify`; không dùng `Map`, `Set`, toán tử spread, generator.
- `shared/watch-renderer.js` vẫn cấp phát mảng tạm trong mỗi khung hình (đoạn tuyến đang hiển thị, danh sách tên đường). Muốn giảm phải sửa trong `shared/`.
- `shared/codec.js` dùng `String.replace` với biểu thức chính quy; `shared/watch-renderer.js` dùng `Array.sort` có hàm so sánh. `watch-probe` kiểm tra hai tính năng này trên đồng hồ.
- Khi `WATCH_MAX_TILES` nhỏ hơn 16, điện thoại vẫn coi đồng hồ giữ 16 ô. Đồng hồ xin lại ô tại vị trí hiện tại bằng `SYNC_REQUEST` kèm `tl`; ô lân cận đã bỏ không được xin lại.

## 9. Kiểm tra bằng Node

```
node watch-app/tools/check-page.mjs
```

- Soát `index.hml`, `index.css` và mã JS của `watch-app` và `watch-probe` theo danh sách thành phần, thuộc tính, kiểu dáng, mô-đun, cú pháp ở mục 10.
- Chép mã JS vào thư mục tạm, thay `@system.*` và `wearengine.js` bằng bản giả, chạy kịch bản NS → RD → MD → LU lấy từ `shared/protocol/test-vectors.json`, sau đó: chạm đổi chế độ, đứng yên, thiếu ô bản đồ, mất kết nối, tính lại tuyến với `RD` chia 3 khung, mất GPS, đến nơi, dừng, ẩn và hủy trang.
- Canvas giả ném lỗi khi trang gọi lệnh hoặc gán thuộc tính ngoài danh sách: `fillRect`, `strokeRect`, `fillText`, `beginPath`, `moveTo`, `lineTo`, `closePath`, `stroke`, `arc`, `rect`, `fillStyle`, `strokeStyle`, `lineWidth`, `font`, `textAlign`.

Kết quả lần chạy gần nhất: đạt 90/90 mục; 113 khung hình bản đồ, 2,88 khung/giây, khoảng 95 lệnh canvas mỗi khung với bản đồ mẫu của bộ vectơ kiểm thử.

Phép kiểm tra này không thay cho việc dựng HAP và chạy trên đồng hồ.

## 10. Nguồn đối chiếu

| Thành phần, API | Nơi tìm thấy |
|---|---|
| `<stack>` chứa `<canvas>` toàn màn hình và các `<text>` đặt bằng `left`/`top` | `sportwatch-parked-here` |
| `this.$refs.<tên>.getContext('2d')` trong `onShow`; xóa khung bằng `fillRect`; `setInterval` để vẽ lại | `sportwatch-pong-game` |
| Lệnh và thuộc tính canvas, `font` dạng `'18px sans-serif'` | Tài liệu OpenHarmony `js-lite-components-canvas-canvasrenderingcontext2d.md` |
| Thuộc tính `show`, sự kiện `click`, `swipe`, kiểu dáng `left`, `top`, `width`, `height`, `background-color` | Tài liệu OpenHarmony `js-lite-common-attributes.md`, `js-lite-common-events.md`, `js-lite-common-styles.md`; `show` có trong `sportwatch-how-to-do-file-operations` |
| Kiểu dáng `<text>`: `color`, `font-size`, `letter-spacing`, `text-align`, `text-overflow` | Tài liệu OpenHarmony `js-lite-components-basic-text.md` |
| Vòng đời `onInit`, `onShow`, `onHide`, `onDestroy` | Tài liệu OpenHarmony `js-lite-framework-lifecycle.md`; `sportwatch-moveo`, `sportwatch-pong-game` |
| `P2pClient`, `Message`, `Builder`: `setPeerPkgName`, `setPeerFingerPrint`, `registerReceiver`, `send`, `unregisterReceiver` | `sportwatch-moveo`, `sportwatch-wear-engine-lite-wearable-to-mobile` |
| `@system.brightness` `setKeepScreenOn` | `sportwatch-how-to-use-brightness`, `sportwatch-wear-engine-lite-wearable-to-mobile` |
| `@system.vibrator` `vibrate({mode})`, quyền `ohos.permission.VIBRATE` | `sportwatch-how-to-use-vibrator`, `sportwatch-parked-here`; tài liệu OpenHarmony `js-apis-system-vibrate.md` |
| `@system.app` `terminate()` khi vuốt phải | `sportwatch-how-to-implement-adaptive-layout`, `sportwatch-wear-engine-lite-wearable-to-mobile` |
| `reqPermissions` trong `config.json` | `sportwatch-moveo` |

## 11. Chưa kiểm thử trên thiết bị thật

Dựng và cài:

- Dự án dựng được HAP bằng DevEco Studio.
- Fit 4 quốc tế nhận HAP ký debug; giá trị `compatibleSdkVersion` được chấp nhận.
- Khai quyền `ohos.permission.VIBRATE` trong `reqPermissions` không làm hỏng việc cài (hai dự án mẫu dùng rung không khai quyền này).

Giao diện:

- `<text>` và `fillText` hiển thị đúng chữ tiếng Việt có dấu và ký tự "·".
- Vị trí, kích thước các ô chữ; tiêu đề dài tự xuống dòng trong ô cao 84 px; `text-overflow: ellipsis`; `letter-spacing: 0px`.
- Thuộc tính `show` trên `<text>` ẩn hiện đúng khi đổi trạng thái.
- Chữ không bị góc bo của màn hình che (hàng trên và hàng dưới cách mép 44–54 px).
- Chạm trên canvas và trên `<stack>`: nhận đúng một lần chạm sau khi lọc 400 ms.
- Nét dày (9–16 px) của canvas tại điểm gấp khúc; biểu tượng rẽ ở cỡ 60 px và 170 px.

Canvas và hiệu năng:

- Canvas vẽ ổn định (hai dự án mẫu ghi canvas không ổn định trên đồng hồ thật).
- Thời gian vẽ một khung hình bản đồ thật ở nội thành; `FRAME_MS` 350 ms có đạt được không.
- Mức dùng bộ nhớ với 16 ô bản đồ và một tuyến dài; ứng dụng có sập không.
- Bộ máy JS hỗ trợ biểu thức chính quy và `Array.sort` có hàm so sánh.

Wear Engine:

- Bản debug của hai ứng dụng trao đổi được bản tin trước khi phát hành.
- `registerReceiver` gọi `onSuccess`; `onReceiveMessage` nhận chuỗi ASCII nguyên vẹn với khung 900 byte.
- Gửi `SYNC_REQUEST` từ đồng hồ bằng `Builder.setDescription` + `P2pClient.send`.
- Tần suất nhận ổn định với 1 `LU` mỗi giây kèm `MD`.
- Nhận bản tin khi màn hình tắt hoặc ứng dụng không ở tiền cảnh.

Nguồn và vòng đời:

- `setKeepScreenOn` giữ sáng được bao lâu; hành vi khi hạ cổ tay hoặc che màn hình.
- `onHide`/`onShow` có được gọi khi màn hình tắt và sáng lại; bộ hẹn giờ sau khi quay lại.
- Rung `short`/`long` phân biệt được trên cổ tay.

Chưa làm:

- Đồng hồ không tự về màn hình Chưa kết nối điện thoại khi mất Bluetooth ở màn hình chờ (chưa có API trạng thái kết nối đã đối chiếu).
- Chưa gửi lệnh `COMMAND` (`STOP`, `MUTE`, `UNMUTE`) từ đồng hồ.

## 12. Nguồn của wearengine.js

`MainAbility/wearengine/wearengine.js` chép nguyên văn từ dự án mẫu `Explore-In-HMOS-Wearable/sportwatch-moveo` (`entry/src/main/js/MainAbility/wearengine/wearengine.js`), bản "lite wearable 5.0.2.306", bản quyền Huawei Device Co., Ltd., giấy phép Apache 2.0 ghi ở đầu tệp. Không sửa tệp này; `tools/check-page.mjs` so mã băm SHA-256 với bản gốc.
