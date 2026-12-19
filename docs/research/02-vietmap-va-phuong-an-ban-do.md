# 02 — VIETMAP và phương án bản đồ cho FitMap Navigation

Ngày tra cứu: 2026-12-17. Phạm vi: API và SDK VIETMAP, giá, điều khoản, phương án miễn phí dự phòng sau interface `MapProvider`.

Quy ước cột `Mức xác minh`: `Tài liệu chính thức` (đọc từ trang của nhà cung cấp), `Mã nguồn chính thức` (đọc từ kho mã hoặc gói nhị phân trong kho chính thức), `Nguồn cộng đồng`, `Chưa xác minh được`.

## Kết luận chính

- Bản đồ nền trên điện thoại: dùng style vector VIETMAP (`/maps/styles/{tm|lm|dm|hm}/style.json`) với tilemap key. Dự phòng: MapLibre Native Android + style OpenFreeMap (miễn phí, không cần key).
- Tìm kiếm: VIETMAP Autocomplete v4 (có `focus`) → Place v4 lấy `lat`, `lng`. Dự phòng: Photon (chỉ cho tìm kiếm thưa). Không dùng Nominatim cho autocomplete vì chính sách cấm.
- Định tuyến: VIETMAP Route v4 `vehicle=motorcycle` hoặc `vehicle=car`. Dự phòng: Valhalla trên máy chủ FOSSGIS (`motor_scooter`, `motorcycle`, `auto`). OSRM demo, GraphHopper gói miễn phí và openrouteservice không có profile xe máy.
- Hình học đường gửi sang đồng hồ: lấy từ OpenStreetMap qua Overpass API, lưu cache theo ô lưới trên điện thoại. ODbL cho phép sao chép, truyền, chỉnh sửa khi có ghi nguồn. Không trích hình học đường từ tile VIETMAP để chuyển tiếp vì chưa đọc được điều khoản VIETMAP.
- Polyline tuyến đường gửi sang đồng hồ: lấy từ `paths[].points` của Route v4. Điều khoản VIETMAP về chuyển tiếp dữ liệu sang thiết bị khác chưa đọc được.
- Route v4: `GET https://maps.vietmap.vn/api/route/v4`. Tham số tuyến thay thế tên là `alternative` (không có `s`). Bảng mã `sign` chỉ có trên Figma, không đọc được.
- Hạn mức miễn phí: tài khoản mới nhận 60.000 transaction, không cần thẻ. Tài liệu ghi 500 request/ngày/API cho gói Trial, trang giá ghi 1.500 transaction/ngày. Thiết kế theo mức 500.
- Cá nhân đăng ký được: điền `Individual` vào ô Company Name, không có bước duyệt.
- Tài liệu VIETMAP yêu cầu services key chỉ đặt ở backend, nhưng ví dụ Navigation SDK Android lại truyền `apikey` trong ứng dụng. Key chỉ giới hạn được theo domain, IP, từng API, hạn mức; không có giới hạn theo package name hay SHA.
- SDK Android VIETMAP phát hành dạng AAR nhị phân qua JitPack, không có tệp giấy phép. Thư viện gốc là MapLibre Native (`libmapbox-gl.so`).

## 1. VIETMAP Routing API v4

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Endpoint, phương thức | `GET https://maps.vietmap.vn/api/route/v4` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/route-version/route-v4/ |
| Loại phương tiện | `vehicle` bắt buộc, nhận `car`, `motorcycle`, `truck`, `container` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/route-version/route-v4/ |
| Thứ tự tọa độ | `point=lat,lng`, lặp lại tham số cho từng điểm, tối thiểu 2 điểm | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/route-version/route-v4/ |
| Tuyến thay thế | `alternative` (boolean, mặc định `false`) | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/route-version/route-v4/index.txt |
| Mã hóa hình học | `points_encoded=true` trả chuỗi Google polyline 5. `false` trả GeoJSON LineString `[lon, lat]` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/route-version/route-v4/index.txt |
| Đơn vị | `distance` tính bằng mét, `time` tính bằng mili giây | Tài liệu chính thức | https://maps.vietmap.vn/docs/map-api/route-version/route-v4/ |
| `bbox` | `[minLon, minLat, maxLon, maxLat]` | Tài liệu chính thức | https://maps.vietmap.vn/docs/map-api/route-version/route-v4/ |
| `interval` | 2 chỉ số trong mảng điểm đã giải mã: đầu và cuối đoạn của bước chỉ dẫn | Tài liệu chính thức | https://maps.vietmap.vn/docs/map-api/route-version/route-v4/ |
| Số điểm tối đa | Phụ thuộc gói dịch vụ, vượt thì trả `MAX_POINTS_EXCEED`. Không có con số | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/routing.txt |
| Bảng mã `sign` | Tài liệu chỉ dẫn link Figma. Figma chặn truy cập tự động nên không đọc được | Chưa xác minh được | https://www.figma.com/design/rWyQ5TNtt6E5l8tPEE9Tkl/VietMap-navigation-symbol?node-id=354-4 |
| Giá trị `sign` thấy trong ví dụ | `0`, `2`, `4`. Ví dụ Route v3 có bước `sign: 4` với `text` là điểm đích | Tài liệu chính thức | https://maps.vietmap.vn/docs/map-api/route-version/route-v3/ |
| Loại key | Route v4 dùng services key. Tilemap key gọi Route v4 trả `423` | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/routing.txt |
| Tính transaction | 1 request = `⌊số điểm/5⌋ + 1` transaction. 2 điểm = 1 transaction | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/request-to-transaction/ |

