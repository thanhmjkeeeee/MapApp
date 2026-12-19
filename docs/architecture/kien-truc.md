# Kiến trúc FitMap Navigation

## 1. Thành phần

| Thành phần | Thư mục | Công nghệ | Trách nhiệm |
|---|---|---|---|
| Ứng dụng điện thoại | `android-app/` | Kotlin, Jetpack Compose, MVVM, Coroutines, Wear Engine SDK | GPS, tìm kiếm, tính tuyến, bám tuyến, phát hiện lệch tuyến, chuẩn bị và gửi dữ liệu cho đồng hồ |
| Lõi thuần Kotlin | `android-app/core/` | Kotlin/JVM | Hình học, giao thức, bám tuyến, đồng bộ; test bằng JUnit không cần thiết bị |
| Ứng dụng đồng hồ | `watch-app/` | Lite Wearable: HML, CSS, JS | Nhận bản tin, giữ tuyến và ô bản đồ, vẽ canvas, rung |
| Ứng dụng thử năng lực | `watch-probe/` | Lite Wearable | Kiểm tra canvas, rung, giữ sáng màn hình, bộ hẹn giờ, Wear Engine trên máy thật |
| Mô-đun dùng chung | `shared/` | JavaScript ES module | Mã tham chiếu của giao thức và phần vẽ; đồng hồ dùng trực tiếp, Kotlin chuyển ngữ |
| Trình mô phỏng | `simulator/`, `prototype/` | HTML, canvas | Chạy hai thiết bị cùng lúc trên trình duyệt bằng chính `shared/` |

## 2. Luồng dữ liệu khi dẫn đường

1. `GpsSource` phát vị trí mỗi giây trong `NavigationService` (Foreground Service).
2. `RouteTracker` bám vị trí vào tuyến, tính khoảng cách tới điểm rẽ, quãng đường và thời gian còn lại, cờ lệch tuyến.
3. `WatchSync` tạo bản tin: `LOCATION_UPDATE` mỗi giây, `MANEUVER_UPDATE` khi đổi điểm rẽ, `MAP_DATA` khi tới ô mới.
4. `Codec` mã hóa, chia khung dưới 900 byte; `WearEngineLink` gửi qua `P2pClient`.
5. Đồng hồ ghép khung, kiểm CRC, cập nhật `watch-state`, vẽ lại bằng `watch-renderer`.
6. Lệch tuyến: điện thoại gửi `ROUTE_RECALCULATION`, gọi lại Routing API, gửi `ROUTE_DATA` mới.

Routing API chỉ được gọi khi bắt đầu hành trình, đổi điểm đến hoặc lệch tuyến.

## 3. Nhà cung cấp bản đồ

Giao diện trong `android-app/core/.../map/MapProvider.kt`:

| Giao diện | VIETMAP | Dự phòng miễn phí |
|---|---|---|
| `PlaceSearch` | Autocomplete v4, Place v4, Reverse v4 | Photon |
| `Router` | Route v4, `vehicle=motorcycle` hoặc `car` | Valhalla trên máy chủ FOSSGIS |
| `RoadGeometrySource` | Không dùng: điều khoản chuyển tiếp dữ liệu chưa đọc được | OpenStreetMap qua Overpass API |
| Bản đồ nền điện thoại | VIETMAP Map SDK hoặc style vector VIETMAP | MapLibre Native + OpenFreeMap |

Khi chưa có API key, ứng dụng dùng `MockMapProvider`.

## 4. Bản đồ trên đồng hồ

- Hệ tọa độ phẳng tính bằng mét quanh điểm gốc của hành trình.
- Ô vuông 400 m; đồng hồ giữ tối đa 16 ô; điện thoại gửi trước các ô 300, 600, 900 m phía trước trên tuyến.
- Bản đồ xoay theo hướng di chuyển. Canvas của Lite Wearable không có `rotate`, nên phép xoay tính cho từng điểm.
- Mũi tên vị trí cố định tại (204, 248); bản đồ dịch chuyển bên dưới.
- Mức phóng tăng dần từ 0,8 lên 1,7 px/m khi còn dưới 250 m tới điểm rẽ.
- Chi tiết bản tin: `docs/api/protocol.md`. Lý do chọn phương án: `so-sanh-phuong-an-ban-do.md`.

## 5. API key

- Key đặt trong `android-app/local.properties`, đọc vào `BuildConfig`, không đưa lên Git.
- VIETMAP chỉ giới hạn key theo domain, IP, từng API và hạn mức; không giới hạn theo package name.
- Trước khi phát hành cho người khác: đặt proxy giữ key. Dùng cá nhân: đặt hạn mức ngày cho key.
