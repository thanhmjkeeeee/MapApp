// Hình học đường từ OpenStreetMap qua Overpass API, đổi sang lớp đường của giao thức đồng hồ.
// Dữ liệu © OpenStreetMap contributors, giấy phép ODbL: ứng dụng phải ghi nguồn ở mục Giới thiệu.
//
// Đã xác minh trong docs/research/02 (mục 7.2):
//   - Endpoint https://overpass-api.de/api/interpreter (nguồn cộng đồng)
//   - Hạn mức định hướng khoảng 10.000 request/ngày và dưới 1 GB/ngày; hết slot trả HTTP 429; timeout mặc định 180 giây
//   - Tài liệu Overpass xếp ứng dụng dùng máy chủ công cộng làm backend vào nhóm nên tự dựng máy chủ
//
// TODO(CẦN XÁC MINH) – các điểm dưới đây KHÔNG có trong tài liệu nghiên cứu, viết theo cú pháp Overpass QL phổ biến
// và chưa gọi thử lần nào. Phải kiểm tra bằng một request thật trước khi dùng ngoài P1:
//   1. Cú pháp truy vấn: [out:json][timeout:N];way["highway"](nam,tây,bắc,đông);out geom;
//   2. Cách gửi: POST form với trường `data`
//   3. Cấu trúc phản hồi: elements[].type = "way", elements[].tags.highway, elements[].tags.name,
//      elements[].geometry[] = {lat, lon}
//   4. Yêu cầu về header User-Agent của máy chủ Overpass
//   5. Bảng quy đổi giá trị `highway` → lớp đường 0/1/2 là lựa chọn của dự án, chưa đối chiếu với đường thật ở Việt Nam
// TODO: cache ô lên bộ nhớ máy (hiện chỉ cache trong RAM), giãn điểm cho đoạn đường dài, tải trước ngoài luồng gửi.
package vn.fitmap.core.map

import vn.fitmap.core.geo.Projector
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.geo.clipSegment
import vn.fitmap.core.protocol.Json
import vn.fitmap.core.protocol.JsonException
import java.io.IOException
import java.net.URLEncoder
import java.util.Locale