Ví dụ request cho xe máy (ghép từ tham số đã xác minh, tọa độ lấy từ ví dụ của tài liệu):

```
GET https://maps.vietmap.vn/api/route/v4?apikey={apikey}&point=18.7338,105.6209&point=17.75697,106.12351&vehicle=motorcycle&points_encoded=true&alternative=false
```

### Mã `sign` tham chiếu từ GraphHopper

Cấu trúc response của VIETMAP (`paths`, `weight`, `transfers`, `snapped_waypoints`, `instructions[].sign`, `interval`, `street_name`, `last_heading`) trùng tên trường với GraphHopper. Bảng dưới là hằng số của GraphHopper. Việc VIETMAP dùng đúng bảng này là suy luận, cần đối chiếu bằng response thật trước khi dùng.

| `sign` | Hằng số GraphHopper | Mức xác minh với VIETMAP | Nguồn |
|---|---|---|---|
| -99 | `UNKNOWN` | Chưa xác minh được | https://github.com/graphhopper/graphhopper/blob/master/web-api/src/main/java/com/graphhopper/util/Instruction.java |
| -98 | `U_TURN_UNKNOWN` | Chưa xác minh được | như trên |
| -8 | `U_TURN_LEFT` | Chưa xác minh được | như trên |
| -7 | `KEEP_LEFT` | Chưa xác minh được | như trên |
| -6 | `ROUNDABOUT_EXIT` | Chưa xác minh được | như trên |
| -3 | `TURN_SHARP_LEFT` | Chưa xác minh được | như trên |
| -2 | `TURN_LEFT` | Chưa xác minh được | như trên |
| -1 | `TURN_SLIGHT_LEFT` | Chưa xác minh được | như trên |
| 0 | `CONTINUE_ON_STREET` | Chưa xác minh được | như trên |
| 1 | `TURN_SLIGHT_RIGHT` | Chưa xác minh được | như trên |
| 2 | `TURN_RIGHT` | Chưa xác minh được | như trên |
| 3 | `TURN_SHARP_RIGHT` | Chưa xác minh được | như trên |
| 4 | `FINISH` | Chưa xác minh được | như trên |
| 5 | `REACHED_VIA` | Chưa xác minh được | như trên |
| 6 | `ROUNDABOUT_USE` | Chưa xác minh được | như trên |
| 7 | `KEEP_RIGHT` | Chưa xác minh được | như trên |
| 8 | `U_TURN_RIGHT` | Chưa xác minh được | như trên |
| 9 | `FERRY` | Chưa xác minh được | như trên |

## 2. VIETMAP Autocomplete, Place, Geocode, Reverse

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Autocomplete | `GET https://maps.vietmap.vn/api/autocomplete/v4` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/autocomplete-version/autocomplete-v4/ |
| Place (chi tiết) | `GET https://maps.vietmap.vn/api/place/v4`, tham số `refid` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/place-v4/ |
| Geocode (Search) | `GET https://maps.vietmap.vn/api/search/v4` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/geocode-version/geocode-v4/ |
| Reverse | `GET https://maps.vietmap.vn/api/reverse/v4`, tham số `lat`, `lng` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/reverse-version/reverse-v4/ |
| Ưu tiên theo vị trí | `focus=lat,lng` (Autocomplete, Geocode). Lọc vùng tròn bằng `circle_center` + `circle_radius` (mét) | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/autocomplete-version/autocomplete-v4/ |
| Tọa độ trong kết quả | Autocomplete và Geocode không trả tọa độ. Phải gọi Place v4 với `ref_id`. Reverse trả `lat`, `lng` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/place-v4/ |
| Định dạng địa chỉ | `display_type`: `1` mới (2 cấp), `2` cũ (3 cấp), `5` mới kèm `data_old`, `6` cũ kèm `data_new`. Tài liệu khuyến nghị `5` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/geocode-version/geocode-v4/ |
| Số kết quả | Tối đa 10 phần tử mỗi response | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/autocomplete-version/autocomplete-v4/ |
| Mã lỗi HTTP | `200` thành công. `401` key sai hoặc thiếu. `423` vượt hạn mức hoặc API chưa bật cho key | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/reverse-version/reverse-v4/ |
| Khuyến nghị gọi Autocomplete | Gửi từ 2 ký tự, debounce 200–300 ms, hủy request đang chạy, chỉ gọi Place một lần sau khi chọn | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/autocomplete-version/autocomplete-v4/ |
| Endpoint đời cũ | Mã demo năm 2019 dùng `/api/route`, `/api/autocomplete`, `/api/reverse`, `/tm/{z}/{x}/{y}.png`. Không dùng cho dự án mới | Mã nguồn chính thức | https://github.com/vietmap-company/maps-api-demo |

