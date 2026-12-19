# Đăng ký và cấu hình API key

Nguồn và mức xác minh của từng mục: `docs/research/02-vietmap-va-phuong-an-ban-do.md`, mục 5.

## 1. Đăng ký VIETMAP

1. Mở trang đăng ký API key của VIETMAP: https://maps.vietmap.vn/docs/vi/map-api/console/register-api-key/
2. Ô Company Name điền `Individual`, ô Company Email điền email cá nhân.
3. Xác nhận qua email trong 24 giờ. Không có bước duyệt.
4. Tài khoản nhận 2 key: services key (tìm kiếm, tính tuyến) và tilemap key (bản đồ nền).

## 2. Giới hạn key

| Việc | Giá trị đặt |
|---|---|
| Bật API cần dùng | Autocomplete, Place, Reverse, Route |
| Tắt API còn lại | Matrix, TSP, VRP, Isochrone, Match, Static |
| Hạn mức ngày cho từng API | Đặt bằng mức dùng cá nhân, ví dụ 100 lượt/ngày |
| Giới hạn theo package name hoặc SHA | VIETMAP không có tùy chọn này |

Key nằm trong APK có thể bị trích ra. Hạn mức ngày là lớp bảo vệ duy nhất khi dùng cá nhân. Khi phát hành cho người khác, đặt một proxy giữ key.

## 3. Đưa key vào ứng dụng

1. Chép `android-app/local.properties.example` thành `android-app/local.properties`.
2. Điền services key và tilemap key vào các dòng tương ứng.
3. `local.properties` đã nằm trong `.gitignore`.
4. Để trống key: ứng dụng dùng `MockMapProvider`.

## 4. Hạn mức và giá

| Nội dung | Giá trị | Ghi chú |
|---|---|---|
| Tặng khi đăng ký | 60.000 transaction | Chưa rõ cấp một lần hay hằng tháng |
| Hạn mức gói Trial | 500 lượt/ngày mỗi API theo tài liệu; 1.500 theo trang giá | Hai trang mâu thuẫn; thiết kế theo mức 500 |
| Vượt hạn mức | API dừng tới hôm sau, Route trả `OVER_DAILY_LIMIT` | |
| Giá trả phí bậc đầu | 50 VNĐ/transaction | Tới 500.000 transaction/tháng |

## 5. Nguồn miễn phí không cần key

| Việc | Nguồn | Giới hạn |
|---|---|---|
| Hình học đường cho đồng hồ | OpenStreetMap qua Overpass API | Ghi nguồn OpenStreetMap; lưu cache theo ô, không gọi lặp |
| Bản đồ nền | MapLibre Native + OpenFreeMap | Không cần key |
| Tính tuyến | Valhalla trên máy chủ FOSSGIS | Khoảng 1 yêu cầu/giây; profile xe máy ở mức BETA |
| Tìm kiếm | Photon | Chỉ cho tìm kiếm thưa |
