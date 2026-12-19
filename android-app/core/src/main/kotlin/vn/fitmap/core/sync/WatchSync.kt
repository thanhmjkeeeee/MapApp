// Bộ đồng bộ phía điện thoại: biến trạng thái dẫn đường thành bản tin gửi xuống đồng hồ.
// Bản Kotlin của shared/phone-sync.js. Không an toàn đa luồng: gọi mọi hàm từ cùng một luồng.
package vn.fitmap.core.sync

import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.map.RoadGeometrySource
import vn.fitmap.core.nav.Fix
import vn.fitmap.core.nav.Route
import vn.fitmap.core.nav.TrackResult
import vn.fitmap.core.nav.pointAt
import vn.fitmap.core.protocol.DEFAULT_MAX_FRAME
import vn.fitmap.core.protocol.MsgType
import vn.fitmap.core.protocol.Sign
import vn.fitmap.core.protocol.encodeMessage
import vn.fitmap.core.protocol.msgOf
import vn.fitmap.core.protocol.packPoints
import kotlin.math.floor
import kotlin.math.min

fun interface FrameSender {
    /** [frameCount] = tổng số khung của bản tin ở khung đầu tiên, 0 ở các khung tiếp theo. */
    fun send(frame: String, type: String, frameCount: Int)
}

/** Thông tin hành trình gửi trong NAVIGATION_START. [vehicle]: "motorcycle" hoặc "car". */
data class RouteMeta(val vehicle: String, val destination: String)