class OverpassRoads(
    private val projector: Projector,
    /** Chuỗi định danh ứng dụng gửi trong header User-Agent. */
    private val userAgent: String,
    private val http: HttpTransport = UrlConnectionTransport(readTimeoutMs = 40_000),
    private val endpoint: String = "https://overpass-api.de/api/interpreter",
    private val queryTimeoutSec: Int = 25
) : RoadGeometrySource {

    private val cache = HashMap<String, List<RoadWay>>()

    /** Ô đã có trong bộ nhớ đệm hay chưa. */
    fun isCached(tx: Int, ty: Int, size: Int): Boolean = synchronized(cache) { cache.containsKey("$size:$tx,$ty") }

    /**
     * Trả về đường trong ô. Lần đầu cho mỗi ô sẽ GỌI MẠNG (hàm chặn): không gọi trên luồng giao diện
     * và không truyền thẳng đối tượng này cho WatchSync khi ô chưa được tải trước.
     */
    override fun roadsInTile(tx: Int, ty: Int, size: Int): List<RoadWay> {
        val key = "$size:$tx,$ty"
        synchronized(cache) { cache[key]?.let { return it } }
        val ways = parseTile(fetch(buildQuery(tx, ty, size)), tx, ty, size)
        synchronized(cache) { cache[key] = ways }
        return ways
    }

    /** Truy vấn Overpass QL lấy mọi way có thẻ highway trong khung của ô. Xem TODO mục 1 ở đầu tệp. */
    fun buildQuery(tx: Int, ty: Int, size: Int): String {
        val sw = projector.toLatLon((tx * size).toDouble(), (ty * size).toDouble())
        val ne = projector.toLatLon(((tx + 1) * size).toDouble(), ((ty + 1) * size).toDouble())
        return "[out:json][timeout:$queryTimeoutSec];way[\"highway\"](" +
            coord(sw.lat) + "," + coord(sw.lon) + "," + coord(ne.lat) + "," + coord(ne.lon) + ");out geom;"
    }

    private fun fetch(query: String): String {
        val res = try {
            http.postForm(endpoint, "data=" + URLEncoder.encode(query, "UTF-8"), mapOf("User-Agent" to userAgent))
        } catch (e: IOException) {
            throw MapProviderException("Lỗi mạng khi gọi Overpass: " + (e.message ?: e.javaClass.simpleName), cause = e)
        }
        when (res.status) {
            200 -> return res.body
            429 -> throw MapProviderException("Overpass hết slot (HTTP 429), thử lại sau", httpStatus = 429)
            else -> throw MapProviderException("Overpass trả HTTP ${res.status}", httpStatus = res.status)
        }
    }

    /** Phân tích phản hồi và cắt từng way theo biên ô. Xem TODO mục 3 ở đầu tệp. */
    fun parseTile(body: String, tx: Int, ty: Int, size: Int): List<RoadWay> {
        val root = try {
            Json.parse(body)
        } catch (e: JsonException) {
            throw MapProviderException("Phản hồi Overpass không phải JSON hợp lệ: " + e.message, cause = e)
        }
        val elements = (root as? Map<*, *>)?.get("elements") as? List<*>
            ?: throw MapProviderException("Phản hồi Overpass thiếu trường elements")
        val x0 = (tx * size).toDouble()
        val y0 = (ty * size).toDouble()
        val x1 = x0 + size
        val y1 = y0 + size
        val out = ArrayList<RoadWay>()
        for (item in elements) {
            val el = item as? Map<*, *> ?: continue
            if (el["type"] != "way") continue
            val tags = el["tags"] as? Map<*, *> ?: continue
            val cls = roadClass(tags["highway"] as? String) ?: continue
            val name = tags["name"] as? String ?: ""
            val geometry = el["geometry"] as? List<*> ?: continue
            val pts = ArrayList<Pt>(geometry.size)
            for (g in geometry) {
                val node = g as? Map<*, *> ?: continue
                val lat = (node["lat"] as? Number)?.toDouble() ?: continue
                val lon = (node["lon"] as? Number)?.toDouble() ?: continue
                pts.add(projector.toXY(lat, lon))
            }
            clipPolyline(pts, x0, y0, x1, y1, cls, name, out)
        }
        return out
    }

    /** Cắt một đường gấp khúc theo ô; mỗi phần liên tục nằm trong ô thành một [RoadWay]. */
    private fun clipPolyline(
        pts: List<Pt>, x0: Double, y0: Double, x1: Double, y1: Double,
        cls: Int, name: String, out: MutableList<RoadWay>
    ) {
        var run = ArrayList<Pt>()
        for (i in 0 until pts.size - 1) {
            val a = pts[i]
            val b = pts[i + 1]
            val s = clipSegment(a.x, a.y, b.x, b.y, x0, y0, x1, y1)
            if (s == null || (s[0] == s[2] && s[1] == s[3])) {
                if (run.size >= 2) out.add(RoadWay(cls, name, run))
                run = ArrayList()
                continue
            }
            val last = if (run.isEmpty()) null else run[run.size - 1]
            if (last == null || last.x != s[0] || last.y != s[1]) {
                if (run.size >= 2) out.add(RoadWay(cls, name, run))
                run = ArrayList()
                run.add(Pt(s[0], s[1]))
            }
            run.add(Pt(s[2], s[3]))
        }
        if (run.size >= 2) out.add(RoadWay(cls, name, run))
    }

    private fun coord(v: Double): String = String.format(Locale.US, "%.6f", v)

    companion object {
        /**
         * Quy đổi thẻ highway của OSM sang lớp đường của giao thức: 0 = trục chính, 1 = đường nhánh, 2 = ngõ.
         * Trả về null cho lối đi bộ, đường xe đạp, đường đang xây… (không gửi sang đồng hồ).
         * Bảng này là lựa chọn của dự án (xem TODO mục 5 ở đầu tệp).
         */
        fun roadClass(highway: String?): Int? = when (highway) {
            "motorway", "motorway_link", "trunk", "trunk_link",
            "primary", "primary_link", "secondary", "secondary_link" -> 0
            "tertiary", "tertiary_link", "unclassified", "residential" -> 1
            "living_street", "service" -> 2
            else -> null
        }
    }
}
