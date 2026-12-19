// Chữ hiển thị trên đồng hồ. Ba hàm đầu chép từ shared/navigator.js (đồng hồ không nạp navigator.js
// để tiết kiệm bộ nhớ); tools/check-page.mjs so kết quả với shared/navigator.js và test-vectors.json.
import { SIGN } from '../shared/codec.js';

export function signText(sign) {
  switch (sign) {
    case SIGN.U_TURN: return 'Quay đầu';
    case SIGN.SHARP_LEFT: return 'Rẽ gắt trái';
    case SIGN.LEFT: return 'Rẽ trái';
    case SIGN.SLIGHT_LEFT: return 'Chếch trái';
    case SIGN.KEEP_LEFT: return 'Đi về bên trái';
    case SIGN.CONTINUE: return 'Đi thẳng';
    case SIGN.SLIGHT_RIGHT: return 'Chếch phải';
    case SIGN.RIGHT: return 'Rẽ phải';
    case SIGN.SHARP_RIGHT: return 'Rẽ gắt phải';
    case SIGN.KEEP_RIGHT: return 'Đi về bên phải';
    case SIGN.ROUNDABOUT: return 'Vào vòng xuyến';
    case SIGN.VIA: return 'Điểm dừng';
    case SIGN.FINISH: return 'Đến nơi';
    default: return 'Đi tiếp';
  }
}

export function formatDistance(m) {
  if (m >= 1000) {
    var km = m / 1000;
    return (km >= 10 ? Math.round(km) : Math.round(km * 10) / 10).toString().replace('.', ',') + ' km';
  }
  if (m >= 100) return (Math.round(m / 50) * 50) + ' m';
  return (Math.round(m / 10) * 10) + ' m';
}

export function formatDuration(sec) {
  var min = Math.max(1, Math.round(sec / 60));
  if (min < 60) return min + ' phút';
  var h = Math.floor(min / 60), r = min % 60;
  return h + ' giờ' + (r ? ' ' + r + ' phút' : '');
}

// Giờ:phút theo giờ của đồng hồ tại thời điểm ms.
export function clockText(ms) {
  var d = new Date(ms);
  var h = d.getHours(), m = d.getMinutes();
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

// Dòng hướng dẫn: "Rẽ phải vào Đường Láng".
export function instructionText(sign, street) {
  return signText(sign) + (street ? ' vào ' + street : '');
}

// Dòng tóm tắt: "3,2 km · 12 phút · 08:30" (giờ đến = giờ hiện tại + thời gian còn lại).
export function summaryText(remainingDistance, remainingTime, nowMs) {
  return formatDistance(remainingDistance) + ' · ' + formatDuration(remainingTime) + ' · ' +
    clockText(nowMs + remainingTime * 1000);
}
