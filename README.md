# FitMap Navigation

Ứng dụng dẫn đường cá nhân: điện thoại Android tính tuyến và định vị, Huawei Watch Fit 4 hiển thị bản đồ, tuyến đường và vị trí theo thời gian thực.

## Trạng thái

| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| P0 | Nghiên cứu khả thi, kiểm tra môi trường | Xong phần nghiên cứu. Phần cài thử lên đồng hồ chờ thiết bị thật |
| P1 | Mã nguồn thử kết nối điện thoại – đồng hồ | Đã viết. Lõi Kotlin biên dịch được và qua 22 test; phần Android và hai ứng dụng đồng hồ chưa dựng, chưa chạy trên thiết bị |
| P2 | Trình mô phỏng hai thiết bị trên trình duyệt | Chạy được, đã kiểm thử tự động |
| P3 | Tích hợp VIETMAP, bản đồ nền, giọng nói | Chưa làm. Đã có lớp gọi API VIETMAP trong `android-app/core` |
| P4 | Bản đồ trên đồng hồ | Phần vẽ và đồng bộ đã chạy trong trình mô phỏng; chưa chạy trên đồng hồ |
| P5 | Kiểm thử thực tế, tối ưu | Chưa làm |

Chưa có APK và HAP: môi trường viết mã không có Android SDK, DevEco Studio và không truy cập được kho Maven.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `docs/research/` | Kết quả nghiên cứu Watch Fit 4, Wear Engine, VIETMAP, phương án miễn phí; mỗi kết luận kèm nguồn và mức xác minh |
| `docs/architecture/` | Kiến trúc; so sánh ba phương án hiển thị bản đồ |
| `docs/api/protocol.md` | Giao thức đồng bộ điện thoại – đồng hồ |
| `docs/guides/` | Đăng ký API key; cài đặt lên điện thoại và đồng hồ |
| `docs/testing/` | Báo cáo kiểm thử, ảnh chụp trình mô phỏng |
| `shared/` | Mô-đun JavaScript dùng chung: hình học, giao thức, bám tuyến, trạng thái và phần vẽ của đồng hồ |
| `shared/protocol/test-vectors.json` | Dữ liệu đối chiếu cho bản Kotlin |
| `android-app/` | Ứng dụng Android (Kotlin, Compose) và lõi thuần Kotlin |
| `watch-probe/` | Ứng dụng Lite Wearable thử năng lực của đồng hồ |
| `watch-app/` | Ứng dụng dẫn đường trên đồng hồ |
| `simulator/` | Mã nguồn trình mô phỏng và `MockProvider` |
| `prototype/index.html` | Trình mô phỏng đã đóng gói thành một tệp |
| `scripts/`, `tests/` | Script dựng, kiểm thử |

## Chạy trình mô phỏng trên localhost

```
npm install
npm run build:simulator
npm run serve
```

Mở http://localhost:8080. Cũng có thể mở thẳng `prototype/index.html`.

## Kiểm thử

```
npm test
node scripts/check-simulator.mjs
node watch-app/tools/check-page.mjs
KOTLINC=<thư mục kotlinc> android-app/tools/core-test-kotlinc.sh
```

`check-simulator.mjs` cần Chrome; đặt biến `CHROME` nếu Chrome không nằm ở `/usr/bin/google-chrome`.

## Sau khi sửa `shared/`

```
npm test
npm run vectors
npm run sync:watch
npm run build:simulator
```

## Nguồn dữ liệu

- Trình mô phỏng dùng mạng lưới đường mô phỏng; tên đường theo khu vực Láng (Hà Nội), hình học không phải bản đồ thật.
- Hình học đường gửi sang đồng hồ trong ứng dụng thật lấy từ OpenStreetMap (© những người đóng góp cho OpenStreetMap, giấy phép ODbL).
- `watch-app/.../wearengine/wearengine.js` là tệp của Huawei, chép từ kho mẫu `Explore-In-HMOS-Wearable/sportwatch-moveo`.
