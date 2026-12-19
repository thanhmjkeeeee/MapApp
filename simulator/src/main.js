// Trình mô phỏng: điện thoại Android và Huawei Watch Fit 4 chạy cùng một hành trình.
// Phía điện thoại và đồng hồ dùng đúng các mô-đun trong shared/ mà ứng dụng thật sử dụng;
// chỉ có GPS, bản đồ (MockProvider) và kênh Bluetooth là mô phỏng.
import { createMockCity } from './mock-city.js';
import { T, SIGN, createAssembler, encodeMessage } from '../../shared/codec.js';
import { createRouteTracker, signText, formatDistance, formatDuration } from '../../shared/navigator.js';
import { createWatchState, SCREEN } from '../../shared/watch-state.js';
import { createPhoneSync } from '../../shared/phone-sync.js';
import { drawWatchMap, pointAt, autoScale, makeView } from '../../shared/watch-renderer.js';
import { dist, bearing, angleDiff } from '../../shared/geo.js';

const $ = (id) => document.getElementById(id);
const city = createMockCity();

// Giả định của kênh truyền mô phỏng. Giá trị thật phải đo trên Watch Fit 4 (P1).
const LINK = { latency: 0.18, bytesPerSec: 3000, maxFrame: 900 };
const WATCH = { W: 408, H: 480, cx: 204, cy: 248, fps: 5, baseScale: 0.8, nearScale: 1.7 };
const START_CLOCK = 8 * 3600 + 5 * 60;
const TYPE_NAME = { CS: 'CONNECTION_STATUS', NS: 'NAVIGATION_START', RD: 'ROUTE_DATA', MD: 'MAP_DATA',
  LU: 'LOCATION_UPDATE', MU: 'MANEUVER_UPDATE', RR: 'ROUTE_RECALCULATION', NX: 'NAVIGATION_STOP',
  AR: 'ARRIVAL', SQ: 'SYNC_REQUEST', CM: 'COMMAND' };

const sim = { t: 0, running: false, mult: 1, gpsLost: false, btLost: false, wrongTurn: false, nextFix: 0 };
const start = city.nodes[city.startNode];
const truth = { x: start.x, y: start.y, bearing: 20, speed: 0, plan: null, nodeIds: [], cls: [], names: [],
  seg: 0, lastNode: city.startNode, off: false };
const phone = { screen: 'home', theme: 'light', vehicle: 'motorcycle', dest: null, preview: null, route: null,
  tracker: null, res: null, resAt: 0, fix: null, gpsOk: true, muted: true, recalcAt: null, pendingId: null,
  caption: '', captionUntil: 0, recents: [], pan: { x: 0, y: 0 }, lastMan: -1, alerted: false };
const link = { down: [], up: [], nextFree: 0, frames: 0, bytes: 0, dropped: 0, lat: [], win: [], log: [], resyncAt: null };
const watch = { state: createWatchState(), asm: createAssembler(), mode: 'map', heading: 20, scale: WATCH.baseScale,
  lastDraw: 0, segs: 0, buzzUntil: 0 };
let routeSeq = 0;

// ---------- Kênh truyền mô phỏng ----------
function logEntry(dir, type, frames) {
  const e = { t: sim.t, dir, type, frames, bytes: 0, lost: false };
  link.log.unshift(e);
  if (link.log.length > 7) link.log.pop();
  return e;
}
function sendDown(frame, type, nframes) {
  let e = link.log[0];
  if (nframes > 0 || !e) e = logEntry('↓', type, nframes);
  e.bytes += frame.length;
  if (sim.btLost) { link.dropped++; e.lost = true; return; }
  const startAt = Math.max(sim.t, link.nextFree);
  link.nextFree = startAt + frame.length / LINK.bytesPerSec;
  link.down.push({ at: link.nextFree + LINK.latency, frame, sentAt: sim.t });
  link.frames++; link.bytes += frame.length;
  link.win.push([sim.t, frame.length]);
}
function sendUp(msg) {
  const frame = encodeMessage(msg, 'w', LINK.maxFrame)[0];
  const e = logEntry('↑', msg.t, 1);
  e.bytes = frame.length;
  if (sim.btLost) { e.lost = true; return; }
  link.up.push({ at: sim.t + LINK.latency, msg });
}
// flush = true khi mô phỏng đang dừng: giao ngay các khung còn trong hàng đợi.
function pumpLink(flush) {
  while (link.down.length && (flush || link.down[0].at <= sim.t)) {
    const f = link.down.shift();
    if (sim.btLost) { link.dropped++; continue; }
    link.lat.push(sim.t - f.sentAt);
    if (link.lat.length > 30) link.lat.shift();
    const m = watch.asm.feed(f.frame, sim.t * 1000);
    if (m) watch.state.apply(m, sim.t * 1000).forEach(sendUp);
  }
  while (link.up.length && (flush || link.up[0].at <= sim.t)) {
    const u = link.up.shift();
    if (!sim.btLost) sync.onWatchMessage(u.msg, sim.t * 1000);
  }
  if (link.resyncAt !== null && sim.t >= link.resyncAt) {
    link.resyncAt = null;
    if (!sync.resync(sim.t * 1000)) sendDown(encodeMessage({ t: T.CONNECTION_STATUS, gps: 1 }, 'c')[0], 'CS', 1);
  }
  while (link.win.length && link.win[0][0] < sim.t - 5) link.win.shift();
}

