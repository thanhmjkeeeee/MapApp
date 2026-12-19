// Hình học phẳng cục bộ dùng chung cho điện thoại (mô phỏng), đồng hồ và test.
// Viết theo ES module tối giản: không dùng Map/Set, spread, generator để chạy được trên Lite Wearable.

export var EARTH_R = 6371000;
var DEG = Math.PI / 180;

// Phép chiếu equirectangular quanh điểm gốc: sai số < 0,1 % trong bán kính 20 km.
export function makeProjector(lat0, lon0) {
  var k = Math.cos(lat0 * DEG);
  var m = EARTH_R * DEG;
  return {
    lat0: lat0,
    lon0: lon0,
    toXY: function (lat, lon) {
      return [(lon - lon0) * m * k, (lat - lat0) * m];
    },
    toLatLon: function (x, y) {
      return [lat0 + y / m, lon0 + x / (m * k)];
    }
  };
}

export function haversine(lat1, lon1, lat2, lon2) {
  var dLat = (lat2 - lat1) * DEG;
  var dLon = (lon2 - lon1) * DEG;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function dist(ax, ay, bx, by) {
  var dx = bx - ax, dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

// Góc phương vị (độ, 0 = Bắc, tăng theo chiều kim đồng hồ) của vector A→B trong hệ x Đông, y Bắc.
export function bearing(ax, ay, bx, by) {
  var b = Math.atan2(bx - ax, by - ay) / DEG;
  return b < 0 ? b + 360 : b;
}

// Hiệu góc có dấu b − a trong khoảng (−180, 180]. Dương = lệch phải.
export function angleDiff(a, b) {
  var d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

// Hình chiếu của P lên đoạn AB. t ∈ [0,1], d = khoảng cách từ P tới hình chiếu.
export function projectOnSegment(px, py, ax, ay, bx, by) {
  var dx = bx - ax, dy = by - ay;
  var l2 = dx * dx + dy * dy;
  var t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  var x = ax + t * dx, y = ay + t * dy;
  return { t: t, x: x, y: y, d: dist(px, py, x, y) };
}

// Google Encoded Polyline, độ chính xác 5 chữ số thập phân (định dạng trường `points` của VIETMAP Route v4).
export function decodePolyline(str, precision) {
  var factor = Math.pow(10, precision === undefined ? 5 : precision);
  var out = [], index = 0, lat = 0, lon = 0;
  while (index < str.length) {
    var pair = [0, 0];
    for (var k = 0; k < 2; k++) {
      var result = 0, shift = 0, b;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      pair[k] = (result & 1) ? ~(result >> 1) : (result >> 1);
    }
    lat += pair[0];
    lon += pair[1];
    out.push([lat / factor, lon / factor]);
  }
  return out;
}

export function encodePolyline(points, precision) {
  var factor = Math.pow(10, precision === undefined ? 5 : precision);
  var out = '', pLat = 0, pLon = 0;
  for (var i = 0; i < points.length; i++) {
    var lat = Math.round(points[i][0] * factor), lon = Math.round(points[i][1] * factor);
    out += encodeSigned(lat - pLat) + encodeSigned(lon - pLon);
    pLat = lat; pLon = lon;
  }
  return out;
}

function encodeSigned(v) {
  var n = v < 0 ? ~(v << 1) : (v << 1);
  var s = '';
  while (n >= 0x20) {
    s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  return s + String.fromCharCode(n + 63);
}

// Cắt đoạn AB theo hình chữ nhật [x0,x1]×[y0,y1] (Liang–Barsky). Trả về null nếu nằm ngoài.
export function clipSegment(ax, ay, bx, by, x0, y0, x1, y1) {
  var dx = bx - ax, dy = by - ay, t0 = 0, t1 = 1;
  var p = [-dx, dx, -dy, dy], q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
  for (var i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
    } else {
      var r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
  }
  return [ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy];
}
