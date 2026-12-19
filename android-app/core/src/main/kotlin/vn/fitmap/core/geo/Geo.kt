// Hình học phẳng cục bộ. Bản Kotlin của shared/geo.js, phải cho kết quả trùng với bản JS.
package vn.fitmap.core.geo

import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

const val EARTH_R: Double = 6371000.0
private const val DEG: Double = Math.PI / 180

/** Điểm trong hệ phẳng cục bộ: x hướng Đông, y hướng Bắc, đơn vị mét. */
data class Pt(val x: Double, val y: Double)

/** Tọa độ địa lý WGS-84, đơn vị độ. */
data class LatLon(val lat: Double, val lon: Double)

/** Hình chiếu của một điểm lên đoạn thẳng: t ∈ [0,1], d = khoảng cách từ điểm tới hình chiếu. */
data class Projection(val t: Double, val x: Double, val y: Double, val d: Double)

/** Phép chiếu equirectangular quanh điểm gốc: sai số < 0,1 % trong bán kính 20 km. */
class Projector(val lat0: Double, val lon0: Double) {
    private val k: Double = cos(lat0 * DEG)
    private val m: Double = EARTH_R * DEG

    fun toXY(lat: Double, lon: Double): Pt = Pt((lon - lon0) * m * k, (lat - lat0) * m)

    fun toLatLon(x: Double, y: Double): LatLon = LatLon(lat0 + y / m, lon0 + x / (m * k))
}

fun haversine(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
    val dLat = (lat2 - lat1) * DEG
    val dLon = (lon2 - lon1) * DEG
    val a = sin(dLat / 2) * sin(dLat / 2) +
        cos(lat1 * DEG) * cos(lat2 * DEG) * sin(dLon / 2) * sin(dLon / 2)
    return 2 * EARTH_R * asin(min(1.0, sqrt(a)))
}

fun dist(ax: Double, ay: Double, bx: Double, by: Double): Double {
    val dx = bx - ax
    val dy = by - ay
    return sqrt(dx * dx + dy * dy)
}

/** Góc phương vị (độ, 0 = Bắc, tăng theo chiều kim đồng hồ) của vector A→B. */
fun bearing(ax: Double, ay: Double, bx: Double, by: Double): Double {
    val b = atan2(bx - ax, by - ay) / DEG
    return if (b < 0) b + 360 else b
}

/** Hiệu góc có dấu b − a trong khoảng (−180, 180]. Dương = lệch phải. */
fun angleDiff(a: Double, b: Double): Double {
    var d = (b - a) % 360
    if (d > 180) d -= 360
    if (d <= -180) d += 360
    return d
}

/** Hình chiếu của P lên đoạn AB. */
fun projectOnSegment(px: Double, py: Double, ax: Double, ay: Double, bx: Double, by: Double): Projection {
    val dx = bx - ax
    val dy = by - ay
    val l2 = dx * dx + dy * dy
    var t = if (l2 == 0.0) 0.0 else ((px - ax) * dx + (py - ay) * dy) / l2
    if (t < 0) t = 0.0 else if (t > 1) t = 1.0
    val x = ax + t * dx
    val y = ay + t * dy
    return Projection(t, x, y, dist(px, py, x, y))
}

/** Google Encoded Polyline (định dạng trường `points` của VIETMAP Route v4). Mặc định 5 chữ số thập phân. */
fun decodePolyline(str: String, precision: Int = 5): List<LatLon> {
    val factor = 10.0.pow(precision)
    val out = ArrayList<LatLon>()
    var index = 0
    var lat = 0
    var lon = 0
    while (index < str.length) {
        val pair = IntArray(2)
        for (k in 0 until 2) {
            var result = 0
            var shift = 0
            var b: Int
            do {
                // Hết chuỗi giữa chừng: bản JS nhận NaN và dừng vòng lặp, ở đây dùng 0 cho cùng kết quả.
                b = if (index < str.length) str[index].code - 63 else 0
                index++
                result = result or ((b and 0x1f) shl shift)
                shift += 5
            } while (b >= 0x20)
            pair[k] = if ((result and 1) != 0) (result shr 1).inv() else (result shr 1)
        }
        lat += pair[0]
        lon += pair[1]
        out.add(LatLon(lat / factor, lon / factor))
    }
    return out
}

fun encodePolyline(points: List<LatLon>, precision: Int = 5): String {
    val factor = 10.0.pow(precision)
    val out = StringBuilder()
    var pLat = 0
    var pLon = 0
    for (p in points) {
        val lat = Math.round(p.lat * factor).toInt()
        val lon = Math.round(p.lon * factor).toInt()
        encodeSigned(lat - pLat, out)
        encodeSigned(lon - pLon, out)
        pLat = lat
        pLon = lon
    }
    return out.toString()
}

private fun encodeSigned(v: Int, out: StringBuilder) {
    var n = if (v < 0) (v shl 1).inv() else (v shl 1)
    while (n >= 0x20) {
        out.append(((0x20 or (n and 0x1f)) + 63).toChar())
        n = n shr 5
    }
    out.append((n + 63).toChar())
}

/**
 * Cắt đoạn AB theo hình chữ nhật [x0,x1]×[y0,y1] (Liang–Barsky).
 * Trả về [ax', ay', bx', by'] hoặc null nếu đoạn nằm ngoài.
 */
fun clipSegment(
    ax: Double, ay: Double, bx: Double, by: Double,
    x0: Double, y0: Double, x1: Double, y1: Double
): DoubleArray? {
    val dx = bx - ax
    val dy = by - ay
    var t0 = 0.0
    var t1 = 1.0
    val p = doubleArrayOf(-dx, dx, -dy, dy)
    val q = doubleArrayOf(ax - x0, x1 - ax, ay - y0, y1 - ay)
    for (i in 0 until 4) {
        if (p[i] == 0.0) {
            if (q[i] < 0) return null
        } else {
            val r = q[i] / p[i]
            if (p[i] < 0) {
                if (r > t1) return null
                if (r > t0) t0 = r
            } else {
                if (r < t0) return null
                if (r < t1) t1 = r
            }
        }
    }
    return doubleArrayOf(ax + t0 * dx, ay + t0 * dy, ax + t1 * dx, ay + t1 * dy)
}