const sync = createPhoneSync({
  origin: city.origin, tileSize: 400, maxFrame: LINK.maxFrame, maxTiles: 16,
  getTile: (tx, ty, z) => city.roadsInTile(tx, ty, z),
  send: sendDown,
  onCommand: (c) => { if (c === 'STOP') stopNav(); }
});

// ---------- Xe mô phỏng (vị trí thật) ----------
function setPlan(route) {
  truth.plan = route.pts.map((p) => [p[0], p[1]]);
  truth.nodeIds = route.nodeIds.slice();
  truth.cls = route.cls.slice();
  truth.names = route.names.slice();
  truth.seg = 0;
  truth.off = false;
}
function reachVertex(i) {
  const node = truth.nodeIds[i];
  const prev = truth.lastNode;
  if (node >= 0) truth.lastNode = node;
  const last = i >= truth.plan.length - 1;
  if (node >= 0 && (sim.wrongTurn || (last && truth.off))) {
    const planned = last ? -1 : truth.nodeIds[i + 1];
    const alts = city.neighbors(node).filter((l) => l.to !== prev && l.to !== planned);
    if (alts.length) {
      const a = alts[0];
      truth.plan = [truth.plan[i], [city.nodes[a.to].x, city.nodes[a.to].y]];
      truth.nodeIds = [node, a.to];
      truth.cls = [a.e.cls];
      truth.names = [a.e.name];
      truth.seg = 0;
      truth.off = true;
      sim.wrongTurn = false;
      return true;
    }
  }
  truth.seg = i;
  return !last;
}
function advanceTruth(dt) {
  if (!truth.plan) { truth.speed = 0; return; }
  const p = truth.plan;
  if (truth.seg >= p.length - 1) { truth.speed = 0; return; }
  const next = p[truth.seg + 1];
  const d = dist(truth.x, truth.y, next[0], next[1]);
  let vmax = city.speedOf(truth.cls[truth.seg], phone.vehicle);
  if (truth.seg + 2 < p.length) {
    const turn = Math.abs(angleDiff(bearing(p[truth.seg][0], p[truth.seg][1], next[0], next[1]),
      bearing(next[0], next[1], p[truth.seg + 2][0], p[truth.seg + 2][1])));
    if (turn > 35 && d < 45) vmax = Math.min(vmax, 3.5 + d * 0.12);
  } else if (d < 40 && !truth.off) vmax = Math.min(vmax, 1.5 + d * 0.15);
  truth.speed += Math.max(-3.5 * dt, Math.min(2.2 * dt, vmax - truth.speed));
  let move = truth.speed * dt;
  while (move > 0 && truth.seg < truth.plan.length - 1) {
    const q = truth.plan[truth.seg + 1];
    const left = dist(truth.x, truth.y, q[0], q[1]);
    if (move < left) {
      truth.x += (q[0] - truth.x) / left * move;
      truth.y += (q[1] - truth.y) / left * move;
      move = 0;
    } else {
      truth.x = q[0]; truth.y = q[1];
      move -= left;
      if (!reachVertex(truth.seg + 1)) { truth.speed = 0; break; }
    }
  }
  if (truth.seg < truth.plan.length - 1) {
    const a = truth.plan[truth.seg], b = truth.plan[truth.seg + 1];
    truth.bearing = bearing(a[0], a[1], b[0], b[1]);
  }
}
function currentFrom() {
  if (truth.plan && truth.seg < truth.plan.length - 1 && truth.nodeIds[truth.seg + 1] >= 0) {
    const q = truth.plan[truth.seg + 1];
    if (dist(truth.x, truth.y, q[0], q[1]) > 1) {
      return { x: truth.x, y: truth.y, viaNode: truth.nodeIds[truth.seg + 1], fromNode: truth.lastNode,
        name: truth.names[truth.seg], cls: truth.cls[truth.seg] };
    }
  }
  return { node: truth.lastNode };
}

// ---------- Ứng dụng điện thoại ----------
let noiseSeed = 7;
function noise() { noiseSeed = (noiseSeed * 16807) % 2147483647; return (noiseSeed / 2147483647 - 0.5) * 2; }

