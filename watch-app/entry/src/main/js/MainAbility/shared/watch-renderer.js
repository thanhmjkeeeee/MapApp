// Vẽ bản đồ dẫn đường lên canvas của đồng hồ.
// Chỉ dùng: fillStyle, strokeStyle, lineWidth, fillRect, beginPath, moveTo, lineTo, arc, closePath, stroke, fillText
// và (khi caps.fill = true) fill(). Không dùng rotate/translate/drawImage/gradient để phù hợp tập lệnh canvas hạn chế
// của Lite Wearable. Phép xoay bản đồ theo hướng di chuyển được tính bằng tay cho từng điểm.
import { dist } from './geo.js';
import { SIGN } from './codec.js';

export var WATCH_THEME = {
  bg: '#16181c',
  minor: '#33373e',
  secondary: '#4a4f58',
  main: '#727985',
  route: '#2b8cff',
  routeDone: '#1c3a63',
  turn: '#ffffff',
  marker: '#2b8cff',
  markerEdge: '#ffffff',
  label: '#aeb4bd',
  labelBg: '#16181c'
};

var ROAD_STYLE = [
  { color: 'main', width: 9 },      // 0: trục chính
  { color: 'secondary', width: 6 }, // 1: đường nhánh
  { color: 'minor', width: 3 }      // 2: ngõ, đường nhỏ
];

var RAD = Math.PI / 180;

export function makeView(x, y, heading, scale, cx, cy) {
  var h = heading * RAD;
  return { x: x, y: y, cos: Math.cos(h), sin: Math.sin(h), scale: scale, cx: cx, cy: cy };
}

function sx(v, wx, wy) { return v.cx + ((wx - v.x) * v.cos - (wy - v.y) * v.sin) * v.scale; }
function sy(v, wx, wy) { return v.cy - ((wx - v.x) * v.sin + (wy - v.y) * v.cos) * v.scale; }

function strokePolyline(ctx, v, pts, W, H, margin) {
  var drawing = false, px = 0, py = 0, pOut = 0, count = 0;
  ctx.beginPath();
  for (var i = 0; i < pts.length; i++) {
    var x = sx(v, pts[i][0], pts[i][1]), y = sy(v, pts[i][0], pts[i][1]);
    var out = (x < -margin ? 1 : x > W + margin ? 2 : 0) | (y < -margin ? 4 : y > H + margin ? 8 : 0);
    if (i > 0) {
      if (out & pOut) { drawing = false; }       // cả hai đầu nằm cùng một phía ngoài màn hình
      else {
        if (!drawing) { ctx.moveTo(px, py); drawing = true; }
        ctx.lineTo(x, y);
        count++;
      }
    }
    px = x; py = y; pOut = out;
  }
  if (count) ctx.stroke();
  return count;
}

function ensureCum(route) {
  if (route.cum) return;
  route.cum = [0];
  for (var i = 1; i < route.pts.length; i++) {
    route.cum.push(route.cum[i - 1] + dist(route.pts[i - 1][0], route.pts[i - 1][1], route.pts[i][0], route.pts[i][1]));
  }
}

// Điểm trên tuyến tại quãng đường `along` (mét tính từ đầu tuyến).
export function pointAt(route, along) {
  ensureCum(route);
  var c = route.cum, n = c.length;
  if (along <= 0) return [route.pts[0][0], route.pts[0][1], 0];
  if (along >= c[n - 1]) return [route.pts[n - 1][0], route.pts[n - 1][1], n - 2];
  var lo = 0, hi = n - 1;
  while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (c[mid] <= along) lo = mid; else hi = mid; }
  var t = (along - c[lo]) / (c[hi] - c[lo]);
  var a = route.pts[lo], b = route.pts[hi];
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), lo];
}

function slice(route, from, to) {
  var a = pointAt(route, from), b = pointAt(route, to), out = [[a[0], a[1]]];
  for (var i = a[2] + 1; i <= b[2]; i++) out.push(route.pts[i]);
  out.push([b[0], b[1]]);
  return out;
}