## 3. VIETMAP Tile Map

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Style vector | `https://maps.vietmap.vn/maps/styles/{tm\|lm\|dm\|hm}/style.json?apikey={apikey}` (`tm` Street, `lm` Light, `dm` Dark, `hm` Hybrid) | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/tilemap/ |
| Raster vệ tinh | `https://maps.vietmap.vn/maps/tiles/st/{z}/{x}/{y}.png?apikey={apikey}` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/tilemap/ |
| Lớp giao thông | Style `https://maps.vietmap.vn/maps/styles/tf/style.json?apikey={apikey}`. Tile `https://maps.vietmap.vn/maps/tiles/tf/{z}/{x}/{y}.pbf?apikey={apikey}`, maxzoom 15, source layer `jam` | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/map-display.txt |
| URL tile vector của bản đồ nền | Tài liệu chỉ công bố `style.json`, không công bố mẫu URL `.pbf` của bản đồ nền | Chưa xác minh được | https://maps.vietmap.vn/docs/vi/map-api/tilemap/ |
| Style trong tài liệu SDK Android | `https://maps.vietmap.vn/api/maps/light/styles.json?apikey=...` (khác mẫu URL ở trang Tilemap) | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/map/ |
| Kích thước tile, dải zoom, `@2x` | Tài liệu không nêu | Chưa xác minh được | https://maps.vietmap.vn/docs/vi/map-api/tilemap/ |
| Loại key | Tilemap key, được đặt trong mã phía client | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/console.txt |
| Tính transaction | 25 request tile = 1 transaction. SDK tự cache, mỗi URL tile chỉ tính một lần | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/request-to-transaction/ |
| Dùng style với MapLibre | Tài liệu ghi MapLibre và Mapbox GL nhận được style VIETMAP. Chưa thử trên MapLibre Native Android bản gốc | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/map-display.txt |

## 4. VIETMAP Android SDK

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Map SDK — tọa độ Gradle | `com.github.vietmap-company:maps-sdk-android:<phiên bản>` | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/map/ |
| Map SDK — phiên bản | Tài liệu ghi `2.0.4` (trang Map) và `2.6.0` (trang Navigation). Tag mới nhất trong kho là `4.1.1` | Mã nguồn chính thức | https://github.com/vietmap-company/maps-sdk-android |
| Thư viện kèm Map SDK | `maps-sdk-plugin-localization-android:2.0.0`, `vietmap-services-geojson-android:1.0.0`, `vietmap-services-turf-android:1.0.2` (cùng group `com.github.vietmap-company`) | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/map/ |
| Repository | `google()`, `mavenCentral()`, `https://plugins.gradle.org/m2`, `https://jitpack.io` | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/map/ |
| minSdk | 24 (đọc từ `AndroidManifest.xml` trong AAR `4.1.1` và AAR navigation `2.5.1`) | Mã nguồn chính thức | https://github.com/vietmap-company/maps-sdk-android |
| Có phải fork MapLibre | Có. AAR chứa `libmapbox-gl.so`, trong đó có ký hiệu `mbgl::android::TileServerOptions::MapLibreConfiguration`. Package Java đổi thành `vn.vietmap.vietmapsdk` | Mã nguồn chính thức | https://github.com/vietmap-company/maps-sdk-android |
| Hình thức phát hành | Kho chỉ chứa tệp `.aar`, `pom.xml`, `jitpack.yml`. Không có mã nguồn | Mã nguồn chính thức | https://github.com/vietmap-company/maps-sdk-android |
| Giấy phép SDK | Kho không có tệp LICENSE. Trang tài liệu không nêu giấy phép | Chưa xác minh được | https://github.com/vietmap-company/maps-sdk-navigation-android |
| Khởi tạo và lớp chính | `Vietmap.getInstance(this)`, `vn.vietmap.vietmapsdk.maps.MapView`, `VietMapGL`, `Style.Builder().fromUri(...)` | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/map/ |
| Lớp offline trong AAR | Có `vn.vietmap.vietmapsdk.offline.OfflineManager` (`createOfflineRegion`, `setMaximumAmbientCacheSize`, `clearAmbientCache`). Tài liệu không hướng dẫn và không nêu quyền dùng offline | Mã nguồn chính thức | https://github.com/vietmap-company/maps-sdk-android |
| Navigation SDK — tọa độ Gradle | `com.github.vietmap-company:maps-sdk-navigation-android:2.3.3`, `com.github.vietmap-company:maps-sdk-navigation-ui-android:2.3.2`, kèm `vietmap-services-core:1.0.0`, `vietmap-services-directions-models:1.0.1`, `vietmap-services-android:1.1.2` | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/navigation/ |
| Navigation SDK — phiên bản mới nhất | Tag `2.6.6` trong kho. Tài liệu chưa cập nhật theo | Mã nguồn chính thức | https://github.com/vietmap-company/maps-sdk-navigation-android |
| Giọng đọc tiếng Việt | Có. `SpeechPlayerProvider(this, "vi", true)`, dùng bộ đọc văn bản của hệ thống. AAR có `translations/vi.json` | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/navigation/ |
| Tìm lại tuyến khi lệch | Có `addOffRouteListener`, `userOffRoute`, `onRerouteAlong`, `onFailedReroute`, `fasterRouteFound`. Mã mẫu coi lệch trên 30 m là lệch tuyến rồi xin tuyến mới | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/navigation/ |
| Dữ liệu tiến trình cho đồng hồ | `addProgressChangeListener` → `onProgressChange`, `SnapToRoute().getSnappedLocation(location, routeProgress)` | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/navigation/ |
| Xin tuyến trong SDK | `NavigationRoute.builder(this).apikey(...).origin(...).destination(...)`. Tài liệu không nêu endpoint HTTP mà SDK gọi, cũng không nêu cách chọn `motorcycle` | Chưa xác minh được | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/navigation/ |
| Chi phí SDK | Tài liệu chỉ yêu cầu API key đăng ký miễn phí. Không nêu phí riêng cho SDK | Tài liệu chính thức | https://maps.vietmap.vn/docs/sdk-mobile/sdk-android/navigation/ |

