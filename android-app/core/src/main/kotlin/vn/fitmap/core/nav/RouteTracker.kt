// Lõi dẫn đường: bám vị trí vào tuyến, tính khoảng cách tới điểm rẽ, phát hiện lệch tuyến.
// Bản Kotlin của shared/navigator.js (và hàm pointAt của shared/watch-renderer.js).
// Tọa độ là mét trong hệ phẳng cục bộ (vn.fitmap.core.geo).
package vn.fitmap.core.nav

import vn.fitmap.core.geo.Projection
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.geo.angleDiff
import vn.fitmap.core.geo.bearing
import vn.fitmap.core.geo.dist
import vn.fitmap.core.geo.projectOnSegment
import vn.fitmap.core.protocol.Sign
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Điểm rẽ đầu vào: chỉ số điểm trên tuyến, mã rẽ, tên đường sắp rẽ vào. */
data class ManeuverSpec(val idx: Int, val sign: Int, val street: String = "")

/** Điểm rẽ trên tuyến đã dựng. [at] = quãng đường từ đầu tuyến tới điểm rẽ (mét). */
data class Maneuver(val idx: Int, val sign: Int, val street: String, val at: Double)

/** Tuyến đường. [cum] = quãng đường cộng dồn tới từng điểm, [time] = tổng thời gian (giây). */
class Route(
    val id: String,
    val pts: List<Pt>,
    val cum: DoubleArray,
    val total: Double,
    val maneuvers: List<Maneuver>,
    val time: Double
)

/** Tạo tuyến từ chuỗi điểm và danh sách điểm rẽ. Tự thêm điểm rẽ "Đến nơi" nếu thiếu. */
fun buildRoute(id: String, pts: List<Pt>, maneuvers: List<ManeuverSpec>, totalTimeSec: Double = 0.0): Route {
    require(pts.size >= 2) { "Tuyến phải có ít nhất 2 điểm" }
    val cum = DoubleArray(pts.size)
    for (i in 1 until pts.size) {
        cum[i] = cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y)
    }
    val total = cum[cum.size - 1]
    val mans = ArrayList<Maneuver>(maneuvers.size + 1)
    for (m in maneuvers) {
        require(m.idx >= 0 && m.idx < pts.size) { "Chỉ số điểm rẽ ${m.idx} nằm ngoài tuyến" }
        mans.add(Maneuver(m.idx, m.sign, m.street, cum[m.idx]))
    }
    if (mans.isEmpty() || mans[mans.size - 1].sign != Sign.FINISH) {
        mans.add(Maneuver(pts.size - 1, Sign.FINISH, "", total))
    }
    return Route(id, pts, cum, total, mans, if (totalTimeSec.isNaN()) 0.0 else totalTimeSec)
}

/** Suy ra mã hướng rẽ từ góc lệch (độ, dương = phải). */
fun signFromAngle(delta: Double): Int {
    val a = abs(delta)
    if (a > 160) return Sign.U_TURN
    val right = delta > 0
    if (a < 20) return Sign.CONTINUE
    if (a < 50) return if (right) Sign.SLIGHT_RIGHT else Sign.SLIGHT_LEFT
    if (a < 125) return if (right) Sign.RIGHT else Sign.LEFT
    return if (right) Sign.SHARP_RIGHT else Sign.SHARP_LEFT
}

data class NavOptions(
    val offRouteMeters: Double = 35.0,     // ngưỡng lệch tuyến tối thiểu
    val offRouteAccuracyK: Double = 1.5,   // ngưỡng = max(offRouteMeters, accuracy × K)
    val offRouteFixes: Int = 3,            // số lần định vị liên tiếp vượt ngưỡng
    val arriveMeters: Double = 25.0,
    val searchBack: Int = 2,               // cửa sổ tìm đoạn gần nhất quanh đoạn hiện tại
    val searchAhead: Int = 12
)

/** Một lần định vị trong hệ phẳng: [speed] m/s, [bearing] độ, [accuracy] mét. */
data class Fix(val x: Double, val y: Double, val speed: Double, val bearing: Double, val accuracy: Double = 0.0)

class TrackResult(
    val x: Double,
    val y: Double,
    val seg: Int,
    val along: Double,
    val routeBearing: Double,
    val distanceFromRoute: Double,
    val offRoute: Boolean,
    val maneuver: Maneuver,
    val maneuverIndex: Int,
    val distanceToTurn: Double,
    val remainingDistance: Double,
    val remainingTime: Long,
    val arrived: Boolean
)

class RouteTracker(val route: Route, private val o: NavOptions = NavOptions()) {
    private var seg = 0
    private var offCount = 0
    private var manIdx = 0

    private class Near(val p: Projection, val seg: Int)

    private fun nearest(x: Double, y: Double, from: Int, to: Int): Near? {
        var best: Near? = null
        val pts = route.pts
        for (i in max(0, from)..min(pts.size - 2, to)) {
            val a = pts[i]
            val b = pts[i + 1]
            val p = projectOnSegment(x, y, a.x, a.y, b.x, b.y)
            if (best == null || p.d < best.p.d) best = Near(p, i)
        }
        return best
    }

