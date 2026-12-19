import test from 'node:test';
import assert from 'node:assert/strict';
import { decodePolyline, encodePolyline, makeProjector, haversine, angleDiff, clipSegment } from '../shared/geo.js';
import { T, SIGN, encodeMessage, createAssembler, crc32, packPoints, unpackPoints, asciiJson } from '../shared/codec.js';
import { createRouteTracker, signFromAngle, formatDistance } from '../shared/navigator.js';
import { createWatchState, SCREEN } from '../shared/watch-state.js';
import { createPhoneSync } from '../shared/phone-sync.js';
import { createMockCity } from '../simulator/src/mock-city.js';

test('polyline: giải mã ví dụ chuẩn của Google và mã hóa ngược lại', () => {
  const s = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  const pts = decodePolyline(s);
  assert.deepEqual(pts, [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  assert.equal(encodePolyline(pts), s);
});

test('projector: sai số so với haversine dưới 0,2 % trong 5 km', () => {
  const p = makeProjector(21.0105, 105.8005);
  const [x, y] = p.toXY(21.04, 105.84);
  const flat = Math.hypot(x, y), real = haversine(21.0105, 105.8005, 21.04, 105.84);
  assert.ok(Math.abs(flat - real) / real < 0.002);
  const [lat, lon] = p.toLatLon(x, y);
  assert.ok(Math.abs(lat - 21.04) < 1e-9 && Math.abs(lon - 105.84) < 1e-9);
});

test('angleDiff, signFromAngle, clipSegment', () => {
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(angleDiff(10, 350), -20);
  assert.equal(signFromAngle(90), SIGN.RIGHT);
  assert.equal(signFromAngle(-90), SIGN.LEFT);
  assert.equal(signFromAngle(5), SIGN.CONTINUE);
  assert.deepEqual(clipSegment(-10, 5, 30, 5, 0, 0, 20, 20), [0, 5, 20, 5]);
  assert.equal(clipSegment(-10, 30, 30, 30, 0, 0, 20, 20), null);
});

test('codec: crc32 khớp giá trị chuẩn, bản tin ngắn đi 1 khung', () => {
  assert.equal(crc32('123456789'), 'cbf43926');
  const frames = encodeMessage({ t: T.LOCATION_UPDATE, r: 'r1', s: 1, x: 10, y: 20 }, 'a', 900);
  assert.equal(frames.length, 1);
  const asm = createAssembler();
  assert.equal(asm.feed(frames[0], 0).x, 10);
});

test('codec: tên đường có dấu thành ASCII và giữ nguyên sau khi giải mã', () => {
  const s = asciiJson({ st: 'Đường Láng' });
  assert.ok(/^[\x00-\x7f]*$/.test(s));
  assert.equal(JSON.parse(s).st, 'Đường Láng');
});

test('codec: bản tin dài chia khung, ghép lại đúng khi khung đến sai thứ tự và trùng', () => {
  const pts = []; for (let i = 0; i < 600; i++) pts.push([i * 17, 5 - i * 9]);
  const msg = { t: T.ROUTE_DATA, r: 'r1', p: packPoints(pts), m: [], n: ['Nguyễn Chí Thanh'], td: 1, tt: 1 };
  const frames = encodeMessage(msg, 'b', 900);
  assert.ok(frames.length > 3);
  for (const f of frames) assert.ok(f.length <= 900);
  const asm = createAssembler();
  const order = frames.map((_, i) => i).reverse();
  let out = null;
  out = asm.feed(frames[order[0]], 0); // gửi trùng khung đầu
  for (const i of order) out = asm.feed(frames[i], 1) || out;
  assert.deepEqual(unpackPoints(out.p), pts);
});

test('codec: khung hỏng bị loại bởi CRC, khung thiếu hết hạn', () => {
  const big = { t: T.MAP_DATA, r: 'r1', tx: 0, ty: 0, z: 400, n: [], w: [[0, 0].concat(new Array(700).fill(7))] };
  const frames = encodeMessage(big, 'c', 900);
  const asm = createAssembler(1000);
  const bad = frames[0].slice(0, -3) + '999';
  asm.feed(bad, 0);
  let out = null;
  for (let i = 1; i < frames.length; i++) out = asm.feed(frames[i], 0);
  assert.equal(out, null);
  assert.equal(asm.stats.crcError, 1);
  asm.feed(frames[0], 5000);
  asm.feed('{"v":1,"t":"CS"}', 9000);
  assert.equal(asm.stats.expired, 1);
});

function drive(city, route, onFix) {
  // Đi dọc tuyến với vận tốc 8 m/s, 1 lần định vị mỗi giây, nhiễu ±3 m xác định.
  let along = 0, k = 0;
  while (along < route.total) {
    let i = 0; while (i < route.cum.length - 2 && route.cum[i + 1] < along) i++;
    const t = (along - route.cum[i]) / (route.cum[i + 1] - route.cum[i]);
    const a = route.pts[i], b = route.pts[i + 1];
    const nx = ((k * 7919) % 7) - 3, ny = ((k * 104729) % 7) - 3;
    onFix({ x: a[0] + t * (b[0] - a[0]) + nx, y: a[1] + t * (b[1] - a[1]) + ny, speed: 8,
      bearing: Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI, accuracy: 5 }, k);
    along += 8; k++;
  }
}

test('tracker: bám tuyến mô phỏng, không báo lệch tuyến, khoảng cách còn lại giảm dần, đến nơi', () => {
  const city = createMockCity();
  const route = city.route({ node: city.startNode }, city.places[1], 'motorcycle');
  assert.ok(route.total > 2000 && route.maneuvers.length >= 3);
  const tr = createRouteTracker(route);
  let last = Infinity, arrived = false, off = 0, maxDev = 0;
  drive(city, route, (fix) => {
    const r = tr.update(fix);
    if (r.offRoute) off++;
    maxDev = Math.max(maxDev, r.distanceFromRoute);
    assert.ok(r.remainingDistance <= last + 6);
    last = r.remainingDistance;
    arrived = arrived || r.arrived;
  });
  assert.equal(off, 0);
  assert.ok(maxDev < 6);
  assert.ok(arrived);
});

test('tracker: báo lệch tuyến sau 3 lần định vị cách tuyến hơn 35 m', () => {
  const city = createMockCity();
  const route = city.route({ node: city.startNode }, city.places[1], 'motorcycle');
  const tr = createRouteTracker(route);
  const a = route.pts[0];
  let res;
  for (let i = 0; i < 5; i++) res = tr.update({ x: a[0] - 60 - i * 8, y: a[1] - 60, speed: 8, bearing: 270, accuracy: 5 });
  assert.equal(res.offRoute, true);
});

test('đồng bộ đầu-cuối: đồng hồ dựng lại đúng tuyến, ô bản đồ, điểm rẽ; chịu được mất và khôi phục kết nối', () => {
  const city = createMockCity();
  const route = city.route({ node: city.startNode }, city.places[1], 'motorcycle');
  const watch = createWatchState();
  const asm = createAssembler();
  let now = 0, linkUp = true, bytes = 0, frames = 0, maxFrame = 0;
  const up = [];
  const sync = createPhoneSync({
    origin: city.origin, tileSize: 400, maxFrame: 900,
    getTile: (tx, ty, z) => city.roadsInTile(tx, ty, z),
    send: (frame) => {
      if (!linkUp) return;
      bytes += frame.length; frames++; maxFrame = Math.max(maxFrame, frame.length);
      const m = asm.feed(frame, now);
      if (m) for (const reply of watch.apply(m, now)) up.push(reply);
    }
  });
  sync.setRoute(route, { vehicle: 'motorcycle', destination: 'Cơ quan' }, false);
  assert.equal(watch.screen, SCREEN.LOCATING);
  assert.deepEqual(watch.route.pts, route.pts.map(p => [Math.round(p[0]), Math.round(p[1])]));
  assert.ok(watch.tileCount >= 4);

  const tr = createRouteTracker(route);
  let sawLost = false, turnAlerts = 0;
  drive(city, route, (fix, k) => {
    now = k * 1000;
    if (k === 40) linkUp = false;
    if (k === 52) { linkUp = true; sync.resync(now); }
    const res = tr.update(fix);
    sync.location(res, fix);
    while (up.length) sync.onWatchMessage(up.shift(), now);
    watch.tick(now);
    if (watch.vibrate === 'TURN') { turnAlerts++; watch.vibrate = null; }
    if (k > 46 && k < 52) { assert.equal(watch.screen, SCREEN.LINK_LOST); sawLost = true; }
    if (k > 54) {
      assert.equal(watch.screen, SCREEN.NAVIGATING);
      assert.ok(Math.abs(watch.loc.x - res.x) <= 1 && Math.abs(watch.loc.y - res.y) <= 1);
      assert.equal(watch.man.sign, res.maneuver.sign);
      assert.equal(watch.man.street, res.maneuver.street);
      const key = Math.floor(res.x / 400) + ',' + Math.floor(res.y / 400);
      assert.ok(watch.tiles[key], 'thiếu ô bản đồ tại vị trí hiện tại ' + key);
    }
  });
  assert.ok(sawLost);
  assert.ok(turnAlerts >= 2);
  assert.ok(maxFrame <= 900);
  assert.ok(watch.tileCount <= 16);
  sync.arrive();
  assert.equal(watch.screen, SCREEN.ARRIVED);
  console.log(`    tuyến ${Math.round(route.total)} m: ${frames} khung, ${bytes} byte, khung lớn nhất ${maxFrame} byte, loại ${watch.dropped} bản tin`);
});

test('đồng hồ loại bản tin cũ và bản tin của tuyến đã hủy', () => {
  const w = createWatchState();
  w.apply({ v: 1, t: T.NAVIGATION_START, r: 'r1', z: 400 }, 0);
  w.apply({ v: 1, t: T.ROUTE_DATA, r: 'r1', p: [0, 0, 0, 100], m: [[1, 4, 0]], n: [''], td: 100, tt: 10 }, 0);
  w.apply({ v: 1, t: T.LOCATION_UPDATE, r: 'r1', s: 5, x: 0, y: 50, b: 0, k: 30, a: 50, d: 50, rd: 50, rt: 5, g: 1 }, 1);
  w.apply({ v: 1, t: T.LOCATION_UPDATE, r: 'r1', s: 4, x: 0, y: 40, b: 0, k: 30, a: 40, d: 60, rd: 60, rt: 6, g: 1 }, 2);
  assert.equal(w.loc.y, 50);
  w.apply({ v: 1, t: T.ROUTE_RECALCULATION, r: 'r2' }, 3);
  assert.equal(w.screen, SCREEN.RECALCULATING);
  const replies = w.apply({ v: 1, t: T.LOCATION_UPDATE, r: 'r1', s: 6, x: 0, y: 60, b: 0, k: 30, a: 60, d: 40, rd: 40, rt: 4, g: 1 }, 4);
  assert.equal(w.loc.y, 50);
  assert.equal(replies[0].t, T.SYNC_REQUEST);
  assert.equal(w.dropped, 2);
});

test('formatDistance', () => {
  assert.equal(formatDistance(3240), '3,2 km');
  assert.equal(formatDistance(152), '150 m');
  assert.equal(formatDistance(48), '50 m');
});