## 5. Giá, hạn mức, API key VIETMAP

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Gói miễn phí | Tài khoản mới nhận 60.000 transaction (quy đổi 3.000.000 VNĐ), không cần thẻ | Tài liệu chính thức | https://maps.vietmap.vn/web |
| 60.000 transaction cấp một lần hay hằng tháng, có hết hạn không | Không trang nào nêu | Chưa xác minh được | https://maps.vietmap.vn/docs/assets/agents/console.txt |
| Hạn mức Trial theo tài liệu | Reverse, Geocode, Route, Match, Static: 200/phút, 500/ngày. Place, Matrix, TSP, VRP, Isochrone: 100/phút, 500/ngày. Autocomplete: 200/phút, không giới hạn ngày. Tile: tối đa 5.000/phút, mặc định tắt | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/usage-limitation/ |
| Hạn mức Trial theo trang giá | Tile Map không giới hạn. Geocoding, Reverse, Autocomplete, Routing: 1.500 transaction/ngày mỗi loại. Mâu thuẫn với tài liệu | Tài liệu chính thức | https://maps.vietmap.vn/web |
| Khi vượt hạn mức Trial | API tạm dừng tới ngày hôm sau hoặc tới khi nâng cấp. Route trả `OVER_DAILY_LIMIT` | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/usage-limitation/ |
| Giá trả phí | Bậc 1–500.000 transaction/tháng: 50 VNĐ/transaction. Giảm dần tới 24 VNĐ ở bậc 4.500.001–5.000.000. Trên 5.000.000: liên hệ | Tài liệu chính thức | https://maps.vietmap.vn/web |
| Mức nạp tối thiểu, thời hạn transaction đã mua | Trang thanh toán chỉ có ảnh, không đọc được số | Chưa xác minh được | https://maps.vietmap.vn/docs/vi/map-api/console/payment/ |
| Cá nhân đăng ký | Được. Ô Company Name điền `Individual`, Company Email điền email cá nhân. Xác nhận qua email trong 24 giờ. Không có bước duyệt | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/register-api-key/ |
| Số key được cấp | 2 key: services key (consumer `default`) và tilemap key (consumer `public tile`) | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/console.txt |
| Giới hạn key | Theo domain (HTTP referer), danh sách IP, hạn mức theo key hoặc theo IP, bật tắt và đặt quota từng API | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/manage-api-key/ |
| Giới hạn theo package name, SHA | Tài liệu không có tùy chọn này | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/console/manage-api-key/ |
| Vị trí đặt services key | Tài liệu yêu cầu chỉ đặt ở backend. Ví dụ Navigation SDK Android lại truyền `apikey` trong ứng dụng. Tài liệu không giải thích mâu thuẫn này | Tài liệu chính thức | https://maps.vietmap.vn/docs/llms-full.txt |

## 6. Điều khoản sử dụng VIETMAP

Link "Điều khoản dịch vụ" trên trang VIETMAP trỏ tới trang chính sách bảo mật. Trang này chỉ nói về dữ liệu cá nhân và có nhắc tới một bản Terms of Use riêng nhưng không kèm link. Bản điều khoản sử dụng API chưa tìm thấy.

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Lưu cache tile trên máy | Không có điều khoản. Tài liệu kỹ thuật chỉ mô tả SDK tự cache tile | Chưa xác minh được | https://maps.vietmap.vn/web/privacy-policy |
| Lưu kết quả tuyến đường, geocode | Không có điều khoản | Chưa xác minh được | https://maps.vietmap.vn/web/privacy-policy |
| Tải trước một vùng, dùng offline | Không có điều khoản. Tài liệu không nhắc tới bản đồ offline | Chưa xác minh được | https://maps.vietmap.vn/docs/assets/agents/map-display.txt |
| Vẽ lại hoặc chuyển tiếp dữ liệu sang thiết bị khác | Không có điều khoản | Chưa xác minh được | https://maps.vietmap.vn/console/privacy-policy |
| Ghi nguồn | Không có yêu cầu thành văn. Tài liệu chỉ dặn giữ ô attribution khi dùng Leaflet. Chân trang ghi bảo lưu mọi quyền | Tài liệu chính thức | https://maps.vietmap.vn/docs/assets/agents/map-display.txt |
| Trách nhiệm bảo mật key | Người dùng tự bảo mật key, lộ key phải báo VIETMAP | Tài liệu chính thức | https://maps.vietmap.vn/docs/vi/map-api/overview/ |

