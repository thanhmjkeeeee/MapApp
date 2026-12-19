// Giao thức đồng bộ điện thoại ↔ đồng hồ, phiên bản 1. Đặc tả: docs/api/protocol.md
// Bản Kotlin của shared/codec.js. Bản tin là JSON khóa ngắn, chỉ chứa ký tự ASCII
// (ký tự có dấu mã hóa \uXXXX) nên số ký tự = số byte khi truyền qua Wear Engine.
package vn.fitmap.core.protocol

import vn.fitmap.core.geo.Pt

const val PROTOCOL_VERSION: Int = 1

/**
 * Kích thước tối đa của một khung tin (byte). Giá trị thật phải đo trên Watch Fit 4 ở P1;
 * 900 nằm dưới giới hạn 1 KB mà nguồn cộng đồng nêu cho bản tin P2P của Wear Engine.
 */
const val DEFAULT_MAX_FRAME: Int = 900

/** Loại bản tin (trường `t`). */
object MsgType {
    const val CONNECTION_STATUS = "CS"
    const val NAVIGATION_START = "NS"
    const val ROUTE_DATA = "RD"
    const val MAP_DATA = "MD"
    const val LOCATION_UPDATE = "LU"
    const val MANEUVER_UPDATE = "MU"
    const val ROUTE_RECALCULATION = "RR"
    const val NAVIGATION_STOP = "NX"
    const val ARRIVAL = "AR"
    const val SYNC_REQUEST = "SQ" // đồng hồ → điện thoại: yêu cầu gửi lại trạng thái
    const val COMMAND = "CM"      // đồng hồ → điện thoại: dừng hành trình, tắt/bật tiếng
}

/**
 * Mã hướng rẽ. Dùng bộ hằng số của GraphHopper vì phản hồi VIETMAP Route v4 có cùng cấu trúc.
 * CHƯA XÁC MINH: tài liệu VIETMAP chỉ cho thấy các giá trị 0, 2, 4; bảng mã chính thức nằm trên Figma
 * và chưa đọc được. Phải đối chiếu với phản hồi thật trước khi dùng ở P3.
 */
object Sign {
    const val U_TURN = -98
    const val SHARP_LEFT = -3
    const val LEFT = -2
    const val SLIGHT_LEFT = -1
    const val CONTINUE = 0
    const val SLIGHT_RIGHT = 1
    const val RIGHT = 2
    const val SHARP_RIGHT = 3
    const val FINISH = 4
    const val VIA = 5
    const val ROUNDABOUT = 6
    const val KEEP_LEFT = -7
    const val KEEP_RIGHT = 7
}

/** Tạo bản tin giữ nguyên thứ tự khóa (thứ tự khóa quyết định chuỗi JSON gửi đi). */
fun msgOf(vararg fields: Pair<String, Any?>): LinkedHashMap<String, Any?> {
    val m = LinkedHashMap<String, Any?>()
    for ((k, v) in fields) m[k] = v
    return m
}

private val CRC_TABLE: IntArray by lazy {
    IntArray(256) { n ->
        var c = n
        for (k in 0 until 8) c = if ((c and 1) != 0) (0xEDB88320.toInt() xor (c ushr 1)) else (c ushr 1)
        c
    }
}

/** CRC-32 (IEEE) trên chuỗi ASCII, trả về 8 ký tự hex thường. */
fun crc32(str: String): String {
    val t = CRC_TABLE
    var c = -1 // 0xFFFFFFFF
    for (ch in str) c = t[(c xor ch.code) and 0xFF] xor (c ushr 8)
    val h = Integer.toHexString(c.inv())
    return if (h.length >= 8) h else "0".repeat(8 - h.length) + h
}

fun asciiJson(obj: Any?): String = Json.asciiJson(obj)

/**
 * Mã hóa một bản tin thành danh sách khung. Bản tin ngắn → 1 khung JSON.
 * Bản tin dài → nhiều khung dạng `#<xfer>,<i>,<n>,<crc32>;<dữ liệu>`.
 * Ghi thêm `v` vào [msg] như bản JS (khóa đã có thì giữ nguyên vị trí, chưa có thì nằm cuối).
 */
