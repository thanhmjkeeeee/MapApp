// Giao thức đồng bộ điện thoại ↔ đồng hồ, phiên bản 1. Đặc tả: docs/api/protocol.md
// Bản tin là JSON khóa ngắn, chỉ chứa ký tự ASCII (ký tự có dấu được mã hóa \uXXXX)
// nên số ký tự = số byte khi truyền qua Wear Engine.

export var PROTOCOL_VERSION = 1;

export var T = {
  CONNECTION_STATUS: 'CS',
  NAVIGATION_START: 'NS',
  ROUTE_DATA: 'RD',
  MAP_DATA: 'MD',
  LOCATION_UPDATE: 'LU',
  MANEUVER_UPDATE: 'MU',
  ROUTE_RECALCULATION: 'RR',
  NAVIGATION_STOP: 'NX',
  ARRIVAL: 'AR',
  SYNC_REQUEST: 'SQ',   // đồng hồ → điện thoại: yêu cầu gửi lại trạng thái
  COMMAND: 'CM'         // đồng hồ → điện thoại: dừng hành trình, tắt/bật tiếng
};

// Mã hướng rẽ. Dùng bộ hằng số của GraphHopper vì phản hồi VIETMAP Route v4 có cùng cấu trúc
// (tài liệu VIETMAP chỉ cho thấy 0, 2, 4). Phải đối chiếu với phản hồi thật trước khi dùng ở P3.
export var SIGN = {
  U_TURN: -98, SHARP_LEFT: -3, LEFT: -2, SLIGHT_LEFT: -1, CONTINUE: 0,
  SLIGHT_RIGHT: 1, RIGHT: 2, SHARP_RIGHT: 3, FINISH: 4, VIA: 5, ROUNDABOUT: 6,
  KEEP_LEFT: -7, KEEP_RIGHT: 7
};

// Kích thước tối đa của một khung tin (byte). Giá trị thật phải đo trên Watch Fit 4 ở P1;
// 900 được chọn để nằm dưới giới hạn 1 KB mà tài liệu Wear Engine nêu cho bản tin P2P.
export var DEFAULT_MAX_FRAME = 900;

var CRC_TABLE = null;
function crcTable() {
  if (CRC_TABLE) return CRC_TABLE;
  CRC_TABLE = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c >>> 0;
  }
  return CRC_TABLE;
}

// CRC-32 (IEEE) trên chuỗi ASCII, trả về 8 ký tự hex.
export function crc32(str) {
  var t = crcTable(), c = 0xFFFFFFFF;
  for (var i = 0; i < str.length; i++) c = t[(c ^ str.charCodeAt(i)) & 0xFF] ^ (c >>> 8);
  var h = ((c ^ 0xFFFFFFFF) >>> 0).toString(16);
  while (h.length < 8) h = '0' + h;
  return h;
}

// Không dùng RegExp: máy JS của Lite Wearable không chắc có RegExp (nguồn cộng đồng cho biết
// trang JS dùng RegExp bị từ chối khi cài với mã lỗi 34). Vòng lặp ký tự cho kết quả y hệt
// bản .replace(/[\u0080-\uffff]/g, …) trước đây, nên test-vectors.json không đổi.
export function asciiJson(obj) {
  var s = JSON.stringify(obj);
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i);
    if (code < 0x80) {
      out += s.charAt(i);
    } else {
      var h = code.toString(16);
      while (h.length < 4) h = '0' + h;
      out += '\\u' + h;
    }
  }
  return out;
}

// Mã hóa một bản tin thành danh sách khung. Bản tin ngắn → 1 khung JSON.
// Bản tin dài → nhiều khung dạng `#<xfer>,<i>,<n>,<crc32>;<dữ liệu>`.
export function encodeMessage(msg, xferId, maxFrame) {
  var max = maxFrame || DEFAULT_MAX_FRAME;
  msg.v = PROTOCOL_VERSION;
  var body = asciiJson(msg);
  if (body.length <= max) return [body];
  var crc = crc32(body);
  var room = max - 40;
  var n = Math.ceil(body.length / room);
  var frames = [];
  for (var i = 0; i < n; i++) {
    frames.push('#' + xferId + ',' + i + ',' + n + ',' + crc + ';' + body.substr(i * room, room));
  }
  return frames;
}

// Bộ ghép khung phía nhận. feed(frame, nowMs) trả về bản tin hoàn chỉnh hoặc null.
export function createAssembler(timeoutMs) {
  var ttl = timeoutMs || 15000;
  var pending = {};
  var stats = { ok: 0, crcError: 0, parseError: 0, expired: 0 };

  function parse(body) {
    try {
      var m = JSON.parse(body);
      if (!m || m.v !== PROTOCOL_VERSION || !m.t) { stats.parseError++; return null; }
      stats.ok++;
      return m;
    } catch (e) {
      stats.parseError++;
      return null;
    }
  }

  return {
    stats: stats,
    feed: function (frame, nowMs) {
      var id;
      for (id in pending) {
        if (nowMs - pending[id].at > ttl) { delete pending[id]; stats.expired++; }
      }
      if (frame.charAt(0) !== '#') return parse(frame);
      var sep = frame.indexOf(';');
      if (sep < 0) { stats.parseError++; return null; }
      var head = frame.substring(1, sep).split(',');
      if (head.length !== 4) { stats.parseError++; return null; }
      id = head[0];
      var i = parseInt(head[1], 10), n = parseInt(head[2], 10);
      var p = pending[id];
      if (!p || p.n !== n || p.crc !== head[3]) {
        p = pending[id] = { n: n, crc: head[3], parts: [], got: 0, at: nowMs };
      }
      if (p.parts[i] === undefined) { p.parts[i] = frame.substring(sep + 1); p.got++; }
      p.at = nowMs;
      if (p.got < n) return null;
      delete pending[id];
      var body = p.parts.join('');
      if (crc32(body) !== p.crc) { stats.crcError++; return null; }
      return parse(body);
    },
    reset: function () { pending = {}; }
  };
}

// Nén chuỗi điểm [[x,y],...] (mét, số nguyên) thành mảng phẳng [x0,y0,dx1,dy1,...].
export function packPoints(pts) {
  var out = [], px = 0, py = 0;
  for (var i = 0; i < pts.length; i++) {
    var x = Math.round(pts[i][0]), y = Math.round(pts[i][1]);
    out.push(x - px, y - py);
    px = x; py = y;
  }
  return out;
}

export function unpackPoints(flat) {
  var out = [], x = 0, y = 0;
  for (var i = 0; i + 1 < flat.length; i += 2) {
    x += flat[i]; y += flat[i + 1];
    out.push([x, y]);
  }
  return out;
}
