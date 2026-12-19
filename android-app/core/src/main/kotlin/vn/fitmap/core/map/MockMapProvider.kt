// Nguồn bản đồ mô phỏng, dùng được khi chưa có API key. Bản Kotlin của simulator/src/mock-city.js:
// cùng mạng lưới, cùng thuật toán tìm đường nên cho cùng tuyến và cùng ô bản đồ với bản JS.
// Tên đường lấy theo khu vực Láng (Hà Nội) nhưng hình học là lưới giản lược, KHÔNG phải dữ liệu bản đồ thật.
package vn.fitmap.core.map

import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.Projector
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.geo.clipSegment
import vn.fitmap.core.geo.dist
import vn.fitmap.core.nav.Route
import vn.fitmap.core.nav.buildRoute
import vn.fitmap.core.nav.maneuversFromGeometry
import java.text.Normalizer

class MockMapProvider(val origin: LatLon = DEFAULT_ORIGIN) : PlaceSearch, Router, RoadGeometrySource {

    class Node(val x: Double, val y: Double)
    class Edge(val a: Int, val b: Int, val name: String, val cls: Int, val len: Double)
    class Link(val to: Int, val e: Edge)
    class Place(val id: String, val name: String, val address: String, val node: Int, val x: Double, val y: Double)

    /** Điểm xuất phát nằm giữa một đoạn đường, đang hướng về nút [viaNode] và vừa rời nút [fromNode]. */
    class MidEdgeStart(val x: Double, val y: Double, val viaNode: Int, val fromNode: Int, val name: String, val cls: Int)

    val projector = Projector(origin.lat, origin.lon)
    val nodes = ArrayList<Node>()
    val edges = ArrayList<Edge>()
    private val adj = ArrayList<ArrayList<Link>>()
    val places: List<Place>
    val startNode: Int = id(0, 0)
    private var routeCounter = 0

    private fun id(c: Int, r: Int): Int = r * 5 + c

    private fun addEdge(a: Int, b: Int, name: String, cls: Int) {
        edges.add(Edge(a, b, name, cls, dist(nodes[a].x, nodes[a].y, nodes[b].x, nodes[b].y)))
    }

    private fun split(a: Int, b: Int, t: Double): Int {
        for (i in edges.indices) {
            val e = edges[i]
            if ((e.a == a && e.b == b) || (e.a == b && e.b == a)) {
                val n = nodes.size
                nodes.add(Node(nodes[a].x + t * (nodes[b].x - nodes[a].x), nodes[a].y + t * (nodes[b].y - nodes[a].y)))
                edges.removeAt(i)
                addEdge(a, n, e.name, e.cls)
                addEdge(n, b, e.name, e.cls)
                return n
            }
        }
        return -1
    }

    init {
        for (r in 0 until 5) {
            for (c in 0 until 5) {
                nodes.add(
                    Node(
                        // StrictMath (fdlibm) để kết quả không phụ thuộc máy ảo.
                        COLS[c] + ((c * 37 + r * 61) % 7 - 3) * 14 + (if (c == 0) 70 * StrictMath.sin(r * 0.9) else 0.0),
                        (ROWS[r] + ((c * 53 + r * 29) % 7 - 3) * 12).toDouble()
                    )
                )
            }
        }
        for (c in 0 until 5) for (r in 0 until 4) {
            if (!(c == 1 && r == 3)) addEdge(id(c, r), id(c, r + 1), VERTICAL_NAMES[c], VERTICAL_CLS[c])
        }
        for (r in 0 until 5) for (c in 0 until 4) {
            if (!(r == 0 && c == 3)) addEdge(id(c, r), id(c + 1, r), HORIZONTAL_NAMES[r], HORIZONTAL_CLS[r])
        }
        val m1 = split(id(1, 1), id(2, 1), 0.5)
        val m2 = split(id(1, 2), id(2, 2), 0.45)
        addEdge(m1, m2, "Ngõ 9 Huỳnh Thúc Kháng", 2)
        val m3 = split(id(3, 2), id(3, 3), 0.5)
        val m4 = split(id(4, 2), id(4, 3), 0.55)
        addEdge(m3, m4, "Ngõ 29 Láng Hạ", 2)
        val m5 = split(id(0, 2), id(0, 3), 0.5)
        val m6 = split(id(1, 2), id(1, 3), 0.5)
        addEdge(m5, m6, "Ngõ 1194 Đường Láng", 2)

        for (i in nodes.indices) adj.add(ArrayList())
        for (e in edges) {
            adj[e.a].add(Link(e.b, e))
            adj[e.b].add(Link(e.a, e))
        }

        places = listOf(
            place("home", "Nhà riêng", "Ngõ 1194 Đường Láng", m6),
            place("work", "Cơ quan", "Láng Hạ, giao Cầu Giấy", id(4, 4)),
            place("p1", "Chùa Láng", "Chùa Láng, giao Pháo Đài Láng", id(1, 2)),
            place("p2", "Cây xăng Thái Thịnh", "Thái Thịnh, giao Nguyễn Chí Thanh", id(2, 0)),
            place("p3", "Rạp chiếu phim Láng Hạ", "Láng Hạ, giao Ngõ 29", m4),
            place("p4", "Chợ Nguyên Hồng", "Nguyên Hồng, giao Đê La Thành", id(3, 3)),
            place("p5", "Bến xe buýt Cầu Giấy", "Cầu Giấy, giao Đường Láng", id(0, 4))
        )
    }