function gpsTick() {
  if (sim.gpsLost) {
    if (phone.gpsOk) { phone.gpsOk = false; if (phone.screen === 'nav') sync.gpsLost(); }
    return;
  }
  phone.gpsOk = true;
  const fix = { x: truth.x + noise() * 3, y: truth.y + noise() * 3, speed: truth.speed,
    bearing: truth.bearing, accuracy: 5 };
  phone.fix = fix;
  if (phone.screen !== 'nav') return;
  if (phone.recalcAt !== null) {
    if (sim.t >= phone.recalcAt) finishRecalc();
    return;
  }
  const res = phone.tracker.update(fix);
  phone.res = res; phone.resAt = sim.t;
  sync.location(res, fix);
  announce(res);
  if (res.arrived) { arrive(); return; }
  if (res.offRoute) {
    phone.pendingId = 'x' + (++routeSeq).toString(36);
    phone.recalcAt = sim.t + 1.5; // thời gian gọi lại Routing API (giả định)
    sync.recalculating(phone.pendingId);
    say('Đang tính lại tuyến đường');
  }
}
function finishRecalc() {
  const route = city.route(currentFrom(), phone.dest, phone.vehicle);
  phone.recalcAt = null;
  if (!route) return;
  route.id = phone.pendingId;
  phone.route = route;
  phone.tracker = createRouteTracker(route);
  phone.res = null;
  phone.lastMan = -1;
  setPlan(route);
  sync.setRoute(route, null, true);
}
function announce(res) {
  const m = res.maneuver;
  const into = m.street ? ' vào ' + m.street : '';
  if (res.maneuverIndex !== phone.lastMan) {
    phone.lastMan = res.maneuverIndex; phone.alerted = false;
    if (res.distanceToTurn > 200) say('Đi tiếp ' + formatDistance(res.distanceToTurn) + ' rồi ' + signText(m.sign).toLowerCase() + into);
  }
  if (!phone.alerted && res.distanceToTurn < 150 && m.sign !== SIGN.CONTINUE) {
    phone.alerted = true;
    say(m.sign === SIGN.FINISH ? 'Sắp đến điểm đích' : 'Sau ' + formatDistance(res.distanceToTurn) + ', ' + signText(m.sign).toLowerCase() + into);
  }
}
function say(text) {
  phone.caption = text; phone.captionUntil = sim.t + 5;
  if (phone.muted) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'vi-VN';
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (e) { /* trình duyệt không hỗ trợ đọc tiếng Việt */ }
}
function selectDestination(place) {
  phone.dest = place;
  phone.recents = [place].concat(phone.recents.filter((p) => p.id !== place.id)).slice(0, 3);
  computePreview();
  phone.screen = phone.preview ? 'preview' : 'home';
  phone.pan = { x: 0, y: 0 };
  $('search').value = '';
  renderPhone();
}
function computePreview() {
  phone.preview = phone.dest ? city.route(currentFrom(), phone.dest, phone.vehicle) : null;
}
function startNav() {
  if (!phone.preview) return;
  const route = phone.preview;
  phone.route = route;
  phone.tracker = createRouteTracker(route);
  phone.res = null; phone.lastMan = -1; phone.recalcAt = null;
  setPlan(route);
  sync.setRoute(route, { vehicle: phone.vehicle, destination: phone.dest.name }, false);
  phone.screen = 'nav';
  sim.running = true;
  sim.nextFix = sim.t;
  renderPhone(); renderControls();
}
function stopNav() {
  sync.stop();
  phone.screen = 'home'; phone.route = null; phone.tracker = null; phone.res = null; phone.dest = null; phone.preview = null;
  truth.plan = null; truth.speed = 0;
  sim.running = false;
  renderPhone(); renderControls();
}
function arrive() {
  sync.arrive();
  phone.screen = 'arrived';
  truth.plan = null; truth.speed = 0;
  sim.running = false;
  say('Bạn đã đến ' + phone.dest.name);
  renderPhone(); renderControls();
}