fun encodeMessage(msg: MutableMap<String, Any?>, xferId: String, maxFrame: Int = DEFAULT_MAX_FRAME): List<String> {
    val max = if (maxFrame > 0) maxFrame else DEFAULT_MAX_FRAME
    msg["v"] = PROTOCOL_VERSION
    val body = asciiJson(msg)
    if (body.length <= max) return listOf(body)
    val crc = crc32(body)
    val room = max - 40
    val n = (body.length + room - 1) / room
    val frames = ArrayList<String>(n)
    for (i in 0 until n) {
        val from = i * room
        val to = minOf(body.length, from + room)
        frames.add("#$xferId,$i,$n,$crc;" + body.substring(from, to))
    }
    return frames
}

/**
 * Bộ ghép khung phía nhận. [feed] trả về bản tin hoàn chỉnh hoặc null.
 * Khác bản JS ở một điểm: phần đầu khung có chỉ số không phải số nguyên hoặc nằm ngoài [0, n)
 * bị tính là lỗi phân tích thay vì được chấp nhận theo quy tắc lỏng của parseInt.
 */
class Assembler(timeoutMs: Long = 15000) {

    class Stats {
        var ok = 0
        var crcError = 0
        var parseError = 0
        var expired = 0
    }

    private class Pending(val n: Int, val crc: String, var at: Long) {
        val parts = HashMap<Int, String>()
    }

    private val ttl: Long = if (timeoutMs > 0) timeoutMs else 15000
    private val pending = LinkedHashMap<String, Pending>()
    val stats = Stats()

    private fun parse(body: String): Map<String, Any?>? {
        val m = try {
            Json.parse(body)
        } catch (e: JsonException) {
            stats.parseError++
            return null
        }
        if (m !is Map<*, *>) { stats.parseError++; return null }
        val v = m["v"]
        val t = m["t"]
        if (v !is Number || v.toDouble() != PROTOCOL_VERSION.toDouble() || t !is String || t.isEmpty()) {
            stats.parseError++
            return null
        }
        stats.ok++
        @Suppress("UNCHECKED_CAST")
        return m as Map<String, Any?>
    }

    fun feed(frame: String, nowMs: Long): Map<String, Any?>? {
        val iter = pending.entries.iterator()
        while (iter.hasNext()) {
            if (nowMs - iter.next().value.at > ttl) { iter.remove(); stats.expired++ }
        }
        if (frame.isEmpty() || frame[0] != '#') return parse(frame)
        val sep = frame.indexOf(';')
        if (sep < 0) { stats.parseError++; return null }
        val head = frame.substring(1, sep).split(',')
        if (head.size != 4) { stats.parseError++; return null }
        val id = head[0]
        val i = head[1].toIntOrNull()
        val n = head[2].toIntOrNull()
        if (i == null || n == null || n <= 0 || i < 0 || i >= n) { stats.parseError++; return null }
        var p = pending[id]
        if (p == null || p.n != n || p.crc != head[3]) {
            p = Pending(n, head[3], nowMs)
            pending[id] = p
        }
        if (!p.parts.containsKey(i)) p.parts[i] = frame.substring(sep + 1)
        p.at = nowMs
        if (p.parts.size < n) return null
        pending.remove(id)
        val body = StringBuilder()
        for (k in 0 until n) body.append(p.parts[k])
        val text = body.toString()
        if (crc32(text) != p.crc) { stats.crcError++; return null }
        return parse(text)
    }

    fun reset() {
        pending.clear()
    }
}

/** Nén chuỗi điểm (mét) thành mảng phẳng số nguyên [x0, y0, dx1, dy1, ...]. Làm tròn như Math.round của JS. */
fun packPoints(pts: List<Pt>): List<Int> {
    val out = ArrayList<Int>(pts.size * 2)
    var px = 0
    var py = 0
    for (p in pts) {
        val x = Math.round(p.x).toInt()
        val y = Math.round(p.y).toInt()
        out.add(x - px)
        out.add(y - py)
        px = x
        py = y
    }
    return out
}

fun unpackPoints(flat: List<Number>): List<Pt> {
    val out = ArrayList<Pt>(flat.size / 2)
    var x = 0.0
    var y = 0.0
    var i = 0
    while (i + 1 < flat.size) {
        x += flat[i].toDouble()
        y += flat[i + 1].toDouble()
        out.add(Pt(x, y))
        i += 2
    }
    return out
}