Hệ quả thiết kế: khi chưa có điều khoản, chỉ dùng dữ liệu VIETMAP theo cách tài liệu mô tả (hiển thị bản đồ, tìm kiếm, xin tuyến). Dữ liệu hình học đường lưu lâu dài và gửi sang đồng hồ lấy từ OpenStreetMap.

## 7. Phương án miễn phí dự phòng

### 7.1 Bản đồ nền

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| MapLibre Native Android | `org.maplibre.gl:android-sdk` trên Maven Central. Ví dụ tài liệu dùng `11.8.0`, changelog trong kho tới `13.8.1`. Khởi tạo `MapLibre.getInstance(this)` | Tài liệu chính thức | https://maplibre.org/maplibre-native/android/examples/getting-started/ |
| MapLibre Native — giấy phép, minSdk | BSD 2-Clause. `minSdk = 23` | Mã nguồn chính thức | https://github.com/maplibre/maplibre-native |
| OpenFreeMap — chi phí, key | Miễn phí, không đăng ký, không API key, không giới hạn số request, cho phép dùng thương mại. Không có SLA | Tài liệu chính thức | https://openfreemap.org/ |
| OpenFreeMap — style | `https://tiles.openfreemap.org/styles/liberty` (có thêm `bright`, `positron`). Schema OpenMapTiles. Dùng được với MapLibre Native | Tài liệu chính thức | https://openfreemap.org/quick_start/ |
| OpenFreeMap — tải offline | Cho phép khi mỗi lượt tải do người dùng khởi động, tối đa 3.000 tile và 50 MB, tối đa 4 request song song, có User-Agent riêng. Thu thập tự động ngoài trường hợp này bị cấm | Tài liệu chính thức | https://openfreemap.org/tos/ |
| OpenFreeMap — ghi nguồn | Bắt buộc. MapLibre tự thêm. Nội dung: OpenFreeMap © OpenMapTiles Data from OpenStreetMap | Tài liệu chính thức | https://openfreemap.org/ |
| Protomaps — tự lưu trữ | Bản dựng planet hằng ngày khoảng 120 GB (zoom 0–15). Cắt vùng bằng công cụ `pmtiles` (lệnh cụ thể chưa đọc được). Bản đồ nền là ODbL Produced Work, phải ghi nguồn OpenStreetMap | Tài liệu chính thức | https://docs.protomaps.com/basemaps/downloads |
| Protomaps — API lưu trữ sẵn | Miễn phí cho mục đích phi thương mại, cần đăng ký key. Trang không nêu hạn mức | Tài liệu chính thức | https://protomaps.com/api |
| PMTiles trên MapLibre Android | Hỗ trợ từ `11.7.0`: `pmtiles://https://...`, `pmtiles://file://...`, `pmtiles://asset://...`. Nguồn PMTiles không hỗ trợ offline pack và cache | Tài liệu chính thức | https://maplibre.org/maplibre-native/android/examples/data/PMTiles/ |
| tile.openstreetmap.org | Tile raster. Cấm tải trước, cấm tính năng tải offline. Bắt buộc User-Agent riêng, cache tối thiểu 7 ngày khi không đọc được header. Không có SLA. Không chọn làm nguồn chính | Tài liệu chính thức | https://operations.osmfoundation.org/policies/tiles/ |

### 7.2 Hình học đường gửi sang đồng hồ

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Giấy phép dữ liệu OSM | ODbL. Được sao chép, phân phối, truyền, chỉnh sửa khi ghi nguồn OpenStreetMap. Cơ sở dữ liệu phái sinh khi phân phối phải theo cùng giấy phép | Tài liệu chính thức | https://www.openstreetmap.org/copyright |
| Vị trí ghi nguồn | Được đặt ở góc bản đồ, cạnh bản đồ hoặc màn hình khởi động. Thông tin giấy phép phải tìm được trong mục About. Không có hướng dẫn riêng cho màn hình nhỏ và cho dữ liệu gửi sang thiết bị khác | Tài liệu chính thức | https://osmfoundation.org/wiki/Licence/Attribution_Guidelines |
| Overpass API — endpoint | `https://overpass-api.de/api/interpreter` | Nguồn cộng đồng | https://wiki.openstreetmap.org/wiki/Overpass_API |
| Overpass API — hạn mức máy chủ chính | Định hướng khoảng 10.000 request/ngày và dưới 1 GB/ngày mỗi người dùng. Hết slot trả HTTP 429. Timeout mặc định 180 giây | Tài liệu chính thức | https://dev.overpass-api.de/overpass-doc/en/preface/commons.html |
| Overpass API — loại ứng dụng | Tài liệu xếp ứng dụng cho người không phải mapper dùng máy chủ công cộng làm backend vào nhóm nên tự dựng máy chủ. Một người dùng với cache theo ô lưới nằm dưới ngưỡng số lượng nêu trên | Tài liệu chính thức | https://dev.overpass-api.de/overpass-doc/en/preface/commons.html |
| Overpass API — cache | Tài liệu không nêu quy định về cache | Tài liệu chính thức | https://dev.overpass-api.de/overpass-doc/en/preface/commons.html |
| Máy chủ Overpass khác | `https://overpass.private.coffee/api/interpreter`: miễn phí, không giới hạn tốc độ theo wiki | Nguồn cộng đồng | https://wiki.openstreetmap.org/wiki/Overpass_API |
| Dữ liệu Việt Nam tải một lần | `vietnam-latest.osm.pbf`, 320 MB, ODbL 1.0, cập nhật gần như hằng ngày. Dùng khi muốn bỏ phụ thuộc Overpass | Tài liệu chính thức | https://download.geofabrik.de/asia/vietnam.html |