// ---------- Vẽ bản đồ điện thoại ----------
const PHONE_THEME = {
  light: { bg: '#e9ece4', casing: '#b9beb2', road: '#ffffff', main: '#f6dc8c', mainCasing: '#c9a545', label: '#4b5147',
    route: '#1463e0', routeDone: '#9db4d6', routeEdge: '#ffffff', pin: '#c8321e' },
  dark: { bg: '#1b1d21', casing: '#15171a', road: '#40454d', main: '#6b717c', mainCasing: '#15171a', label: '#aab0b8',
    route: '#4a9bff', routeDone: '#27466f', routeEdge: '#0e1013', pin: '#ff7a5c' }
};
const pcv = $('pmap'), pctx = pcv.getContext('2d');
function phoneDisplayPos() {
  if (phone.screen === 'nav' && phone.res && phone.route && phone.res.distanceFromRoute <= 20) {
    const along = phone.res.along + truth.speed * Math.min(1.2, sim.t - phone.resAt);
    const p = pointAt(phone.route, along), a = phone.route.pts[p[2]], b = phone.route.pts[p[2] + 1];
    return { x: p[0], y: p[1], along, bearing: bearing(a[0], a[1], b[0], b[1]) };
  }
  if (phone.fix) return { x: phone.fix.x, y: phone.fix.y, along: phone.res ? phone.res.along : 0, bearing: truth.bearing };
  return { x: truth.x, y: truth.y, along: 0, bearing: truth.bearing };
}
let phoneHeading = 20, phoneView = null;
function drawPhoneMap() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = pcv.clientWidth, h = pcv.clientHeight;
  if (pcv.width !== Math.round(w * dpr)) { pcv.width = Math.round(w * dpr); pcv.height = Math.round(h * dpr); }
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const th = PHONE_THEME[phone.theme];
  const pos = phoneDisplayPos();
  let v;
  if (phone.screen === 'nav') {
    phoneHeading += Math.max(-8, Math.min(8, angleDiff(phoneHeading, pos.bearing)));
    v = makeView(pos.x, pos.y, phoneHeading, 0.62, w / 2, h * 0.6);
  } else if (phone.screen === 'preview' && phone.preview) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    phone.preview.pts.forEach((p) => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    const s = Math.min((w - 70) / Math.max(200, x1 - x0), (h - 330) / Math.max(200, y1 - y0));
    v = makeView((x0 + x1) / 2, (y0 + y1) / 2, 0, s, w / 2, 70 + (h - 330) / 2);
  } else {
    v = makeView(pos.x - phone.pan.x, pos.y - phone.pan.y, 0, 0.21, w / 2, h * 0.5);
  }
  phoneView = v;
  const X = (x, y) => v.cx + ((x - v.x) * v.cos - (y - v.y) * v.sin) * v.scale;
  const Y = (x, y) => v.cy - ((x - v.x) * v.sin + (y - v.y) * v.cos) * v.scale;
  const k = Math.sqrt(v.scale / 0.21);
  pctx.fillStyle = th.bg;
  pctx.fillRect(0, 0, w, h);
  pctx.lineCap = 'round'; pctx.lineJoin = 'round';
  const widths = [5.5 * k, 4 * k, 2 * k];
  for (let pass = 0; pass < 2; pass++) {
    for (let cls = 2; cls >= 0; cls--) {
      pctx.beginPath();
      city.edges.forEach((e) => {
        if (e.cls !== cls) return;
        const a = city.nodes[e.a], b = city.nodes[e.b];
        pctx.moveTo(X(a.x, a.y), Y(a.x, a.y));
        pctx.lineTo(X(b.x, b.y), Y(b.x, b.y));
      });
      pctx.lineWidth = widths[cls] + (pass === 0 ? 2 : 0);
      pctx.strokeStyle = pass === 0 ? (cls === 0 ? th.mainCasing : th.casing) : (cls === 0 ? th.main : th.road);
      pctx.stroke();
    }
  }
  pctx.font = '500 ' + Math.max(9, Math.min(12, 9 * k)) + 'px "Be Vietnam Pro", sans-serif';
  pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
  city.edges.forEach((e, i) => {
    if (e.cls === 2 && v.scale < 0.5) return;
    if (i % 2 && v.scale < 0.5) return;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const ax = X(a.x, a.y), ay = Y(a.x, a.y), bx = X(b.x, b.y), by = Y(b.x, b.y);
    const len = Math.hypot(bx - ax, by - ay);
    if (len < pctx.measureText(e.name).width + 14) return;
    let ang = Math.atan2(by - ay, bx - ax);
    if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
    pctx.save();
    pctx.translate((ax + bx) / 2, (ay + by) / 2);
    pctx.rotate(ang);
    pctx.lineWidth = 3; pctx.strokeStyle = th.bg; pctx.strokeText(e.name, 0, -widths[e.cls] / 2 - 7);
    pctx.fillStyle = th.label; pctx.fillText(e.name, 0, -widths[e.cls] / 2 - 7);
    pctx.restore();
  });
  const route = phone.screen === 'nav' ? phone.route : phone.screen === 'preview' ? phone.preview : null;
  if (route) {
    const line = (pts, color, width) => {
      pctx.beginPath();
      pts.forEach((p, i) => (i ? pctx.lineTo(X(p[0], p[1]), Y(p[0], p[1])) : pctx.moveTo(X(p[0], p[1]), Y(p[0], p[1]))));
      pctx.strokeStyle = color; pctx.lineWidth = width; pctx.stroke();
    };
    const along = phone.screen === 'nav' ? pos.along : 0;
    const cut = pointAt(route, along);
    const done = route.pts.slice(0, cut[2] + 1).concat([[cut[0], cut[1]]]);
    const todo = [[cut[0], cut[1]]].concat(route.pts.slice(cut[2] + 1));
    line(route.pts, th.routeEdge, 6 * k + 3);
    line(done, th.routeDone, 6 * k);
    line(todo, th.route, 6 * k);
  }
  if (phone.dest) {
    const dx = X(phone.dest.x, phone.dest.y), dy = Y(phone.dest.x, phone.dest.y);
    pctx.beginPath(); pctx.arc(dx, dy, 8, 0, 6.2832); pctx.fillStyle = th.pin; pctx.fill();
    pctx.lineWidth = 3; pctx.strokeStyle = '#fff'; pctx.stroke();
  }
  const mx = X(pos.x, pos.y), my = Y(pos.x, pos.y);
  if (phone.screen === 'nav') {
    pctx.beginPath(); pctx.moveTo(mx, my - 15); pctx.lineTo(mx + 11, my + 12); pctx.lineTo(mx, my + 6); pctx.lineTo(mx - 11, my + 12); pctx.closePath();
    pctx.fillStyle = '#1463e0'; pctx.fill(); pctx.lineWidth = 2.5; pctx.strokeStyle = '#fff'; pctx.stroke();
  } else {
    pctx.beginPath(); pctx.arc(mx, my, 15, 0, 6.2832); pctx.fillStyle = 'rgba(20,99,224,.18)'; pctx.fill();
    pctx.beginPath(); pctx.arc(mx, my, 6.5, 0, 6.2832); pctx.fillStyle = '#1463e0'; pctx.fill();
    pctx.lineWidth = 2.5; pctx.strokeStyle = '#fff'; pctx.stroke();
  }
}

