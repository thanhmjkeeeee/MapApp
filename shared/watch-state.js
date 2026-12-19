// Máy trạng thái phía đồng hồ: nhận bản tin đã giải mã, giữ tuyến, ô bản đồ, vị trí.
// Dùng chung cho ứng dụng Lite Wearable và trình mô phỏng.
import { T, unpackPoints } from './codec.js';

export var SCREEN = {
  DISCONNECTED: 'DISCONNECTED', // Chưa kết nối điện thoại
  IDLE: 'IDLE',                 // Chờ bắt đầu hành trình
  LOCATING: 'LOCATING',         // Đang định vị GPS
  NAVIGATING: 'NAVIGATING',     // Đang dẫn đường
  RECALCULATING: 'RECALCULATING', // Đang tính lại tuyến đường
  LINK_LOST: 'LINK_LOST',       // Mất kết nối khi đang dẫn đường
  ARRIVED: 'ARRIVED',           // Đã đến điểm đích
  ENDED: 'ENDED'                // Kết thúc hành trình
};

export var LINK_TIMEOUT_MS = 5000; // không nhận bản tin nào trong 5 s khi đang dẫn đường → LINK_LOST
export var MAX_TILES = 16;         // số ô bản đồ giữ trong bộ nhớ đồng hồ (cần đo lại trên thiết bị thật)

