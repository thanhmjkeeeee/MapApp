// MockProvider: mạng lưới đường mô phỏng cho trình mô phỏng và test.
// Tên đường lấy theo khu vực Láng (Hà Nội) nhưng hình học là lưới giản lược, KHÔNG phải dữ liệu bản đồ thật.
import { makeProjector, dist, clipSegment } from '../../shared/geo.js';
import { maneuversFromGeometry, buildRoute } from '../../shared/navigator.js';

export var ORIGIN = { lat: 21.0105, lon: 105.8005 };
var COLS = [0, 430, 820, 1230, 1640];
var ROWS = [0, 390, 770, 1160, 1540];
var VERTICAL = [['Đường Láng', 0], ['Pháo Đài Láng', 2], ['Nguyễn Chí Thanh', 0], ['Nguyên Hồng', 1], ['Láng Hạ', 0]];
var HORIZONTAL = [['Thái Thịnh', 1], ['Huỳnh Thúc Kháng', 0], ['Chùa Láng', 1], ['Đê La Thành', 0], ['Cầu Giấy', 0]];
// km/h theo lớp đường [trục chính, đường nhánh, ngõ]
var SPEED = { motorcycle: [38, 30, 18], car: [42, 28, 6] };

export function createMockCity() {
  var nodes = [], edges = [], adj = [];
  var proj = makeProjector(ORIGIN.lat, ORIGIN.lon);

  function id(c, r) { return r * 5 + c; }
  function addEdge(a, b, road) {
    edges.push({ a: a, b: b, name: road[0], cls: road[1], len: dist(nodes[a].x, nodes[a].y, nodes[b].x, nodes[b].y) });
  }
  function split(a, b, t) {
    for (var i = 0; i < edges.length; i++) {
      var e = edges[i];
      if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) {
        var n = nodes.length;
        nodes.push({ x: nodes[a].x + t * (nodes[b].x - nodes[a].x), y: nodes[a].y + t * (nodes[b].y - nodes[a].y) });
        edges.splice(i, 1);
        addEdge(a, n, [e.name, e.cls]);
        addEdge(n, b, [e.name, e.cls]);
        return n;
      }
    }
    return -1;
  }

  var r, c;
  for (r = 0; r < 5; r++) {
    for (c = 0; c < 5; c++) {
      nodes.push({
        x: COLS[c] + ((c * 37 + r * 61) % 7 - 3) * 14 + (c === 0 ? 70 * Math.sin(r * 0.9) : 0),
        y: ROWS[r] + ((c * 53 + r * 29) % 7 - 3) * 12
      });
    }
  }
  for (c = 0; c < 5; c++) for (r = 0; r < 4; r++) if (!(c === 1 && r === 3)) addEdge(id(c, r), id(c, r + 1), VERTICAL[c]);
  for (r = 0; r < 5; r++) for (c = 0; c < 4; c++) if (!(r === 0 && c === 3)) addEdge(id(c, r), id(c + 1, r), HORIZONTAL[r]);
  var m1 = split(id(1, 1), id(2, 1), 0.5), m2 = split(id(1, 2), id(2, 2), 0.45);
  addEdge(m1, m2, ['Ngõ 9 Huỳnh Thúc Kháng', 2]);
  var m3 = split(id(3, 2), id(3, 3), 0.5), m4 = split(id(4, 2), id(4, 3), 0.55);
  addEdge(m3, m4, ['Ngõ 29 Láng Hạ', 2]);
  var m5 = split(id(0, 2), id(0, 3), 0.5), m6 = split(id(1, 2), id(1, 3), 0.5);
  addEdge(m5, m6, ['Ngõ 1194 Đường Láng', 2]);

  for (var i = 0; i < nodes.length; i++) adj.push([]);
  for (i = 0; i < edges.length; i++) {
    adj[edges[i].a].push({ to: edges[i].b, e: edges[i] });
    adj[edges[i].b].push({ to: edges[i].a, e: edges[i] });
  }

  var places = [
    { id: 'home', name: 'Nhà riêng', address: 'Ngõ 1194 Đường Láng', node: m6, kind: 'home' },
    { id: 'work', name: 'Cơ quan', address: 'Láng Hạ, giao Cầu Giấy', node: id(4, 4), kind: 'work' },
    { id: 'p1', name: 'Chùa Láng', address: 'Chùa Láng, giao Pháo Đài Láng', node: id(1, 2) },
    { id: 'p2', name: 'Cây xăng Thái Thịnh', address: 'Thái Thịnh, giao Nguyễn Chí Thanh', node: id(2, 0) },
    { id: 'p3', name: 'Rạp chiếu phim Láng Hạ', address: 'Láng Hạ, giao Ngõ 29', node: m4 },
    { id: 'p4', name: 'Chợ Nguyên Hồng', address: 'Nguyên Hồng, giao Đê La Thành', node: id(3, 3) },
    { id: 'p5', name: 'Bến xe buýt Cầu Giấy', address: 'Cầu Giấy, giao Đường Láng', node: id(0, 4) }
  ];
  for (i = 0; i < places.length; i++) {
    places[i].x = nodes[places[i].node].x;
    places[i].y = nodes[places[i].node].y;
  }

  function fold(s) {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }

  function shortest(from, to, vehicle, banNode) {
    var n = nodes.length, d = [], prev = [], done = [], k;
    for (k = 0; k < n; k++) { d.push(Infinity); prev.push(-1); done.push(false); }
    d[from] = 0;
    for (;;) {
      var u = -1;
      for (k = 0; k < n; k++) if (!done[k] && (u < 0 || d[k] < d[u])) u = k;
      if (u < 0 || d[u] === Infinity || u === to) break;
      done[u] = true;
      for (k = 0; k < adj[u].length; k++) {
        var l = adj[u][k];
        if (u === from && l.to === banNode) continue; // không quay đầu ngay tại điểm xuất phát
        var w = l.e.len / (SPEED[vehicle][l.e.cls] / 3.6);
        if (d[u] + w < d[l.to]) { d[l.to] = d[u] + w; prev[l.to] = u; }
      }
    }
    if (d[to] === Infinity) return null;
    var path = [to];
    while (path[0] !== from) path.unshift(prev[path[0]]);
    return path;
  }

  function edgeBetween(a, b) {
    for (var k = 0; k < adj[a].length; k++) if (adj[a][k].to === b) return adj[a][k].e;
    return null;
  }

  var routeCounter = 0;

  return {
    origin: ORIGIN,
    projector: proj,
    nodes: nodes,
    edges: edges,
    places: places,
    startNode: id(0, 0),
    bounds: { x0: -120, y0: -120, x1: 1760, y1: 1660 },

    neighbors: function (node) { return adj[node]; },

    // Tìm kiếm theo tên và địa chỉ, không phân biệt dấu; ưu tiên kết quả gần vị trí hiện tại.
    search: function (query, near) {
      var q = fold(query.trim()), out = [];
      for (var k = 0; k < places.length; k++) {
        var p = places[k];
        if (!q || fold(p.name).indexOf(q) >= 0 || fold(p.address).indexOf(q) >= 0) {
          out.push({ place: p, distance: dist(near.x, near.y, p.x, p.y) });
        }
      }
      out.sort(function (a, b) { return a.distance - b.distance; });
      return out;
    },

    // Điểm chọn trực tiếp trên bản đồ: lấy nút giao gần nhất.
    placeAt: function (x, y) {
      var best = 0;
      for (var k = 1; k < nodes.length; k++) {
        if (dist(x, y, nodes[k].x, nodes[k].y) < dist(x, y, nodes[best].x, nodes[best].y)) best = k;
      }
      return { id: 'pin' + best, name: 'Điểm đã chọn', address: adj[best][0].e.name, node: best, x: nodes[best].x, y: nodes[best].y };
    },

    // from: {node} hoặc {x, y, viaNode, fromNode, name, cls} khi đang ở giữa một đoạn đường và hướng về viaNode.
    route: function (from, place, vehicle) {
      var start = from.viaNode !== undefined ? from.viaNode : from.node;
      var path = shortest(start, place.node, vehicle, from.fromNode);
      if (!path) path = shortest(start, place.node, vehicle, undefined);
      if (!path) return null;
      var pts = [], nodeIds = [], names = [], cls = [], time = 0, k;
      if (from.viaNode !== undefined) {
        pts.push([from.x, from.y]); nodeIds.push(-1);
        names.push(from.name); cls.push(from.cls);
        time += dist(from.x, from.y, nodes[start].x, nodes[start].y) / (SPEED[vehicle][from.cls] / 3.6);
      }
      for (k = 0; k < path.length; k++) {
        pts.push([nodes[path[k]].x, nodes[path[k]].y]);
        nodeIds.push(path[k]);
        if (k > 0) {
          var e = edgeBetween(path[k - 1], path[k]);
          names.push(e.name); cls.push(e.cls);
          time += e.len / (SPEED[vehicle][e.cls] / 3.6);
        }
      }
      if (pts.length < 2) return null;
      var route = buildRoute('r' + (++routeCounter).toString(36), pts, maneuversFromGeometry(pts, names), time * 1.15);
      route.nodeIds = nodeIds;
      route.names = names;
      route.cls = cls;
      route.vehicle = vehicle;
      return route;
    },

    speedOf: function (cls, vehicle) { return SPEED[vehicle][cls] / 3.6; },

    // Các đoạn đường nằm trong ô (tx, ty), đã cắt theo biên ô.
    roadsInTile: function (tx, ty, size) {
      var x0 = tx * size, y0 = ty * size, out = [];
      for (var k = 0; k < edges.length; k++) {
        var e = edges[k], a = nodes[e.a], b = nodes[e.b];
        var s = clipSegment(a.x, a.y, b.x, b.y, x0, y0, x0 + size, y0 + size);
        if (s && (s[0] !== s[2] || s[1] !== s[3])) out.push({ cls: e.cls, name: e.name, pts: [[s[0], s[1]], [s[2], s[3]]] });
      }
      return out;
    }
  };
}