// state: đối tượng từ shared/watch-state.js. opts: {W, H, cx, cy, scale, heading, x, y, along, caps:{fill,text}, labels}
// Trả về số đoạn thẳng đã vẽ (dùng để đo tải vẽ).
export function drawWatchMap(ctx, state, opts) {
  var W = opts.W, H = opts.H, th = opts.theme || WATCH_THEME, caps = opts.caps || {};
  var v = makeView(opts.x, opts.y, opts.heading, opts.scale, opts.cx, opts.cy);
  var segs = 0, key, i, w;

  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, W, H);

  // Đường: vẽ từ lớp nhỏ đến lớp lớn để trục chính nằm trên.
  for (var cls = 2; cls >= 0; cls--) {
    ctx.strokeStyle = th[ROAD_STYLE[cls].color];
    ctx.lineWidth = Math.max(1, ROAD_STYLE[cls].width * Math.sqrt(opts.scale));
    for (key in state.tiles) {
      var ways = state.tiles[key].ways;
      for (i = 0; i < ways.length; i++) {
        if (ways[i].cls === cls) segs += strokePolyline(ctx, v, ways[i].pts, W, H, 12);
      }
    }
  }

  var route = state.route;
  if (route && route.pts.length > 1) {
    ensureCum(route);
    var along = Math.max(0, Math.min(opts.along || 0, route.cum[route.cum.length - 1]));
    var total = route.cum[route.cum.length - 1];
    ctx.lineWidth = Math.max(5, 9 * Math.sqrt(opts.scale));
    if (along > 1) {
      ctx.strokeStyle = th.routeDone;
      segs += strokePolyline(ctx, v, slice(route, Math.max(0, along - 600), along), W, H, 12);
    }
    ctx.strokeStyle = th.route;
    segs += strokePolyline(ctx, v, slice(route, along, Math.min(total, along + 1500)), W, H, 12);

    // Mũi tên trắng tại điểm rẽ kế tiếp.
    var man = nextManeuver(route, along);
    if (man && man.sign !== SIGN.FINISH && man.sign !== SIGN.CONTINUE) {
      var at = route.cum[man.idx];
      var arm = 28 / opts.scale;
      var arrow = slice(route, Math.max(along, at - arm), Math.min(total, at + arm));
      ctx.strokeStyle = th.turn;
      ctx.lineWidth = 4;
      segs += strokePolyline(ctx, v, arrow, W, H, 12);
      var n = arrow.length;
      if (n > 1) arrowHead(ctx, v, arrow[n - 2], arrow[n - 1], th.turn);
    }
    // Điểm đích.
    var end = route.pts[route.pts.length - 1];
    var ex = sx(v, end[0], end[1]), ey = sy(v, end[0], end[1]);
    if (ex > -10 && ex < W + 10 && ey > -10 && ey < H + 10) {
      ctx.strokeStyle = th.markerEdge;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(ex, ey, 8, 0, 6.2832);
      ctx.stroke();
    }
  }

  if (caps.text && opts.labels !== false) drawLabels(ctx, v, state, W, H, th, opts);
  drawMarker(ctx, opts.cx, opts.cy, th, caps);
  return segs;
}

export function nextManeuver(route, along) {
  ensureCum(route);
  for (var i = 0; i < route.maneuvers.length; i++) {
    if (route.cum[route.maneuvers[i].idx] > along + 5) return route.maneuvers[i];
  }
  return route.maneuvers[route.maneuvers.length - 1] || null;
}

function arrowHead(ctx, v, a, b, color) {
  var x1 = sx(v, a[0], a[1]), y1 = sy(v, a[0], a[1]);
  var x2 = sx(v, b[0], b[1]), y2 = sy(v, b[0], b[1]);
  var dx = x2 - x1, dy = y2 - y1, l = Math.sqrt(dx * dx + dy * dy);
  if (l < 0.5) return;
  dx /= l; dy /= l;
  var s = 10;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x2 - dx * s - dy * s * 0.8, y2 - dy * s + dx * s * 0.8);
  ctx.lineTo(x2 + dx * 3, y2 + dy * 3);
  ctx.lineTo(x2 - dx * s + dy * s * 0.8, y2 - dy * s - dx * s * 0.8);
  ctx.stroke();
}