export function createWatchState() {
  var s = {
    screen: SCREEN.DISCONNECTED,
    routeId: null,
    lastSeq: -1,
    lastRxAt: 0,
    tileSize: 400,
    vehicle: 'motorcycle',
    destination: '',
    route: null,        // {pts, maneuvers:[{idx,sign,street}], total, time}
    tiles: {},          // 'tx,ty' → {tx, ty, ways:[{cls, name, pts}], at}
    tileCount: 0,
    loc: null,          // {x, y, bearing, speedKmh, gps, along, at}
    prevLoc: null,
    man: null,          // {sign, street, distance}
    remainingDistance: 0,
    remainingTime: 0,
    lastTileReqAt: -1e9,
    dropped: 0,         // số bản tin bị loại do sai tuyến hoặc sai thứ tự
    vibrate: null       // 'TURN' | 'OFF_ROUTE' | 'ARRIVED' – lớp giao diện đọc rồi xóa
  };

  function resetRoute(routeId) {
    s.routeId = routeId;
    s.lastSeq = -1;
    s.route = null;
    s.tiles = {};
    s.tileCount = 0;
    s.loc = null;
    s.prevLoc = null;
    s.man = null;
  }

  // Khi vượt MAX_TILES, bỏ ô xa vị trí hiện tại nhất. Điện thoại áp dụng cùng quy tắc (phone-sync.js)
  // nên hai bên giữ cùng một tập ô; nếu lệch nhau, đồng hồ xin lại ô thiếu bằng SYNC_REQUEST.
  function evictTiles() {
    var cx = s.loc ? s.loc.x : 0, cy = s.loc ? s.loc.y : 0;
    while (s.tileCount > MAX_TILES) {
      var far = null, farD = -1, key;
      for (key in s.tiles) {
        var t = s.tiles[key];
        var dx = (t.tx + 0.5) * s.tileSize - cx, dy = (t.ty + 0.5) * s.tileSize - cy;
        var d = dx * dx + dy * dy;
        if (d > farD) { farD = d; far = key; }
      }
      delete s.tiles[far];
      s.tileCount--;
    }
  }

  // Trả về danh sách bản tin cần gửi ngược lên điện thoại (thường rỗng).
  s.apply = function (m, nowMs) {
    var out = [];
    s.lastRxAt = nowMs;
    if (s.screen === SCREEN.LINK_LOST || s.screen === SCREEN.DISCONNECTED) {
      s.screen = s.routeId && s.route ? SCREEN.NAVIGATING : SCREEN.IDLE;
    }

    switch (m.t) {
      case T.CONNECTION_STATUS:
        if (m.gps === 0 && s.routeId) s.screen = SCREEN.LOCATING;
        return out;

      case T.NAVIGATION_START:
        resetRoute(m.r);
        s.tileSize = m.z || 400;
        s.vehicle = m.vh || 'motorcycle';
        s.destination = m.dn || '';
        s.screen = SCREEN.LOCATING;
        return out;

      case T.ROUTE_RECALCULATION:
        // Tuyến cũ bị hủy; ô bản đồ được giữ lại vì vẫn đúng với khu vực hiện tại.
        s.routeId = m.r;
        s.lastSeq = -1;
        s.route = null;
        s.man = null;
        s.screen = SCREEN.RECALCULATING;
        s.vibrate = 'OFF_ROUTE';
        return out;

      case T.NAVIGATION_STOP:
        resetRoute(null);
        s.screen = SCREEN.ENDED;
        return out;
    }

    // Các bản tin còn lại phải thuộc tuyến hiện tại.
    if (m.r !== s.routeId) {
      s.dropped++;
      // Đồng hồ vừa mở lại hoặc lỡ NAVIGATION_START: xin đồng bộ lại.
      if (m.t === T.LOCATION_UPDATE) out.push({ t: T.SYNC_REQUEST, r: m.r });
      return out;
    }

    switch (m.t) {
      case T.ROUTE_DATA:
        var names = m.n || [], mans = [];
        for (var i = 0; i < m.m.length; i++) {
          mans.push({ idx: m.m[i][0], sign: m.m[i][1], street: names[m.m[i][2]] || '' });
        }
        s.route = { pts: unpackPoints(m.p), maneuvers: mans, total: m.td, time: m.tt };
        if (s.screen === SCREEN.RECALCULATING) s.screen = s.loc ? SCREEN.NAVIGATING : SCREEN.LOCATING;
        break;

      case T.MAP_DATA:
        var key = m.tx + ',' + m.ty, ways = [];
        for (var w = 0; w < m.w.length; w++) {
          var raw = m.w[w];
          var pts = unpackPoints(raw.slice(2));
          for (var k = 0; k < pts.length; k++) { pts[k][0] += m.tx * m.z; pts[k][1] += m.ty * m.z; }
          ways.push({ cls: raw[0], name: (m.n || [])[raw[1]] || '', pts: pts });
        }
        if (!s.tiles[key]) s.tileCount++;
        s.tiles[key] = { tx: m.tx, ty: m.ty, ways: ways, at: nowMs };
        evictTiles();
        break;

      case T.LOCATION_UPDATE:
        if (m.s <= s.lastSeq) { s.dropped++; break; } // bản tin cũ hoặc trùng
        s.lastSeq = m.s;
        if (m.g === 0) { s.screen = SCREEN.LOCATING; break; }
        s.prevLoc = s.loc;
        s.loc = { x: m.x, y: m.y, bearing: m.b, speedKmh: m.k, along: m.a, off: m.o === 1, at: nowMs };
        if (s.man) s.man.distance = m.d;
        s.remainingDistance = m.rd;
        s.remainingTime = m.rt;
        if (!s.route) { out.push({ t: T.SYNC_REQUEST, r: s.routeId }); break; }
        if (s.screen === SCREEN.LOCATING) s.screen = SCREEN.NAVIGATING;
        // Thiếu ô bản đồ ngay tại vị trí hiện tại: xin riêng ô đó, tối đa 2 s một lần.
        var here = s.missingTiles(0);
        if (here.length && nowMs - s.lastTileReqAt >= 2000) {
          s.lastTileReqAt = nowMs;
          out.push({ t: T.SYNC_REQUEST, r: s.routeId, tl: here });
        }
        break;

      case T.MANEUVER_UPDATE:
        s.man = { sign: m.sg, street: m.st || '', distance: m.d };
        if (m.al) s.vibrate = 'TURN';
        break;

      case T.ARRIVAL:
        s.screen = SCREEN.ARRIVED;
        s.vibrate = 'ARRIVED';
        break;
    }
    return out;
  };

  // Gọi định kỳ để phát hiện mất kết nối.
  s.tick = function (nowMs) {
    var active = s.screen === SCREEN.NAVIGATING || s.screen === SCREEN.LOCATING || s.screen === SCREEN.RECALCULATING;
    if (active && nowMs - s.lastRxAt > LINK_TIMEOUT_MS) s.screen = SCREEN.LINK_LOST;
  };

  // Ô bản đồ quanh vị trí hiện tại mà đồng hồ chưa có (dùng trong SYNC_REQUEST).
  s.missingTiles = function (radius) {
    var out = [];
    if (!s.loc) return out;
    var cx = Math.floor(s.loc.x / s.tileSize), cy = Math.floor(s.loc.y / s.tileSize);
    for (var dx = -radius; dx <= radius; dx++) {
      for (var dy = -radius; dy <= radius; dy++) {
        if (!s.tiles[(cx + dx) + ',' + (cy + dy)]) out.push([cx + dx, cy + dy]);
      }
    }
    return out;
  };

  return s;
}