### 7.3 Định tuyến

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Valhalla — costing | `auto`, `motor_scooter` (xe ga, xe gắn máy), `motorcycle` (BETA), `bicycle`, `pedestrian`, `truck` | Tài liệu chính thức | https://valhalla.github.io/valhalla/api/route/api-reference/ |
| Valhalla — response | Hình học là polyline độ chính xác 6 chữ số. Maneuver có `type`, `instruction`, `street_names`, `begin_shape_index`, `end_shape_index`, `length`, `time` (giây) | Tài liệu chính thức | https://valhalla.github.io/valhalla/api/route/api-reference/ |
| Valhalla — tiếng Việt | Kho mã có `locales/vi-VN.json`. Trang tài liệu API không liệt kê `vi` | Mã nguồn chính thức | https://github.com/valhalla/valhalla/tree/master/locales |
| Valhalla — máy chủ FOSSGIS | API tại `https://valhalla1.openstreetmap.de`. Miễn phí, theo chính sách dùng hợp lý như máy chủ demo OSRM và Nominatim. Ứng dụng phát hành cho người dùng cuối được đề nghị báo trước và gửi header `X-Client-Id` | Mã nguồn chính thức | https://github.com/valhalla/valhalla#demo-server |
| Valhalla — giới hạn tốc độ | 1 request/người dùng/giây, cho phép dồn 10 request. Người bảo trì cho biết hiện đã siết chặt hơn nhưng không nêu số | Nguồn cộng đồng | https://github.com/valhalla/valhalla/discussions/3373 |
| Valhalla — trang chính sách FOSSGIS | Trang chặn truy cập tự động, không đọc được | Chưa xác minh được | https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen |
| OSRM demo | Chỉ có `car`, `bike`, `foot`. Tối đa 1 request/giây, phải có User-Agent hợp lệ, cấm quét dữ liệu và dùng nặng, phải ghi nguồn kèm link "fix the map" | Tài liệu chính thức | https://map.project-osrm.org/about.html |
| GraphHopper gói Free | 500 credit/ngày, chỉ phi thương mại, tối đa 5 điểm mỗi request. Chỉ có `car`, `bike`, `foot`. `scooter` cần gói trả phí, `motorcycle` cấp theo yêu cầu. Gói Basic 69 EUR/tháng | Tài liệu chính thức | https://www.graphhopper.com/pricing/ |
| GraphHopper — danh sách profile | Như dòng trên | Tài liệu chính thức | https://docs.graphhopper.com/openapi/map-data-and-routing-profiles/openstreetmap/standard-routing-profiles |
| openrouteservice | Profile: đi bộ, xe đạp, ô tô, xe lăn. Không có xe máy. Tối đa 50 điểm mỗi tuyến | Tài liệu chính thức | https://giscience.github.io/openrouteservice/hosted-api-restrictions |
| openrouteservice — quota gói miễn phí | Trang gói dịch vụ không đọc được | Chưa xác minh được | https://openrouteservice.org/plans/ |

### 7.4 Geocode

| Nội dung | Kết luận | Mức xác minh | Nguồn |
|---|---|---|---|
| Nominatim công cộng | Tối đa 1 request/giây. Cấm autocomplete. Cấm truy vấn hệ thống theo lưới. Phải có User-Agent hoặc Referer định danh ứng dụng và ghi nguồn. Ứng dụng phải tắt được dịch vụ mà không cần cập nhật phần mềm. Dữ liệu ODbL | Tài liệu chính thức | https://operations.osmfoundation.org/policies/nominatim/ |
| Nominatim — reverse định kỳ | Request định kỳ từ ứng dụng bị coi là geocode hàng loạt, không khuyến khích. Chỉ gọi khi người dùng thao tác và phải cache | Tài liệu chính thức | https://operations.osmfoundation.org/policies/nominatim/ |
| Photon — máy chủ demo | `https://photon.komoot.io`. Chấp nhận dự án có tìm kiếm rất thưa. Không cam kết sẵn sàng. Phần mềm Apache 2.0, tự dựng được | Mã nguồn chính thức | https://github.com/komoot/photon |
| Photon — tham số API | Trang demo chặn truy cập tự động, chưa đọc được danh sách tham số | Chưa xác minh được | https://photon.komoot.io/ |