// Mũi tên vị trí: xanh dương, viền trắng, luôn hướng lên (bản đồ xoay theo hướng di chuyển).
function drawMarker(ctx, cx, cy, th, caps) {
  var p = [[0, -17], [13, 14], [0, 7], [-13, 14]];
  function path() {
    ctx.beginPath();
    ctx.moveTo(cx + p[0][0], cy + p[0][1]);
    for (var i = 1; i < p.length; i++) ctx.lineTo(cx + p[i][0], cy + p[i][1]);
    ctx.closePath();
  }
  if (caps.fill) {
    ctx.fillStyle = th.marker;
    path();
    ctx.fill();
    ctx.strokeStyle = th.markerEdge;
    ctx.lineWidth = 3;
    path();
    ctx.stroke();
  } else {
    ctx.strokeStyle = th.markerEdge;
    ctx.lineWidth = 9;
    path();
    ctx.stroke();
    ctx.strokeStyle = th.marker;
    ctx.lineWidth = 4;
    path();
    ctx.stroke();
  }
}

// Tên đường: đặt ngang tại trung điểm đoạn dài nhất nhìn thấy của mỗi trục chính, tối đa 3 nhãn.
function drawLabels(ctx, v, state, W, H, th, opts) {
  var best = {}, key, i, k;
  var top = opts.labelTop || 60, bottom = opts.labelBottom || H - 170;
  for (key in state.tiles) {
    var ways = state.tiles[key].ways;
    for (i = 0; i < ways.length; i++) {
      var w = ways[i];
      if (w.cls > 1 || !w.name) continue;
      for (k = 1; k < w.pts.length; k++) {
        var x1 = sx(v, w.pts[k - 1][0], w.pts[k - 1][1]), y1 = sy(v, w.pts[k - 1][0], w.pts[k - 1][1]);
        var x2 = sx(v, w.pts[k][0], w.pts[k][1]), y2 = sy(v, w.pts[k][0], w.pts[k][1]);
        var mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        if (mx < 70 || mx > W - 70 || my < top || my > bottom) continue;
        if (Math.abs(mx - opts.cx) < 60 && Math.abs(my - opts.cy) < 40) continue; // không che mũi tên vị trí
        var len = Math.abs(x2 - x1) + Math.abs(y2 - y1) - w.cls * 80;
        if (!best[w.name] || len > best[w.name].len) best[w.name] = { len: len, x: mx, y: my, name: w.name };
      }
    }
  }
  var list = [];
  for (key in best) list.push(best[key]);
  list.sort(function (a, b) { return b.len - a.len; });
  var placed = [];
  ctx.font = '18px sans-serif';
  ctx.textAlign = 'center';
  for (i = 0; i < list.length && placed.length < 3; i++) {
    var c = list[i], clash = false;
    for (k = 0; k < placed.length; k++) {
      if (Math.abs(placed[k].y - c.y) < 26 && Math.abs(placed[k].x - c.x) < 150) clash = true;
    }
    if (clash) continue;
    var tw = c.name.length * 9 + 12;
    ctx.fillStyle = th.labelBg;
    ctx.fillRect(c.x - tw / 2, c.y - 12, tw, 24);
    ctx.fillStyle = th.label;
    ctx.fillText(c.name, c.x, c.y + 6);
    placed.push(c);
  }
}

// Mức phóng (px/m) theo khoảng cách tới điểm rẽ: phóng to dần khi còn dưới 250 m.
export function autoScale(distanceToTurn, base, near) {
  if (distanceToTurn === null || distanceToTurn === undefined) return base;
  if (distanceToTurn >= 250) return base;
  if (distanceToTurn <= 60) return near;
  return near + (base - near) * (distanceToTurn - 60) / 190;
}
