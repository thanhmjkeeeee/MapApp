// Bộ đồng bộ phía điện thoại: biến trạng thái dẫn đường thành bản tin gửi xuống đồng hồ.
// Bản Kotlin tương ứng: android-app/.../watch/WatchSync.kt
import { T, SIGN, encodeMessage, packPoints } from './codec.js';
import { pointAt } from './watch-renderer.js';

// cfg: { send(frame, type), getTile(tx, ty, size) → [{cls, name, pts}], origin:{lat, lon},
//        tileSize, maxFrame, maxTiles, onCommand(code) }
export function createPhoneSync(cfg) {
  var size = cfg.tileSize || 400;
  var maxTiles = cfg.maxTiles || 16;
  var seq = 0, xfer = 0, route = null, meta = null;
  var sent = {}, sentCount = 0, lastX = 0, lastY = 0, lastMan = -1, alerted = false, lastSyncAt = -1e9, lastRes = null;

  function push(msg) {
    var frames = encodeMessage(msg, (xfer++ % 1296).toString(36), cfg.maxFrame);
    for (var i = 0; i < frames.length; i++) cfg.send(frames[i], msg.t, i === 0 ? frames.length : 0);
  }

  function nameIndex(table, name) {
    var i = table.indexOf(name);
    if (i < 0) { table.push(name); i = table.length - 1; }
    return i;
  }

  function sendStart() {
    push({
      t: T.NAVIGATION_START, r: route.id,
      la: Math.round(cfg.origin.lat * 1e6), lo: Math.round(cfg.origin.lon * 1e6),
      z: size, vh: meta.vehicle, dn: meta.destination
    });
  }

  function sendRoute() {
    var names = [], m = [];
    for (var i = 0; i < route.maneuvers.length; i++) {
      var mv = route.maneuvers[i];
      m.push([mv.idx, mv.sign, nameIndex(names, mv.street)]);
    }
    push({ t: T.ROUTE_DATA, r: route.id, p: packPoints(route.pts), m: m, n: names,
      td: Math.round(route.total), tt: Math.round(route.time) });
    lastMan = -1;
    alerted = false;
  }

  function sendTile(tx, ty) {
    var ways = cfg.getTile(tx, ty, size), names = [], w = [];
    for (var i = 0; i < ways.length; i++) {
      var rel = [];
      for (var k = 0; k < ways[i].pts.length; k++) {
        rel.push([ways[i].pts[k][0] - tx * size, ways[i].pts[k][1] - ty * size]);
      }
      w.push([ways[i].cls, nameIndex(names, ways[i].name)].concat(packPoints(rel)));
    }
    push({ t: T.MAP_DATA, r: route.id, tx: tx, ty: ty, z: size, n: names, w: w });
    var key = tx + ',' + ty;
    if (!sent[key]) sentCount++;
    sent[key] = [tx, ty];
    // Cùng quy tắc với đồng hồ (watch-state.js): vượt giới hạn thì bỏ ô xa vị trí hiện tại nhất.
    while (sentCount > maxTiles) {
      var far = null, farD = -1, k2;
      for (k2 in sent) {
        var dx = (sent[k2][0] + 0.5) * size - lastX, dy = (sent[k2][1] + 0.5) * size - lastY;
        var d = dx * dx + dy * dy;
        if (d > farD) { farD = d; far = k2; }
      }
      delete sent[far];
      sentCount--;
    }
  }

  // Gửi các ô quanh vị trí và các ô tuyến sắp đi qua (300, 600, 900 m phía trước). Tối đa `budget` ô mỗi lần gọi.
  function ensureTiles(x, y, along, budget) {
    var want = [], i, dx, dy;
    var cx = Math.floor(x / size), cy = Math.floor(y / size);
    want.push([cx, cy]);
    for (i = 1; i <= 3; i++) {
      var p = pointAt(route, along + i * 300);
      want.push([Math.floor(p[0] / size), Math.floor(p[1] / size)]);
    }
    for (dx = -1; dx <= 1; dx++) for (dy = -1; dy <= 1; dy++) if (dx || dy) want.push([cx + dx, cy + dy]);
    for (i = 0; i < want.length && budget > 0; i++) {
      if (!sent[want[i][0] + ',' + want[i][1]]) { sendTile(want[i][0], want[i][1]); budget--; }
    }
  }

  var api = {
    // Bắt đầu hành trình hoặc nhận tuyến mới sau khi tính lại.
    setRoute: function (newRoute, newMeta, isRecalculation) {
      route = newRoute;
      if (newMeta) meta = newMeta;
      seq = 0;
      if (!isRecalculation) { sent = {}; sentCount = 0; lastX = route.pts[0][0]; lastY = route.pts[0][1]; sendStart(); }
      sendRoute();
      ensureTiles(route.pts[0][0], route.pts[0][1], 0, 9);
    },

    // res: kết quả của RouteTracker.update; fix: {speed (m/s), bearing}
    location: function (res, fix) {
      if (!route) return;
      lastRes = res;
      lastX = Math.round(res.x); lastY = Math.round(res.y);
      var off = res.distanceFromRoute > 20;
      var msg = {
        t: T.LOCATION_UPDATE, r: route.id, s: ++seq,
        x: Math.round(off ? fix.x : res.x), y: Math.round(off ? fix.y : res.y),
        b: Math.round(off || fix.speed < 1.5 ? fix.bearing : res.routeBearing),
        k: Math.round(fix.speed * 3.6), a: Math.round(res.along),
        d: Math.round(res.distanceToTurn), rd: Math.round(res.remainingDistance), rt: res.remainingTime, g: 1
      };
      if (off) msg.o = 1;
      if (res.maneuverIndex !== lastMan) {
        lastMan = res.maneuverIndex;
        alerted = false;
        push({ t: T.MANEUVER_UPDATE, r: route.id, sg: res.maneuver.sign, st: res.maneuver.street,
          d: Math.round(res.distanceToTurn), al: 0 });
      }
      if (!alerted && res.distanceToTurn < 150 && res.maneuver.sign !== SIGN.CONTINUE) {
        alerted = true; // rung báo sắp rẽ, một lần cho mỗi điểm rẽ
        push({ t: T.MANEUVER_UPDATE, r: route.id, sg: res.maneuver.sign, st: res.maneuver.street,
          d: Math.round(res.distanceToTurn), al: 1 });
      }
      push(msg);
      ensureTiles(res.x, res.y, res.along, 2);
    },

    gpsLost: function () { push({ t: T.CONNECTION_STATUS, gps: 0 }); },

    recalculating: function (newRouteId) {
      route = null;
      push({ t: T.ROUTE_RECALCULATION, r: newRouteId });
    },

    arrive: function () { if (route) push({ t: T.ARRIVAL, r: route.id }); },

    stop: function () { push({ t: T.NAVIGATION_STOP }); route = null; },

    // Gửi lại toàn bộ trạng thái: sau khi kết nối lại hoặc khi đồng hồ yêu cầu. Chống gọi dồn trong 3 s.
    resync: function (nowMs) {
      if (!route || nowMs - lastSyncAt < 3000) return false;
      lastSyncAt = nowMs;
      sent = {}; sentCount = 0;
      sendStart();
      sendRoute();
      var x = lastRes ? lastRes.x : route.pts[0][0], y = lastRes ? lastRes.y : route.pts[0][1];
      ensureTiles(x, y, lastRes ? lastRes.along : 0, 9);
      return true;
    },

    onWatchMessage: function (m, nowMs) {
      if (m.t === T.SYNC_REQUEST && m.tl && route && m.r === route.id) {
        for (var i = 0; i < m.tl.length && i < 9; i++) sendTile(m.tl[i][0], m.tl[i][1]);
      } else if (m.t === T.SYNC_REQUEST) api.resync(nowMs);
      else if (m.t === T.COMMAND && cfg.onCommand) cfg.onCommand(m.c);
    }
  };
  return api;
}