## Bảng API VIETMAP

### Route v4 — `GET https://maps.vietmap.vn/api/route/v4`

| Tham số | Kiểu | Bắt buộc | Mặc định | Giá trị, ý nghĩa |
|---|---|---|---|---|
| `apikey` | string | Có | — | Services key |
| `point` | mảng string | Có | — | `lat,lng`, lặp lại cho từng điểm, tối thiểu 2 |
| `vehicle` | string | Có | — | `car`, `motorcycle`, `truck`, `container` |
| `heading` | number | Không | null | Hướng di chuyển 0–360 độ |
| `capacity` | integer | Khi `vehicle=truck` | null | Tổng trọng lượng xe, kg |
| `container_feet` | integer | Không | null | Chiều dài container, feet |
| `time` | string | Không | — | Giờ khởi hành ISO-8601 UTC |
| `avoid` | string | Không | null | Chỉ nhận `ferry` |
| `alternative` | boolean | Không | `false` | Trả thêm tuyến thay thế trong `paths` |
| `annotations` | string | Không | null | `congestion`, `congestion_distance`, `toll`, ngăn bằng dấu phẩy |
| `points_encoded` | boolean | Không | `true` | `true`: polyline 5. `false`: GeoJSON LineString |

| Cấp | Trường response |
|---|---|
| Gốc | `license`, `code`, `messages`, `paths` |
| `paths[]` | `distance` (m), `weight`, `time` (ms), `transfers`, `points_encoded`, `bbox`, `points`, `instructions`, `snapped_waypoints`, `annotations`, `toll_cost`, `tolls` |
| `instructions[]` | `distance` (m), `heading`, `sign`, `interval`, `text`, `time` (ms), `street_name`, `last_heading` |
| `tolls[]` | `id`, `name`, `address`, `type`, `price`, `lat`, `lng` |
| `annotations` | `congestion`, `congestion_distance` |
| Giá trị `code` | `OK`, `INVALID_REQUEST`, `OVER_DAILY_LIMIT`, `MAX_POINTS_EXCEED`, `ERROR_UNKNOWN`, `ZERO_RESULTS` |

Ghi chú: `annotations` chỉ có khi yêu cầu tắc đường, `toll_cost` và `tolls` chỉ có khi yêu cầu `toll`. Ví dụ trong tài liệu bị cắt bớt, không có `messages` và `last_heading`.

### Autocomplete v4 — `GET https://maps.vietmap.vn/api/autocomplete/v4`

| Tham số | Kiểu | Bắt buộc | Ý nghĩa |
|---|---|---|---|
| `apikey` | string | Có | Services key |
| `text` | string | Có | Chuỗi tìm, từ 2 ký tự |
| `focus` | string | Không | `lat,lng` vị trí người dùng, ưu tiên kết quả gần |
| `display_type` | number | Không | `1`, `2`, `3`, `5`, `6` |
| `layers` | string | Không | `POI`, `ADDRESS`, `VILLAGE`, `WARD`, `DIST`, `CITY`, `STREET` |
| `circle_center` | string | Không | Tâm vùng tìm `lat,lng` |
| `circle_radius` | number | Không | Bán kính, mét |
| `cats` | string | Không | Danh sách mã nhóm POI |
| `cityId`, `distId`, `wardId` | number | Không | Lọc theo tỉnh, huyện, xã |
| `admin_new` | boolean | Không | Chọn bộ địa giới mới hoặc cũ khi lọc theo ID |

Response là mảng, mỗi phần tử có: `ref_id`, `distance` (km), `address`, `name`, `display`, `boundaries[]` (`type`, `id`, `name`, `prefix`, `full_name`), `categories`, `entry_points[]` (`ref_id`, `name`), `data_old`, `data_new`.

### Place v4 — `GET https://maps.vietmap.vn/api/place/v4`

| Tham số | Kiểu | Bắt buộc | Ý nghĩa |
|---|---|---|---|
| `apikey` | string | Có | Services key |
| `refid` | string | Có | `ref_id` từ Autocomplete v4 hoặc Geocode v4, giữ nguyên tiền tố `auto:` hoặc `geocode:` |

Response: `display`, `name`, `hs_num`, `street`, `address`, `city_id`, `city`, `district_id`, `district`, `ward_id`, `ward`, `lat`, `lng`.

### Geocode v4 — `GET https://maps.vietmap.vn/api/search/v4`

Tham số: `apikey`, `text` (bắt buộc), `focus`, `display_type`, `layers`, `circle_center`, `circle_radius`, `cats`, `cityId`, `distId`, `wardId`, `admin_new`. Ý nghĩa như Autocomplete v4.

Response là mảng tối đa 10 phần tử, trường như Autocomplete v4. Không có tọa độ.

### Reverse v4 — `GET https://maps.vietmap.vn/api/reverse/v4`

