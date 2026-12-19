// Lõi dẫn đường: bám vị trí vào tuyến, tính khoảng cách tới điểm rẽ, phát hiện lệch tuyến.
// Tọa độ là mét trong hệ phẳng cục bộ (shared/geo.js). Bản Kotlin tương ứng: android-app/.../nav/RouteTracker.kt
import { dist, bearing, angleDiff, projectOnSegment } from './geo.js';
import { SIGN } from './codec.js';

// Tạo đối tượng tuyến từ chuỗi điểm và danh sách điểm rẽ [{idx, sign, street}].
export function buildRoute(id, pts, maneuvers, totalTimeSec) {
  var cum = [0];
  for (var i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  }
  var total = cum[cum.length - 1];
  var mans = [];
  for (var j = 0; j < maneuvers.length; j++) {
    var m = maneuvers[j];
    mans.push({ idx: m.idx, sign: m.sign, street: m.street || '', at: cum[m.idx] });
  }
  if (!mans.length || mans[mans.length - 1].sign !== SIGN.FINISH) {
    mans.push({ idx: pts.length - 1, sign: SIGN.FINISH, street: '', at: total });
  }
  return { id: id, pts: pts, cum: cum, total: total, maneuvers: mans, time: totalTimeSec || 0 };
}

// Suy ra mã hướng rẽ từ góc lệch (độ, dương = phải).
export function signFromAngle(delta) {
  var a = Math.abs(delta);
  if (a > 160) return SIGN.U_TURN;
  var right = delta > 0;
  if (a < 20) return SIGN.CONTINUE;
  if (a < 50) return right ? SIGN.SLIGHT_RIGHT : SIGN.SLIGHT_LEFT;
  if (a < 125) return right ? SIGN.RIGHT : SIGN.LEFT;
  return right ? SIGN.SHARP_RIGHT : SIGN.SHARP_LEFT;
}

export var DEFAULT_NAV_OPTIONS = {
  offRouteMeters: 35,      // ngưỡng lệch tuyến tối thiểu
  offRouteAccuracyK: 1.5,  // ngưỡng = max(offRouteMeters, accuracy × K)
  offRouteFixes: 3,        // số lần định vị liên tiếp vượt ngưỡng
  arriveMeters: 25,
  searchBack: 2,           // cửa sổ tìm đoạn gần nhất quanh đoạn hiện tại
  searchAhead: 12
};

export function createRouteTracker(route, options) {
  var o = options || DEFAULT_NAV_OPTIONS;
  var seg = 0, offCount = 0, manIdx = 0;

  function nearest(x, y, from, to) {
    var best = null;
    for (var i = Math.max(0, from); i <= Math.min(route.pts.length - 2, to); i++) {
      var a = route.pts[i], b = route.pts[i + 1];
      var p = projectOnSegment(x, y, a[0], a[1], b[0], b[1]);
      if (!best || p.d < best.d) { best = p; best.seg = i; }
    }
    return best;
  }

  return {
    route: route,
    // fix: {x, y, speed (m/s), bearing (độ), accuracy (m)}
    update: function (fix) {
      var limit = Math.max(o.offRouteMeters, (fix.accuracy || 0) * o.offRouteAccuracyK);
      var p = nearest(fix.x, fix.y, seg - o.searchBack, seg + o.searchAhead);
      if (!p || p.d > limit) {
        var g = nearest(fix.x, fix.y, 0, route.pts.length - 2);
        // Chỉ nhảy sang đoạn xa khi nó gần rõ rệt, tránh bám nhầm ở đoạn tuyến tự cắt.
        if (g && (!p || g.d < p.d - 10)) p = g;
      }
      seg = p.seg;
      var a = route.pts[seg], b = route.pts[seg + 1];
      var along = route.cum[seg] + p.t * (route.cum[seg + 1] - route.cum[seg]);

      if (p.d > limit) offCount++; else offCount = 0;

      while (manIdx < route.maneuvers.length - 1 && route.maneuvers[manIdx].at <= along + 5) manIdx++;
      var man = route.maneuvers[manIdx];
      var remaining = Math.max(0, route.total - along);
      var avg = route.time > 0 ? route.total / route.time : 8;

      return {
        x: p.x, y: p.y, seg: seg, along: along,
        routeBearing: bearing(a[0], a[1], b[0], b[1]),
        distanceFromRoute: p.d,
        offRoute: offCount >= o.offRouteFixes,
        maneuver: man,
        maneuverIndex: manIdx,
        distanceToTurn: Math.max(0, man.at - along),
        remainingDistance: remaining,
        remainingTime: Math.round(remaining / avg),
        arrived: remaining <= o.arriveMeters
      };
    }
  };
}

// Sinh danh sách điểm rẽ từ hình học khi nhà cung cấp không trả chỉ dẫn (Mock Provider).
// names[i] = tên đường của đoạn i → i+1.
export function maneuversFromGeometry(pts, names) {
  var out = [];
  for (var i = 1; i < pts.length - 1; i++) {
    var b1 = bearing(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    var b2 = bearing(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    var d = angleDiff(b1, b2);
    var renamed = names[i] !== names[i - 1];
    var sign = signFromAngle(d);
    if (sign !== SIGN.CONTINUE || (renamed && Math.abs(d) >= 20)) {
      out.push({ idx: i, sign: sign, street: names[i] });
    }
  }
  out.push({ idx: pts.length - 1, sign: SIGN.FINISH, street: '' });
  return out;
}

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