    fun update(fix: Fix): TrackResult {
        val pts = route.pts
        val acc = if (fix.accuracy.isNaN()) 0.0 else fix.accuracy
        val limit = max(o.offRouteMeters, acc * o.offRouteAccuracyK)
        var near = nearest(fix.x, fix.y, seg - o.searchBack, seg + o.searchAhead)
        if (near == null || near.p.d > limit) {
            val g = nearest(fix.x, fix.y, 0, pts.size - 2)
            // Chỉ nhảy sang đoạn xa khi nó gần rõ rệt, tránh bám nhầm ở đoạn tuyến tự cắt.
            if (g != null && (near == null || g.p.d < near.p.d - 10)) near = g
        }
        val n = near ?: throw IllegalStateException("Tuyến không có đoạn nào")
        val p = n.p
        seg = n.seg
        val a = pts[seg]
        val b = pts[seg + 1]
        val along = route.cum[seg] + p.t * (route.cum[seg + 1] - route.cum[seg])

        if (p.d > limit) offCount++ else offCount = 0

        val mans = route.maneuvers
        while (manIdx < mans.size - 1 && mans[manIdx].at <= along + 5) manIdx++
        val man = mans[manIdx]
        val remaining = max(0.0, route.total - along)
        val avg = if (route.time > 0) route.total / route.time else 8.0

        return TrackResult(
            x = p.x, y = p.y, seg = seg, along = along,
            routeBearing = bearing(a.x, a.y, b.x, b.y),
            distanceFromRoute = p.d,
            offRoute = offCount >= o.offRouteFixes,
            maneuver = man,
            maneuverIndex = manIdx,
            distanceToTurn = max(0.0, man.at - along),
            remainingDistance = remaining,
            remainingTime = Math.round(remaining / avg),
            arrived = remaining <= o.arriveMeters
        )
    }
}

/** Điểm trên tuyến tại quãng đường [along] (mét tính từ đầu tuyến). */
fun pointAt(route: Route, along: Double): Pt {
    val c = route.cum
    val n = c.size
    val pts = route.pts
    if (along <= 0) return pts[0]
    if (along >= c[n - 1]) return pts[n - 1]
    var lo = 0
    var hi = n - 1
    while (hi - lo > 1) {
        val mid = (lo + hi) shr 1
        if (c[mid] <= along) lo = mid else hi = mid
    }
    val t = (along - c[lo]) / (c[hi] - c[lo])
    val a = pts[lo]
    val b = pts[hi]
    return Pt(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y))
}

/**
 * Sinh danh sách điểm rẽ từ hình học khi nhà cung cấp không trả chỉ dẫn (Mock Provider).
 * names[i] = tên đường của đoạn i → i+1.
 */
fun maneuversFromGeometry(pts: List<Pt>, names: List<String>): List<ManeuverSpec> {
    val out = ArrayList<ManeuverSpec>()
    for (i in 1 until pts.size - 1) {
        val b1 = bearing(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y)
        val b2 = bearing(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)
        val d = angleDiff(b1, b2)
        val renamed = names[i] != names[i - 1]
        val sign = signFromAngle(d)
        if (sign != Sign.CONTINUE || (renamed && abs(d) >= 20)) {
            out.add(ManeuverSpec(i, sign, names[i]))
        }
    }
    out.add(ManeuverSpec(pts.size - 1, Sign.FINISH, ""))
    return out
}

fun signText(sign: Int): String = when (sign) {
    Sign.U_TURN -> "Quay đầu"
    Sign.SHARP_LEFT -> "Rẽ gắt trái"
    Sign.LEFT -> "Rẽ trái"
    Sign.SLIGHT_LEFT -> "Chếch trái"
    Sign.KEEP_LEFT -> "Đi về bên trái"
    Sign.CONTINUE -> "Đi thẳng"
    Sign.SLIGHT_RIGHT -> "Chếch phải"
    Sign.RIGHT -> "Rẽ phải"
    Sign.SHARP_RIGHT -> "Rẽ gắt phải"
    Sign.KEEP_RIGHT -> "Đi về bên phải"
    Sign.ROUNDABOUT -> "Vào vòng xuyến"
    Sign.VIA -> "Điểm dừng"
    Sign.FINISH -> "Đến nơi"
    else -> "Đi tiếp"
}

/** Khoảng cách dạng chữ: "3,2 km", "13 km", "150 m". Dấu thập phân là dấu phẩy. */
fun formatDistance(m: Double): String {
    if (m >= 1000) {
        val km = m / 1000
        if (km >= 10) return Math.round(km).toString() + " km"
        val tenths = Math.round(km * 10) // JS: Math.round(km * 10) / 10 rồi đổi '.' thành ','
        val whole = tenths / 10
        val frac = tenths % 10
        return (if (frac == 0L) whole.toString() else "$whole,$frac") + " km"
    }
    if (m >= 100) return (Math.round(m / 50) * 50).toString() + " m"
    return (Math.round(m / 10) * 10).toString() + " m"
}

fun formatDuration(sec: Double): String {
    val minutes = max(1L, Math.round(sec / 60))
    if (minutes < 60) return "$minutes phút"
    val h = minutes / 60
    val r = minutes % 60
    return "$h giờ" + (if (r != 0L) " $r phút" else "")
}
