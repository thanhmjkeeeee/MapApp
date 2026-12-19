// VIETMAP Maps API: Route v4, Autocomplete v4, Place v4, Reverse v4.
// Chỉ dùng endpoint, tham số và trường phản hồi đã ghi trong docs/research/02-vietmap-va-phuong-an-ban-do.md.
// Chưa gọi thử với key thật: cấu trúc phản hồi lấy theo bảng trong tài liệu nghiên cứu.
package vn.fitmap.core.map

import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.decodePolyline
import vn.fitmap.core.protocol.Json
import vn.fitmap.core.protocol.JsonException
import java.io.IOException
import java.net.URLEncoder
import java.util.Locale

class VietmapApi(
    /** Services key. Không ghi key ra log; dùng [redact] khi cần in URL. */
    private val apiKey: String,
    private val http: HttpTransport = UrlConnectionTransport(),
    private val baseUrl: String = "https://maps.vietmap.vn/api"
) : PlaceSearch, Router {

    // ---- Dựng URL ----

    fun routeUrl(from: LatLon, to: LatLon, vehicle: Vehicle, headingDeg: Double? = null): String {
        val sb = StringBuilder(baseUrl).append("/route/v4?apikey=").append(enc(apiKey))
        sb.append("&point=").append(coord(from.lat)).append(',').append(coord(from.lon))
        sb.append("&point=").append(coord(to.lat)).append(',').append(coord(to.lon))
        sb.append("&vehicle=").append(vehicle.apiName)
        sb.append("&points_encoded=true&alternative=false")
        if (headingDeg != null && !headingDeg.isNaN()) {
            sb.append("&heading=").append(Math.round(((headingDeg % 360) + 360) % 360))
        }
        return sb.toString()
    }

    fun autocompleteUrl(text: String, focus: LatLon?): String {
        val sb = StringBuilder(baseUrl).append("/autocomplete/v4?apikey=").append(enc(apiKey))
        sb.append("&text=").append(enc(text))
        if (focus != null) sb.append("&focus=").append(coord(focus.lat)).append(',').append(coord(focus.lon))
        // Không gửi display_type: tài liệu nghiên cứu chưa mô tả khác biệt cấu trúc phản hồi giữa các giá trị.
        return sb.toString()
    }

    fun placeUrl(refId: String): String =
        baseUrl + "/place/v4?apikey=" + enc(apiKey) + "&refid=" + enc(refId)

    fun reverseUrl(location: LatLon): String =
        baseUrl + "/reverse/v4?apikey=" + enc(apiKey) + "&lat=" + coord(location.lat) + "&lng=" + coord(location.lon)

    /** Che API key trong URL trước khi ghi log. */
    fun redact(url: String): String = if (apiKey.isEmpty()) url else url.replace(enc(apiKey), "***")

    // ---- Router ----

    override fun route(from: LatLon, to: LatLon, vehicle: Vehicle, headingDeg: Double?): RouteResult =
        parseRoute(fetch(routeUrl(from, to, vehicle, headingDeg)))

    /** Phân tích phản hồi Route v4 (tuyến đầu tiên trong `paths`). */
    fun parseRoute(body: String): RouteResult {
        val root = parseJson(body) as? Map<*, *> ?: throw MapProviderException("Phản hồi Route v4 không phải object")
        val code = root["code"] as? String
        if (code != null && code != "OK") {
            throw MapProviderException("Route v4 trả mã $code: " + (root["messages"] ?: ""), code = code)
        }
        val paths = root["paths"] as? List<*>
        val path = paths?.firstOrNull() as? Map<*, *>
            ?: throw MapProviderException("Route v4 không trả tuyến nào", code = code ?: "ZERO_RESULTS")
        val encoded = path["points"] as? String
            ?: throw MapProviderException("Route v4: trường points không phải chuỗi polyline (cần points_encoded=true)")
        val points = decodePolyline(encoded, 5)
        if (points.size < 2) throw MapProviderException("Route v4: tuyến có ít hơn 2 điểm")

        val instructions = ArrayList<RouteInstruction>()
        val list = path["instructions"] as? List<*>
        if (list != null) {
            for (item in list) {
                val ins = item as? Map<*, *> ?: continue
                val sign = (ins["sign"] as? Number)?.toInt() ?: continue
                val interval = ins["interval"] as? List<*> ?: continue
                // SUY LUẬN, CHƯA XÁC MINH: theo cấu trúc GraphHopper, hành động của một bước xảy ra tại
                // điểm đầu của `interval`, `street_name` là đường đi vào sau hành động đó.
                // Phải đối chiếu với phản hồi thật trước khi dùng ở P3.
                val start = (interval.firstOrNull() as? Number)?.toInt() ?: continue
                if (start <= 0) continue // bước xuất phát, không phải điểm rẽ
                val street = ins["street_name"] as? String ?: ""
                instructions.add(RouteInstruction(start.coerceAtMost(points.size - 1), sign, street))
            }
        }
        val distance = (path["distance"] as? Number)?.toDouble() ?: 0.0
        val timeMs = (path["time"] as? Number)?.toDouble() ?: 0.0
        return RouteResult(points, instructions, distance, timeMs / 1000.0)
    }

    // ---- PlaceSearch ----

    override fun autocomplete(text: String, focus: LatLon?): List<PlaceSuggestion> {
        if (text.trim().length < 2) return emptyList() // tài liệu: gửi từ 2 ký tự
        return parseAutocomplete(fetch(autocompleteUrl(text.trim(), focus)))
    }

    fun parseAutocomplete(body: String): List<PlaceSuggestion> {
        val arr = parseJson(body) as? List<*> ?: throw MapProviderException("Phản hồi Autocomplete v4 không phải mảng")
        val out = ArrayList<PlaceSuggestion>(arr.size)
        for (item in arr) {
            val o = item as? Map<*, *> ?: continue
            val refId = o["ref_id"] as? String ?: continue
            out.add(
                PlaceSuggestion(
                    refId = refId,
                    name = o["name"] as? String ?: "",
                    address = o["address"] as? String ?: "",
                    display = o["display"] as? String ?: "",
                    distanceKm = (o["distance"] as? Number)?.toDouble()
                )
            )
        }
        return out
    }

    override fun detail(refId: String): PlaceDetail? = parsePlace(fetch(placeUrl(refId)), refId)

    fun parsePlace(body: String, refId: String?): PlaceDetail? {
        val o = parseJson(body) as? Map<*, *> ?: return null
        val lat = (o["lat"] as? Number)?.toDouble() ?: return null
        val lng = (o["lng"] as? Number)?.toDouble() ?: return null
        return PlaceDetail(
            refId = refId,
            name = o["name"] as? String ?: "",
            address = o["address"] as? String ?: "",
            display = o["display"] as? String ?: "",
            location = LatLon(lat, lng)
        )
    }

    override fun reverse(location: LatLon): List<PlaceDetail> = parseReverse(fetch(reverseUrl(location)))

    fun parseReverse(body: String): List<PlaceDetail> {
        val arr = parseJson(body) as? List<*> ?: throw MapProviderException("Phản hồi Reverse v4 không phải mảng")
        val out = ArrayList<PlaceDetail>(arr.size)
        for (item in arr) {
            val o = item as? Map<*, *> ?: continue
            val lat = (o["lat"] as? Number)?.toDouble() ?: continue
            val lng = (o["lng"] as? Number)?.toDouble() ?: continue
            out.add(
                PlaceDetail(
                    refId = o["ref_id"] as? String,
                    name = o["name"] as? String ?: "",
                    address = o["address"] as? String ?: "",
                    display = o["display"] as? String ?: "",
                    location = LatLon(lat, lng)
                )
            )
        }
        return out
    }

    // ---- Dùng chung ----

    private fun fetch(url: String): String {
        if (apiKey.isEmpty()) throw MapProviderException("Chưa cấu hình VIETMAP API key (vietmap.apiKey trong local.properties)")
        val res = try {
            http.get(url)
        } catch (e: IOException) {
            throw MapProviderException("Lỗi mạng khi gọi VIETMAP: " + (e.message ?: e.javaClass.simpleName), cause = e)
        }
        when (res.status) {
            200 -> return res.body
            401 -> throw MapProviderException("VIETMAP từ chối: API key sai hoặc thiếu", httpStatus = 401)
            423 -> throw MapProviderException("VIETMAP từ chối: vượt hạn mức hoặc API chưa bật cho key", httpStatus = 423)
            else -> throw MapProviderException("VIETMAP trả HTTP ${res.status}", httpStatus = res.status)
        }
    }

    private fun parseJson(body: String): Any? = try {
        Json.parse(body)
    } catch (e: JsonException) {
        throw MapProviderException("Phản hồi VIETMAP không phải JSON hợp lệ: " + e.message, cause = e)
    }

    private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

    private fun coord(v: Double): String = String.format(Locale.US, "%.6f", v)
}
