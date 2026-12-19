# Giao thức đồng bộ điện thoại – đồng hồ (phiên bản 1)

Mã tham chiếu: `shared/codec.js`, `shared/phone-sync.js`, `shared/watch-state.js`. Bản Kotlin phải cho kết quả trùng với `shared/protocol/test-vectors.json`.

## 1. Kênh truyền

| Nội dung | Giá trị | Ghi chú |
|---|---|---|
| Kênh | Wear Engine P2P, bản tin dạng dữ liệu | `P2pClient.send` phía Android, `wearengine.js` phía đồng hồ |
| Kích thước khung tối đa | 900 byte | Nằm dưới giới hạn 1 KB (nguồn cộng đồng); đo lại ở P1 |
| Bộ ký tự | ASCII | Ký tự có dấu mã hóa `\uXXXX`, số ký tự = số byte |
| Bản tin dài hơn 1 khung | Chia khung | `#<xfer>,<i>,<n>,<crc32>;<dữ liệu>` |
| Kiểm tra toàn vẹn | CRC-32 (IEEE) trên toàn bộ JSON | Sai CRC: bỏ cả bản tin |
| Khung thiếu | Hết hạn sau 15 s | Bộ ghép khung tự xóa |

## 2. Hệ tọa độ

- Gốc tọa độ `la`, `lo` (độ × 10⁶) gửi trong `NAVIGATION_START`.
- Mọi vị trí là mét nguyên trong hệ phẳng quanh gốc: `x` hướng Đông, `y` hướng Bắc (`shared/geo.js`, `makeProjector`).
- Chuỗi điểm nén: `[x0, y0, dx1, dy1, dx2, dy2, ...]`.
- Ô bản đồ: hình vuông cạnh `z` mét (mặc định 400). Ô `(tx, ty)` phủ `x ∈ [tx·z, (tx+1)·z)`, `y ∈ [ty·z, (ty+1)·z)`. Tọa độ trong `MAP_DATA` tính từ góc ô.

## 3. Bản tin

Mọi bản tin có `v` (phiên bản, = 1) và `t` (loại). `r` là mã tuyến.

| Loại | `t` | Chiều | Trường |
|---|---|---|---|
| CONNECTION_STATUS | `CS` | ĐT → ĐH | `gps` 1/0 |
| NAVIGATION_START | `NS` | ĐT → ĐH | `r`, `la`, `lo`, `z`, `vh` (`motorcycle`/`car`), `dn` tên điểm đến |
| ROUTE_DATA | `RD` | ĐT → ĐH | `r`, `p` chuỗi điểm nén, `m` `[[chỉ số điểm, mã rẽ, chỉ số tên]]`, `n` bảng tên đường, `td` mét, `tt` giây |
| MAP_DATA | `MD` | ĐT → ĐH | `r`, `tx`, `ty`, `z`, `n` bảng tên, `w` `[[lớp đường, chỉ số tên, x0, y0, dx, dy, ...]]` |
| LOCATION_UPDATE | `LU` | ĐT → ĐH | `r`, `s`, `x`, `y`, `b`, `k`, `a`, `d`, `rd`, `rt`, `g`, `o` |
| MANEUVER_UPDATE | `MU` | ĐT → ĐH | `r`, `sg` mã rẽ, `st` tên đường sắp rẽ, `d` mét, `al` 1 = rung báo |
| ROUTE_RECALCULATION | `RR` | ĐT → ĐH | `r` mã tuyến mới |
| NAVIGATION_STOP | `NX` | ĐT → ĐH | – |
| ARRIVAL | `AR` | ĐT → ĐH | `r` |
| SYNC_REQUEST | `SQ` | ĐH → ĐT | `r`, `tl` `[[tx, ty]]` (tùy chọn: chỉ xin các ô này) |
| COMMAND | `CM` | ĐH → ĐT | `c`: `STOP`, `MUTE`, `UNMUTE` |

Trường của `LOCATION_UPDATE` so với bản tin mẫu trong yêu cầu:

| Khóa | Tên đầy đủ | Đơn vị |
|---|---|---|
| `r` | routeId | – |
| `s` | sequence | tăng dần trong một tuyến |
| `x`, `y` | latitude, longitude | mét trong hệ phẳng |
| `b` | bearing | độ, 0 = Bắc |
| `k` | speedKmh | km/h |
| `a` | quãng đường đã đi trên tuyến | mét |
| `d` | distanceToTurn | mét |
| `rd` | remainingDistance | mét |
| `rt` | remainingTime | giây; đồng hồ tự tính giờ đến = giờ hiện tại + `rt` |
| `g` | GPS hợp lệ | 1/0 |
| `o` | đang lệch tuyến | 1 nếu có |

Lớp đường trong `MAP_DATA`: 0 = trục chính, 1 = đường nhánh, 2 = ngõ.

Mã rẽ (`sg`): −98 quay đầu, −3 rẽ gắt trái, −2 rẽ trái, −1 chếch trái, 0 đi thẳng, 1 chếch phải, 2 rẽ phải, 3 rẽ gắt phải, 4 đến nơi, 5 điểm dừng, 6 vòng xuyến, −7 đi về bên trái, 7 đi về bên phải.

## 4. Trình tự

| Tình huống | Điện thoại gửi | Đồng hồ |
|---|---|---|
| Bắt đầu hành trình | `NS` → `RD` → `MD` (tối đa 9 ô quanh điểm xuất phát và phía trước) | Xóa dữ liệu cũ, màn hình Đang định vị GPS |
| Mỗi lần định vị (1 giây) | `LU`; `MU` khi đổi điểm rẽ hoặc còn dưới 150 m; `MD` cho ô mới (tối đa 2 ô/lần) | Màn hình Đang dẫn đường; nội suy vị trí dọc tuyến giữa hai `LU` |
| Mất GPS | `CS` `gps=0` | Màn hình Đang định vị GPS |
| Lệch tuyến | `RR` → (gọi lại Routing API) → `RD` | Hủy tuyến cũ, giữ ô bản đồ, màn hình Đang tính lại tuyến đường, rung |
| Đến nơi | `AR` | Màn hình Đã đến điểm đích, rung |
| Dừng hành trình | `NX` | Xóa dữ liệu, màn hình Kết thúc hành trình |
| Không nhận bản tin 5 s khi đang dẫn đường | – | Màn hình Mất kết nối |
| Kết nối lại | `NS` → `RD` → `MD` (gửi lại toàn bộ, chống gọi dồn 3 s) | Về màn hình Đang dẫn đường khi nhận `LU` |

## 5. Quy tắc loại bỏ và đồng bộ lại

- `LU` có `s` nhỏ hơn hoặc bằng `s` đã nhận: bỏ.
- Bản tin có `r` khác tuyến hiện tại: bỏ; nếu là `LU` thì đồng hồ gửi `SQ`.
- Nhận `LU` khi chưa có `RD`: đồng hồ gửi `SQ`.
- Thiếu ô bản đồ tại vị trí hiện tại: đồng hồ gửi `SQ` kèm `tl`, tối đa 2 s một lần.
- Hai bên giữ tối đa 16 ô; khi vượt, cùng bỏ ô xa vị trí hiện tại nhất.
- Đổi tuyến (`NS`, `RR`, `NX`): hủy tuyến cũ. `NS` và `NX` hủy cả ô bản đồ.