| Tham số | Kiểu | Bắt buộc | Ý nghĩa |
|---|---|---|---|
| `apikey` | string | Có | Services key |
| `lat` | number | Có | Vĩ độ |
| `lng` | number | Có | Kinh độ |
| `display_type` | number | Không | `1`, `2`, `4`, `5`, `6` |

Response là mảng, mỗi phần tử có: `lat`, `lng`, `ref_id`, `distance` (km), `address`, `name`, `display`, `boundaries[]`, `categories`, `entry_points[]`, `data_old`, `data_new`.

### Tile Map

| Loại | URL | Định dạng |
|---|---|---|
| Style vector | `https://maps.vietmap.vn/maps/styles/{tm\|lm\|dm\|hm}/style.json?apikey={apikey}` | Style JSON |
| Raster vệ tinh | `https://maps.vietmap.vn/maps/tiles/st/{z}/{x}/{y}.png?apikey={apikey}` | PNG |
| Style giao thông | `https://maps.vietmap.vn/maps/styles/tf/style.json?apikey={apikey}` | Style JSON |
| Tile giao thông | `https://maps.vietmap.vn/maps/tiles/tf/{z}/{x}/{y}.pbf?apikey={apikey}` | PBF |

## Chi phí vận hành ước tính cho một người dùng

Giá đã xác minh: 50 VNĐ/transaction ở bậc đầu, 60.000 transaction miễn phí cho tài khoản mới. Quy đổi đã xác minh: Route 2 điểm = 1 transaction, Autocomplete, Place, Reverse mỗi request = 1 transaction, 25 tile = 1 transaction.

Giả định sử dụng (tự đặt, không phải số đo): 2 chuyến/ngày, mỗi chuyến 1 lần xin tuyến + 3 lần tìm lại tuyến, 15 request Autocomplete + 1 Place, 300 tile mới.

| Hạng mục | Cách tính | Kết quả |
|---|---|---|
| Transaction mỗi chuyến | 4 (Route) + 16 (tìm kiếm) + 12 (tile) | 32 |
| Transaction mỗi ngày | 32 × 2 | 64 |
| Transaction mỗi tháng | 64 × 30 | 1.920 |
| So với hạn mức Trial 500/ngày/API | Route 8/ngày, Place 2/ngày | Trong hạn mức |
| Chi phí khi phải trả tiền | 1.920 × 50 VNĐ | 96.000 VNĐ/tháng |
| Thời gian dùng hết 60.000 transaction miễn phí | 60.000 ÷ 1.920 | Khoảng 31 tháng, với điều kiện transaction miễn phí không hết hạn |
| Hạn dùng của 60.000 transaction miễn phí | — | Chưa xác minh được |
| Mức nạp tối thiểu | — | Chưa xác minh được |
| Overpass, OpenFreeMap, Valhalla FOSSGIS, Photon demo | Dịch vụ công cộng miễn phí | 0 VNĐ, không có cam kết sẵn sàng |
| Máy chủ riêng | Không cần cho phương án trên | 0 VNĐ |

## Điểm chưa xác minh được

- Bảng mã `sign` của Route v4: chỉ có trên Figma, Figma chặn truy cập tự động. Bảng GraphHopper ở mục 1 là tham chiếu suy luận.
- Bản Điều khoản sử dụng API của VIETMAP: link trên trang chỉ dẫn tới chính sách bảo mật. Chưa có căn cứ về cache, tải trước, chuyển tiếp dữ liệu sang đồng hồ, ghi nguồn.
- 60.000 transaction miễn phí cấp một lần hay hằng tháng, có hết hạn không.
- Hạn mức ngày gói Trial: tài liệu ghi 500, trang giá ghi 1.500.
- Tile cho gói Trial: tài liệu ghi mặc định tắt, trang giá ghi không giới hạn.
- Mức nạp tối thiểu và các gói trong Console: trang chỉ có ảnh. Trang đăng ký Console không đọc được nội dung.
- Services key có được phép đặt trong ứng dụng Android hay không: tài liệu ghi chỉ đặt ở backend, ví dụ SDK làm ngược lại.
- Giới hạn tilemap key theo domain áp dụng thế nào cho ứng dụng Android gốc.
- Giấy phép của Map SDK và Navigation SDK Android.
- Endpoint mà `NavigationRoute` của Navigation SDK gọi, cách chọn `motorcycle` trong SDK.
- Mẫu URL tile vector của bản đồ nền VIETMAP, kích thước tile, dải zoom.
- Style VIETMAP có chạy trên MapLibre Native Android bản gốc hay không: cần thử.
- Số điểm tối đa mỗi request Route v4 theo từng gói.
- Chất lượng tuyến xe máy của Valhalla tại Việt Nam: cần thử thực tế.
- Giới hạn tốc độ hiện hành của máy chủ Valhalla FOSSGIS và nội dung trang chính sách FOSSGIS.
- Quota gói miễn phí của openrouteservice.
- Tham số API của Photon và lệnh `pmtiles extract`.
- Trang GitHub của `maps-sdk-navigation-android` và `maps-sdk-android` không mở được qua công cụ đọc web do giới hạn lượt truy cập của công cụ. Nội dung kho đã đọc trực tiếp bằng `git clone`.