// ---------- Giao diện điện thoại ----------
const ICON = {
  straight: '<path d="M24 42V10M12 21 24 9l12 12"/>',
  right: '<path d="M15 42V25a7 7 0 0 1 7-7h16M29 8l10 10-10 10"/>',
  slight: '<path d="M18 42V29l15-15M19 12h16v16"/>',
  sharp: '<path d="M15 42V12l19 19M35 16v16H19"/>',
  uturn: '<path d="M14 42V20a9 9 0 0 1 18 0v15M24 27l8 9 8-9"/>',
  round: '<path d="M24 42V32"/><circle cx="24" cy="22" r="9"/><path d="M33 10l1 9-9-1"/>',
  finish: '<path d="M24 43s-13-13-13-23a13 13 0 0 1 26 0c0 10-13 23-13 23z"/><circle cx="24" cy="20" r="4.5"/>'
};
function turnIcon(sign) {
  const a = Math.abs(sign);
  const shape = sign === SIGN.FINISH ? 'finish' : sign === SIGN.U_TURN ? 'uturn' : sign === SIGN.ROUNDABOUT ? 'round'
    : a === 2 ? 'right' : a === 1 || a === 7 ? 'slight' : a === 3 ? 'sharp' : 'straight';
  const flip = sign < 0 && sign !== SIGN.U_TURN ? ' transform="translate(48 0) scale(-1 1)"' : '';
  return '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g' + flip + '>' + ICON[shape] + '</g></svg>';
}
function clock(offsetSec) {
  const s = Math.round(START_CLOCK + sim.t + (offsetSec || 0));
  const h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function renderSuggestions() {
  const q = $('search').value, box = $('suggest');
  const focused = document.activeElement === $('search');
  if (!focused && !q) { box.hidden = true; return; }
  let items = city.search(q, truth).slice(0, 5);
  if (!q && phone.recents.length) {
    const rec = phone.recents.map((p) => ({ place: p, distance: dist(truth.x, truth.y, p.x, p.y), recent: true }));
    items = rec.concat(items.filter((i) => !phone.recents.some((p) => p.id === i.place.id))).slice(0, 5);
  }
  box.hidden = false;
  box.innerHTML = items.length ? items.map((i) =>
    '<button type="button" class="sg" data-id="' + i.place.id + '"><span class="sg-name">' + esc(i.place.name) +
    '</span><span class="sg-dist">' + formatDistance(i.distance) + '</span><span class="sg-addr">' +
    (i.recent ? 'Gần đây, ' : '') + esc(i.place.address) + '</span></button>').join('')
    : '<p class="sg-empty">Không tìm thấy địa điểm. Thử tên đường hoặc chạm vào bản đồ để chọn điểm.</p>';
}
function renderPhone() {
  const el = $('phone');
  el.dataset.screen = phone.screen;
  el.dataset.theme = phone.theme;
  $('veh-moto').setAttribute('aria-pressed', phone.vehicle === 'motorcycle');
  $('veh-car').setAttribute('aria-pressed', phone.vehicle === 'car');
  $('mute').setAttribute('aria-pressed', !phone.muted);
  $('mute').textContent = phone.muted ? 'Bật tiếng' : 'Tắt tiếng';
  if (phone.screen === 'preview' && phone.preview) {
    $('pv-name').textContent = phone.dest.name;
    $('pv-addr').textContent = phone.dest.address;
    $('pv-dist').textContent = formatDistance(phone.preview.total);
    $('pv-time').textContent = formatDuration(phone.preview.time);
    $('pv-eta').textContent = clock(phone.preview.time);
  }
  if (phone.screen === 'arrived' && phone.dest) $('ar-name').textContent = phone.dest.name;
  renderSuggestions();
}
function renderPhoneLive() {
  const wlink = $('p-watch');
  wlink.textContent = sim.btLost ? 'Watch Fit 4: mất kết nối' : 'Watch Fit 4: đã kết nối';
  wlink.classList.toggle('bad', sim.btLost);
  if (phone.screen !== 'nav') return;
  const res = phone.res, banner = $('nav-banner');
  if (!phone.gpsOk) {
    banner.className = 'nav-banner warn';
    $('nav-icon').innerHTML = ''; $('nav-dist').textContent = 'Mất tín hiệu GPS'; $('nav-street').textContent = 'Đang chờ định vị lại';
  } else if (phone.recalcAt !== null) {
    banner.className = 'nav-banner warn';
    $('nav-icon').innerHTML = ''; $('nav-dist').textContent = 'Đang tính lại'; $('nav-street').textContent = 'Bạn đã đi lệch tuyến đường';
  } else if (res) {
    banner.className = 'nav-banner';
    $('nav-icon').innerHTML = turnIcon(res.maneuver.sign);
    $('nav-dist').textContent = formatDistance(res.distanceToTurn);
    $('nav-street').textContent = signText(res.maneuver.sign) + (res.maneuver.street ? ' vào ' + res.maneuver.street : '');
    $('nav-road').textContent = phone.route.names[Math.min(res.seg, phone.route.names.length - 1)] || '';
    $('nav-left').textContent = formatDistance(res.remainingDistance) + ', ' + formatDuration(res.remainingTime);
    $('nav-eta').textContent = clock(res.remainingTime);
  }
  $('nav-speed').textContent = Math.round(truth.speed * 3.6);
  const cap = $('nav-caption');
  cap.hidden = !(phone.caption && sim.t < phone.captionUntil);
  cap.textContent = phone.caption;
}

// ---------- Đồng hồ ----------
const wctx = $('wmap').getContext('2d');
const STATE_TEXT = {
  DISCONNECTED: ['Chưa kết nối điện thoại', 'Mở FitMap trên điện thoại'],
  IDLE: ['Chờ bắt đầu hành trình', 'Chọn điểm đến trên điện thoại'],
  LOCATING: ['Đang định vị GPS', 'Giữ điện thoại ở nơi thoáng'],
  LINK_LOST: ['Mất kết nối', 'Đang chờ điện thoại'],
  ARRIVED: ['Đã đến điểm đích', ''],
  ENDED: ['Kết thúc hành trình', 'Chạm để về màn hình chờ']
};
function renderWatch(force) {
  const st = watch.state, now = sim.t * 1000;
  st.tick(now);
  const idleLike = st.screen === SCREEN.IDLE || st.screen === SCREEN.ENDED || st.screen === SCREEN.ARRIVED;
  if (sim.btLost && idleLike && sim.t - st.lastRxAt / 1000 > 5) st.screen = SCREEN.DISCONNECTED;
  if (st.vibrate) { watch.buzzUntil = performance.now() + 500; $('w-buzz').textContent = 'Rung: ' + ({ TURN: 'sắp rẽ', OFF_ROUTE: 'lệch tuyến', ARRIVED: 'đến nơi' }[st.vibrate]); st.vibrate = null; }
  $('watch').classList.toggle('buzz', performance.now() < watch.buzzUntil);
  $('w-buzz').hidden = performance.now() > watch.buzzUntil + 1200;

  const wall = performance.now();
  if (!force && wall - watch.lastDraw < 1000 / WATCH.fps) return;
  watch.lastDraw = wall;
  const scr = $('wscreen');
  const showMap = (st.screen === SCREEN.NAVIGATING || st.screen === SCREEN.RECALCULATING || st.screen === SCREEN.LINK_LOST) && st.loc;
  scr.dataset.screen = st.screen;
  scr.dataset.mode = st.screen === SCREEN.NAVIGATING ? watch.mode : 'map';
  scr.dataset.map = showMap ? '1' : '0';
  $('w-time').textContent = clock();

  if (showMap) {
    let x = st.loc.x, y = st.loc.y, along = st.loc.along, target = st.loc.bearing;
    if (st.route && !st.loc.off && st.screen === SCREEN.NAVIGATING) {
      // Giữa hai bản tin vị trí, đồng hồ tự nội suy dọc tuyến theo tốc độ (tối đa 1,5 s).
      const dt = Math.min(1.5, (now - st.loc.at) / 1000);
      along = st.loc.along + st.loc.speedKmh / 3.6 * dt;
      const p = pointAt(st.route, along);
      x = p[0]; y = p[1];
      const a = st.route.pts[p[2]], b = st.route.pts[p[2] + 1];
      target = bearing(a[0], a[1], b[0], b[1]);
    }
    watch.heading += Math.max(-30, Math.min(30, angleDiff(watch.heading, target)));
    watch.scale += (autoScale(st.man ? st.man.distance : null, WATCH.baseScale, WATCH.nearScale) - watch.scale) * 0.3;
    if (watch.mode === 'map' || st.screen !== SCREEN.NAVIGATING) {
      watch.segs = drawWatchMap(wctx, st, { W: WATCH.W, H: WATCH.H, cx: WATCH.cx, cy: WATCH.cy, x, y, along,
        heading: watch.heading, scale: watch.scale, caps: { fill: false, text: true }, labelTop: 96, labelBottom: 300 });
    }
    $('w-speed').textContent = st.loc.speedKmh;
    if (st.man) {
      $('w-icon').innerHTML = $('w-min-icon').innerHTML = turnIcon(st.man.sign);
      $('w-dist').textContent = $('w-min-dist').textContent = formatDistance(st.man.distance);
      const line = signText(st.man.sign) + (st.man.street ? ' vào ' + st.man.street : '');
      // Dòng quá dài so với bề rộng màn hình đồng hồ: chỉ giữ tên đường, biểu tượng đã thể hiện hướng rẽ.
      $('w-street').textContent = line.length > 24 && st.man.street ? st.man.street : line;
      $('w-min-street').textContent = line;
    }
    $('w-sum').textContent = $('w-min-sum').textContent = formatDistance(st.remainingDistance) + ' · ' + formatDuration(st.remainingTime) + ' · ' + clock(st.remainingTime);
  }
  const txt = st.screen === SCREEN.RECALCULATING ? ['Đang tính lại tuyến đường', ''] : STATE_TEXT[st.screen];
  if (txt) {
    $('w-state-title').textContent = txt[0];
    $('w-state-sub').textContent = st.screen === SCREEN.ARRIVED ? st.destination : txt[1];
  }
}

// ---------- Bảng số liệu và điều khiển ----------
function renderStats() {
  const bytes = link.win.reduce((s, w) => s + w[1], 0);
  const span = Math.max(1, Math.min(5, sim.t));
  const lat = link.lat.length ? link.lat.reduce((s, v) => s + v, 0) / link.lat.length : 0;
  $('bt').textContent = sim.btLost ? 'Bluetooth: Mất kết nối' : 'Bluetooth: Đã kết nối';
  $('link').classList.toggle('down', sim.btLost);
  $('s-rate').textContent = Math.round(bytes / span) + ' B/s';
  $('s-frames').textContent = link.frames;
  $('s-bytes').textContent = (link.bytes / 1024).toFixed(1).replace('.', ',') + ' kB';
  $('s-lat').textContent = Math.round(lat * 1000) + ' ms';
  $('s-drop').textContent = link.dropped + watch.state.dropped;
  $('s-tiles').textContent = watch.state.tileCount + ' ô, ' + watch.segs + ' đoạn';
  $('s-clock').textContent = clock();
  $('log').innerHTML = link.log.map((e) => '<tr class="' + (e.lost ? 'lost' : '') + '"><td>' + clock().slice(0, 0) +
    (e.t).toFixed(1).replace('.', ',') + ' s</td><td>' + e.dir + '</td><td>' + (TYPE_NAME[e.type] || e.type) + '</td><td>' +
    e.bytes + ' B' + (e.frames > 1 ? ', ' + e.frames + ' khung' : '') + (e.lost ? ', mất' : '') + '</td></tr>').join('');
}
function renderControls() {
  $('play').disabled = sim.running;
  $('pause').disabled = !sim.running;
  document.querySelectorAll('[data-mult]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.mult) === sim.mult));
  $('gps').setAttribute('aria-pressed', sim.gpsLost);
  $('btx').setAttribute('aria-pressed', sim.btLost);
  $('wrong').setAttribute('aria-pressed', sim.wrongTurn);
  $('wrong').disabled = phone.screen !== 'nav';
}

$('play').onclick = () => {
  if (phone.screen === 'home' || phone.screen === 'arrived') {
    const work = city.places[1], home = city.places[0];
    const target = dist(truth.x, truth.y, work.x, work.y) > 100 ? work : home;
    selectDestination(target);
  }
  if (phone.screen === 'preview') startNav();
  sim.running = true;
  renderControls();
};
$('pause').onclick = () => { sim.running = false; renderControls(); };
document.querySelectorAll('[data-mult]').forEach((b) => (b.onclick = () => { sim.mult = Number(b.dataset.mult); renderControls(); }));
$('gps').onclick = () => { sim.gpsLost = !sim.gpsLost; renderControls(); };
$('btx').onclick = () => {
  sim.btLost = !sim.btLost;
  if (sim.btLost) { link.down = []; link.up = []; watch.asm.reset(); } else { link.nextFree = sim.t; link.resyncAt = sim.t + 0.6; }
  renderControls();
};
$('wrong').onclick = () => { sim.wrongTurn = !sim.wrongTurn; renderControls(); };
$('reset').onclick = () => location.reload();
$('search').oninput = renderSuggestions;
$('search').onfocus = renderSuggestions;
$('search').onblur = () => setTimeout(renderSuggestions, 150);
$('suggest').onclick = (ev) => {
  const b = ev.target.closest('.sg');
  if (b) selectDestination(city.places.find((p) => p.id === b.dataset.id) || phone.recents.find((p) => p.id === b.dataset.id));
};
$('chip-home').onclick = () => selectDestination(city.places[0]);
$('chip-work').onclick = () => selectDestination(city.places[1]);
$('locate').onclick = () => { phone.pan = { x: 0, y: 0 }; };
$('theme').onclick = () => { phone.theme = phone.theme === 'light' ? 'dark' : 'light'; renderPhone(); };
$('veh-moto').onclick = () => { phone.vehicle = 'motorcycle'; computePreview(); renderPhone(); };
$('veh-car').onclick = () => { phone.vehicle = 'car'; computePreview(); renderPhone(); };
$('pv-start').onclick = startNav;
$('pv-cancel').onclick = () => { phone.screen = 'home'; phone.dest = null; phone.preview = null; renderPhone(); };
$('mute').onclick = () => { phone.muted = !phone.muted; renderPhone(); };
$('stop').onclick = stopNav;
$('ar-done').onclick = () => { phone.screen = 'home'; phone.dest = null; phone.preview = null; sync.stop(); renderPhone(); };
$('wscreen').onclick = () => {
  const st = watch.state;
  if (st.screen === SCREEN.NAVIGATING) watch.mode = watch.mode === 'map' ? 'turn' : 'map';
  else if (st.screen === SCREEN.ENDED) st.screen = SCREEN.IDLE;
  renderWatch(true);
};
$('wscreen').onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); $('wscreen').onclick(); } };

