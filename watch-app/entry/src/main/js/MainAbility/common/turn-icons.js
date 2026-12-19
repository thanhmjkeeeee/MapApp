// Biểu tượng hướng rẽ vẽ bằng nét (canvas của Lite Wearable không có fill(), không đọc được SVG).
// Mỗi hình là các đường gấp khúc trên lưới 48 × 48, dạng mảng phẳng [x0, y0, x1, y1, ...],
// dựng theo các hình của trình mô phỏng (simulator/src/main.js, ICON). Hình gốc là hướng rẽ phải;
// mã rẽ âm (trừ quay đầu) được lật ngang khi vẽ.
import { SIGN } from '../shared/codec.js';

var STRAIGHT = [[24, 42, 24, 10], [12, 21, 24, 9, 36, 21]];
var RIGHT = [[15, 42, 15, 25, 17, 20, 22, 18, 38, 18], [29, 8, 39, 18, 29, 28]];
var SLIGHT = [[18, 42, 18, 29, 33, 14], [19, 12, 35, 12, 35, 28]];
var SHARP = [[15, 42, 15, 12, 34, 31], [35, 16, 35, 32, 19, 32]];
var UTURN = [[14, 42, 14, 20, 16.6, 13.6, 23, 11, 29.4, 13.6, 32, 20, 32, 35], [24, 27, 32, 36, 40, 27]];
var ROUND = [[24, 42, 24, 31], [33, 10, 34, 19, 25, 18]];
var FINISH = [[24, 43, 15, 32, 11, 22, 12.5, 14, 17, 9, 24, 7, 31, 9, 35.5, 14, 37, 22, 33, 32, 24, 43]];

// Vòng tròn kèm theo hình: [tâm x, tâm y, bán kính] trên lưới 48.
var ROUND_CIRCLE = [24, 22, 9];
var FINISH_CIRCLE = [24, 20, 4.5];

// Các mã rẽ có hình riêng. Mã khác (kể cả 5 – điểm dừng) dùng hình đi thẳng như trình mô phỏng.
export var ICON_SIGNS = [-98, -7, -3, -2, -1, 0, 1, 2, 3, 4, 6, 7];

function shapeOf(sign) {
  if (sign === SIGN.FINISH) return FINISH;
  if (sign === SIGN.U_TURN) return UTURN;
  if (sign === SIGN.ROUNDABOUT) return ROUND;
  var a = sign < 0 ? -sign : sign;
  if (a === 2) return RIGHT;
  if (a === 1 || a === 7) return SLIGHT;
  if (a === 3) return SHARP;
  return STRAIGHT;
}

// Vẽ biểu tượng vào ô vuông cạnh `size` có góc trên trái (x, y). Trả về số đoạn thẳng đã vẽ.
export function drawTurnIcon(ctx, sign, x, y, size, color, lineWidth) {
  var shape = shapeOf(sign);
  var flip = sign < 0 && sign !== SIGN.U_TURN;
  var k = size / 48, segs = 0, i, j, line, gx, circle;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  for (i = 0; i < shape.length; i++) {
    line = shape[i];
    ctx.beginPath();
    for (j = 0; j + 1 < line.length; j += 2) {
      gx = flip ? 48 - line[j] : line[j];
      if (j === 0) ctx.moveTo(x + gx * k, y + line[j + 1] * k);
      else { ctx.lineTo(x + gx * k, y + line[j + 1] * k); segs++; }
    }
    ctx.stroke();
  }
  circle = shape === ROUND ? ROUND_CIRCLE : shape === FINISH ? FINISH_CIRCLE : null;
  if (circle) {
    gx = flip ? 48 - circle[0] : circle[0];
    ctx.beginPath();
    ctx.arc(x + gx * k, y + circle[1] * k, circle[2] * k, 0, 6.2832);
    ctx.stroke();
  }
  return segs;
}