    private fun place(id: String, name: String, address: String, node: Int): Place =
        Place(id, name, address, node, nodes[node].x, nodes[node].y)

    private fun fold(s: String): String =
        Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("[\\u0300-\\u036f]"), "")
            .replace("đ", "d")

    private fun speed(vehicle: Vehicle, cls: Int): Double {
        val kmh = if (vehicle == Vehicle.CAR) SPEED_CAR[cls] else SPEED_MOTORCYCLE[cls]
        return kmh / 3.6
    }

    private fun shortest(from: Int, to: Int, vehicle: Vehicle, banNode: Int): List<Int>? {
        val n = nodes.size
        val d = DoubleArray(n) { Double.POSITIVE_INFINITY }
        val prev = IntArray(n) { -1 }
        val done = BooleanArray(n)
        d[from] = 0.0
        while (true) {
            var u = -1
            for (k in 0 until n) if (!done[k] && (u < 0 || d[k] < d[u])) u = k
            if (u < 0 || d[u] == Double.POSITIVE_INFINITY || u == to) break
            done[u] = true
            for (l in adj[u]) {
                if (u == from && l.to == banNode) continue // không quay đầu ngay tại điểm xuất phát
                val w = l.e.len / speed(vehicle, l.e.cls)
                if (d[u] + w < d[l.to]) {
                    d[l.to] = d[u] + w
                    prev[l.to] = u
                }
            }
        }
        if (d[to] == Double.POSITIVE_INFINITY) return null
        val path = ArrayList<Int>()
        path.add(to)
        while (path[0] != from) path.add(0, prev[path[0]])
        return path
    }

    private fun edgeBetween(a: Int, b: Int): Edge? {
        for (l in adj[a]) if (l.to == b) return l.e
        return null
    }

    fun neighbors(node: Int): List<Link> = adj[node]

    /** Nút giao gần điểm (x, y) nhất. */
    fun nearestNode(x: Double, y: Double): Int {
        var best = 0
        for (k in 1 until nodes.size) {
            if (dist(x, y, nodes[k].x, nodes[k].y) < dist(x, y, nodes[best].x, nodes[best].y)) best = k
        }
        return best
    }

    /** Tìm theo tên và địa chỉ, không phân biệt dấu; kết quả gần (nearX, nearY) đứng trước. */
    fun search(query: String, nearX: Double, nearY: Double): List<Pair<Place, Double>> {
        val q = fold(query.trim())
        val out = ArrayList<Pair<Place, Double>>()
        for (p in places) {
            if (q.isEmpty() || fold(p.name).contains(q) || fold(p.address).contains(q)) {
                out.add(Pair(p, dist(nearX, nearY, p.x, p.y)))
            }
        }
        return out.sortedBy { it.second }
    }

    /** Tuyến giữa hai nút trong hệ phẳng của [projector]. Trả về null khi không có đường. */
    fun routeBetweenNodes(fromNode: Int, toNode: Int, vehicle: Vehicle): Route? =
        buildMockRoute(null, fromNode, toNode, vehicle)

    /** Tuyến từ một điểm nằm giữa đoạn đường. */
    fun routeFromMidEdge(from: MidEdgeStart, toNode: Int, vehicle: Vehicle): Route? =
        buildMockRoute(from, from.viaNode, toNode, vehicle)

    private fun buildMockRoute(mid: MidEdgeStart?, start: Int, toNode: Int, vehicle: Vehicle): Route? {
        val path = shortest(start, toNode, vehicle, mid?.fromNode ?: -1)
            ?: shortest(start, toNode, vehicle, -1)
            ?: return null
        val pts = ArrayList<Pt>()
        val names = ArrayList<String>()
        var time = 0.0
        if (mid != null) {
            pts.add(Pt(mid.x, mid.y))
            names.add(mid.name)
            time += dist(mid.x, mid.y, nodes[start].x, nodes[start].y) / speed(vehicle, mid.cls)
        }
        for (k in path.indices) {
            pts.add(Pt(nodes[path[k]].x, nodes[path[k]].y))
            if (k > 0) {
                val e = edgeBetween(path[k - 1], path[k]) ?: return null
                names.add(e.name)
                time += e.len / speed(vehicle, e.cls)
            }
        }
        if (pts.size < 2) return null
        routeCounter++
        return buildRoute("r" + Integer.toString(routeCounter, 36), pts, maneuversFromGeometry(pts, names), time * 1.15)
    }

    // ---- RoadGeometrySource ----

    override fun roadsInTile(tx: Int, ty: Int, size: Int): List<RoadWay> {
        val x0 = (tx * size).toDouble()
        val y0 = (ty * size).toDouble()
        val out = ArrayList<RoadWay>()
        for (e in edges) {
            val a = nodes[e.a]
            val b = nodes[e.b]
            val s = clipSegment(a.x, a.y, b.x, b.y, x0, y0, x0 + size, y0 + size)
            if (s != null && (s[0] != s[2] || s[1] != s[3])) {
                out.add(RoadWay(e.cls, e.name, listOf(Pt(s[0], s[1]), Pt(s[2], s[3]))))
            }
        }
        return out
    }

    // ---- PlaceSearch ----

    override fun autocomplete(text: String, focus: LatLon?): List<PlaceSuggestion> {
        val near = if (focus != null) projector.toXY(focus.lat, focus.lon) else Pt(0.0, 0.0)
        return search(text, near.x, near.y).map { (p, d) ->
            PlaceSuggestion(p.id, p.name, p.address, p.name + ", " + p.address, if (focus != null) d / 1000 else null)
        }
    }

    override fun detail(refId: String): PlaceDetail? {
        val p = places.firstOrNull { it.id == refId } ?: return null
        return PlaceDetail(p.id, p.name, p.address, p.name + ", " + p.address, projector.toLatLon(p.x, p.y))
    }

    override fun reverse(location: LatLon): List<PlaceDetail> {
        val xy = projector.toXY(location.lat, location.lon)
        val best = nearestNode(xy.x, xy.y)
        val street = adj[best][0].e.name
        return listOf(
            PlaceDetail("pin$best", "Điểm đã chọn", street, street, projector.toLatLon(nodes[best].x, nodes[best].y))
        )
    }

    // ---- Router ----

    override fun route(from: LatLon, to: LatLon, vehicle: Vehicle, headingDeg: Double?): RouteResult {
        val a = projector.toXY(from.lat, from.lon)
        val b = projector.toXY(to.lat, to.lon)
        val r = routeBetweenNodes(nearestNode(a.x, a.y), nearestNode(b.x, b.y), vehicle)
            ?: throw MapProviderException("Không tìm được tuyến trong bản đồ mô phỏng", code = "ZERO_RESULTS")
        val points = r.pts.map { projector.toLatLon(it.x, it.y) }
        val instructions = r.maneuvers.map { RouteInstruction(it.idx, it.sign, it.street) }
        return RouteResult(points, instructions, r.total, r.time)
    }

    companion object {
        val DEFAULT_ORIGIN = LatLon(21.0105, 105.8005)
        private val COLS = intArrayOf(0, 430, 820, 1230, 1640)
        private val ROWS = intArrayOf(0, 390, 770, 1160, 1540)
        private val VERTICAL_NAMES = arrayOf("Đường Láng", "Pháo Đài Láng", "Nguyễn Chí Thanh", "Nguyên Hồng", "Láng Hạ")
        private val VERTICAL_CLS = intArrayOf(0, 2, 0, 1, 0)
        private val HORIZONTAL_NAMES = arrayOf("Thái Thịnh", "Huỳnh Thúc Kháng", "Chùa Láng", "Đê La Thành", "Cầu Giấy")
        private val HORIZONTAL_CLS = intArrayOf(1, 0, 1, 0, 0)

        // km/h theo lớp đường [trục chính, đường nhánh, ngõ]
        private val SPEED_MOTORCYCLE = doubleArrayOf(38.0, 30.0, 18.0)
        private val SPEED_CAR = doubleArrayOf(42.0, 28.0, 6.0)
    }
}