class WatchSync(
    private val origin: LatLon,
    private val sender: FrameSender,
    /** Nguồn ô bản đồ. Được gọi đồng bộ trong lúc gửi nên phải trả về ngay (dữ liệu đã có sẵn hoặc đã cache). */
    private val tiles: RoadGeometrySource,
    tileSize: Int = 400,
    private val maxFrame: Int = DEFAULT_MAX_FRAME,
    maxTiles: Int = 16,
    private val onCommand: ((String) -> Unit)? = null
) {
    private val size: Int = if (tileSize > 0) tileSize else 400
    private val maxTiles: Int = if (maxTiles > 0) maxTiles else 16
    private var seq = 0
    private var xfer = 0
    private var route: Route? = null
    private var meta: RouteMeta? = null
    private val sent = LinkedHashMap<String, IntArray>() // 'tx,ty' → [tx, ty], giữ thứ tự chèn như object của JS
    private var lastX = 0.0
    private var lastY = 0.0
    private var lastMan = -1
    private var alerted = false
    private var lastSyncAt = -1_000_000_000L
    private var lastRes: TrackResult? = null

    /**
     * Phần mở rộng so với bản JS (mặc định true = hành vi của bản JS):
     * false thì không gửi MANEUVER_UPDATE có `al` = 1, đồng hồ không rung báo sắp rẽ.
     */
    var turnAlertsEnabled: Boolean = true

    val hasRoute: Boolean get() = route != null
    val routeId: String? get() = route?.id

    private fun push(msg: LinkedHashMap<String, Any?>) {
        val frames = encodeMessage(msg, Integer.toString(xfer++ % 1296, 36), maxFrame)
        val type = msg["t"] as String
        for (i in frames.indices) sender.send(frames[i], type, if (i == 0) frames.size else 0)
    }

    private fun nameIndex(table: MutableList<String>, name: String): Int {
        var i = table.indexOf(name)
        if (i < 0) {
            table.add(name)
            i = table.size - 1
        }
        return i
    }

    private fun sendStart(r: Route) {
        val m = meta
        push(
            msgOf(
                "t" to MsgType.NAVIGATION_START, "r" to r.id,
                "la" to Math.round(origin.lat * 1e6), "lo" to Math.round(origin.lon * 1e6),
                "z" to size, "vh" to m?.vehicle, "dn" to m?.destination
            )
        )
    }

    private fun sendRoute(r: Route) {
        val names = ArrayList<String>()
        val m = ArrayList<List<Int>>()
        for (mv in r.maneuvers) m.add(listOf(mv.idx, mv.sign, nameIndex(names, mv.street)))
        push(
            msgOf(
                "t" to MsgType.ROUTE_DATA, "r" to r.id, "p" to packPoints(r.pts), "m" to m, "n" to names,
                "td" to Math.round(r.total), "tt" to Math.round(r.time)
            )
        )
        lastMan = -1
        alerted = false
    }

    private fun sendTile(r: Route, tx: Int, ty: Int) {
        val ways = tiles.roadsInTile(tx, ty, size)
        val names = ArrayList<String>()
        val w = ArrayList<List<Int>>()
        for (way in ways) {
            val rel = ArrayList<Pt>(way.pts.size)
            for (p in way.pts) rel.add(Pt(p.x - tx * size, p.y - ty * size))
            val row = ArrayList<Int>(2 + rel.size * 2)
            row.add(way.cls)
            row.add(nameIndex(names, way.name))
            row.addAll(packPoints(rel))
            w.add(row)
        }
        push(
            msgOf(
                "t" to MsgType.MAP_DATA, "r" to r.id, "tx" to tx, "ty" to ty, "z" to size,
                "n" to names, "w" to w
            )
        )
        sent["$tx,$ty"] = intArrayOf(tx, ty)
        // Cùng quy tắc với đồng hồ (watch-state.js): vượt giới hạn thì bỏ ô xa vị trí hiện tại nhất.
        while (sent.size > maxTiles) {
            var far: String? = null
            var farD = -1.0
            for ((key, t) in sent) {
                val dx = (t[0] + 0.5) * size - lastX
                val dy = (t[1] + 0.5) * size - lastY
                val d = dx * dx + dy * dy
                if (d > farD) {
                    farD = d
                    far = key
                }
            }
            if (far == null) break
            sent.remove(far)
        }
    }

    /** Gửi các ô quanh vị trí và các ô tuyến sắp đi qua (300, 600, 900 m phía trước). Tối đa [budget] ô mỗi lần gọi. */
    private fun ensureTiles(r: Route, x: Double, y: Double, along: Double, budget: Int) {
        var left = budget
        val want = ArrayList<IntArray>(12)
        val cx = floor(x / size).toInt()
        val cy = floor(y / size).toInt()
        want.add(intArrayOf(cx, cy))
        for (i in 1..3) {
            val p = pointAt(r, along + i * 300)
            want.add(intArrayOf(floor(p.x / size).toInt(), floor(p.y / size).toInt()))
        }
        for (dx in -1..1) for (dy in -1..1) if (dx != 0 || dy != 0) want.add(intArrayOf(cx + dx, cy + dy))
        var i = 0
        while (i < want.size && left > 0) {
            val t = want[i]
            if (!sent.containsKey("${t[0]},${t[1]}")) {
                sendTile(r, t[0], t[1])
                left--
            }
            i++
        }
    }

    /** Bắt đầu hành trình hoặc nhận tuyến mới sau khi tính lại. */
    fun setRoute(newRoute: Route, newMeta: RouteMeta?, isRecalculation: Boolean) {
        route = newRoute
        if (newMeta != null) meta = newMeta
        seq = 0
        val start = newRoute.pts[0]
        if (!isRecalculation) {
            sent.clear()
            lastX = start.x
            lastY = start.y
            sendStart(newRoute)
        }
        sendRoute(newRoute)
        ensureTiles(newRoute, start.x, start.y, 0.0, 9)
    }

    /** [res]: kết quả của RouteTracker.update cho [fix]. */
    fun location(res: TrackResult, fix: Fix) {
        val r = route ?: return
        lastRes = res
        lastX = Math.round(res.x).toDouble()
        lastY = Math.round(res.y).toDouble()
        val off = res.distanceFromRoute > 20
        val msg = msgOf(
            "t" to MsgType.LOCATION_UPDATE, "r" to r.id, "s" to ++seq,
            "x" to Math.round(if (off) fix.x else res.x), "y" to Math.round(if (off) fix.y else res.y),
            "b" to Math.round(if (off || fix.speed < 1.5) fix.bearing else res.routeBearing),
            "k" to Math.round(fix.speed * 3.6), "a" to Math.round(res.along),
            "d" to Math.round(res.distanceToTurn), "rd" to Math.round(res.remainingDistance),
            "rt" to res.remainingTime, "g" to 1
        )
        if (off) msg["o"] = 1
        if (res.maneuverIndex != lastMan) {
            lastMan = res.maneuverIndex
            alerted = false
            push(
                msgOf(
                    "t" to MsgType.MANEUVER_UPDATE, "r" to r.id, "sg" to res.maneuver.sign,
                    "st" to res.maneuver.street, "d" to Math.round(res.distanceToTurn), "al" to 0
                )
            )
        }
        if (turnAlertsEnabled && !alerted && res.distanceToTurn < 150 && res.maneuver.sign != Sign.CONTINUE) {
            alerted = true // rung báo sắp rẽ, một lần cho mỗi điểm rẽ
            push(
                msgOf(
                    "t" to MsgType.MANEUVER_UPDATE, "r" to r.id, "sg" to res.maneuver.sign,
                    "st" to res.maneuver.street, "d" to Math.round(res.distanceToTurn), "al" to 1
                )
            )
        }
        push(msg)
        ensureTiles(r, res.x, res.y, res.along, 2)
    }

    fun gpsLost() {
        push(msgOf("t" to MsgType.CONNECTION_STATUS, "gps" to 0))
    }

    fun recalculating(newRouteId: String) {
        route = null
        push(msgOf("t" to MsgType.ROUTE_RECALCULATION, "r" to newRouteId))
    }

    fun arrive() {
        val r = route ?: return
        push(msgOf("t" to MsgType.ARRIVAL, "r" to r.id))
    }

    fun stop() {
        push(msgOf("t" to MsgType.NAVIGATION_STOP))
        route = null
    }

    /** Gửi lại toàn bộ trạng thái: sau khi kết nối lại hoặc khi đồng hồ yêu cầu. Chống gọi dồn trong 3 s. */
    fun resync(nowMs: Long): Boolean {
        val r = route ?: return false
        if (nowMs - lastSyncAt < 3000) return false
        lastSyncAt = nowMs
        sent.clear()
        sendStart(r)
        sendRoute(r)
        val res = lastRes
        val start = r.pts[0]
        val x = res?.x ?: start.x
        val y = res?.y ?: start.y
        ensureTiles(r, x, y, res?.along ?: 0.0, 9)
        return true
    }

    /** Xử lý bản tin đã ghép từ đồng hồ (kết quả của Assembler.feed). */
    fun onWatchMessage(m: Map<String, Any?>, nowMs: Long) {
        val t = m["t"]
        val tl = m["tl"]
        val r = route
        if (t == MsgType.SYNC_REQUEST && tl != null && r != null && m["r"] == r.id) {
            if (tl is List<*>) {
                for (i in 0 until min(tl.size, 9)) {
                    val e = tl[i] as? List<*> ?: continue
                    val tx = (e.getOrNull(0) as? Number)?.toInt() ?: continue
                    val ty = (e.getOrNull(1) as? Number)?.toInt() ?: continue
                    sendTile(r, tx, ty)
                }
            }
        } else if (t == MsgType.SYNC_REQUEST) {
            resync(nowMs)
        } else if (t == MsgType.COMMAND) {
            val c = m["c"] as? String ?: return
            onCommand?.invoke(c)
        }
    }
}