// Kéo để di chuyển bản đồ ở trang chủ; chạm để chọn điểm đến.
let drag = null;
pcv.onpointerdown = (ev) => { if (phone.screen === 'home') { drag = { x: ev.clientX, y: ev.clientY, moved: false }; pcv.setPointerCapture(ev.pointerId); } };
pcv.onpointermove = (ev) => {
  if (!drag) return;
  const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) { phone.pan.x += dx / 0.21; phone.pan.y -= dy / 0.21; drag.x = ev.clientX; drag.y = ev.clientY; }
};
pcv.onpointerup = (ev) => {
  if (drag && !drag.moved && phoneView) {
    const r = pcv.getBoundingClientRect(), v = phoneView;
    const px = (ev.clientX - r.left - v.cx) / v.scale, py = -(ev.clientY - r.top - v.cy) / v.scale;
    selectDestination(city.placeAt(v.x + px, v.y + py));
  }
  drag = null;
};

// ---------- Vòng lặp ----------
let lastWall = performance.now(), lastStats = 0;
function frame(nowWall) {
  const dtWall = Math.min(0.1, (nowWall - lastWall) / 1000);
  lastWall = nowWall;
  if (sim.running) {
    let remain = dtWall * sim.mult;
    while (remain > 0) {
      const step = Math.min(0.1, remain);
      remain -= step;
      sim.t += step;
      advanceTruth(step);
      if (sim.t >= sim.nextFix) { sim.nextFix += 1; if (sim.nextFix < sim.t) sim.nextFix = sim.t + 1; gpsTick(); }
      pumpLink();
    }
  } else {
    pumpLink(true);
  }
  drawPhoneMap();
  renderPhoneLive();
  renderWatch(false);
  if (nowWall - lastStats > 250) { lastStats = nowWall; renderStats(); }
  requestAnimationFrame(frame);
}

function boot(saved) {
  if (saved && saved.theme) phone.theme = saved.theme;
  if (saved && saved.mult) sim.mult = saved.mult;
  sendDown(encodeMessage({ t: T.CONNECTION_STATUS, gps: 1 }, 'c')[0], 'CS', 1);
  sim.t = 0.3; pumpLink();
  renderPhone(); renderControls(); renderStats(); renderWatch(true);
  requestAnimationFrame(frame);
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ theme: phone.theme, mult: sim.mult }));
if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});

// Cửa kiểm thử tự động (scripts/check-simulator.mjs).
window.__fitmap = { sim, phone, watch, link, truth, city };
