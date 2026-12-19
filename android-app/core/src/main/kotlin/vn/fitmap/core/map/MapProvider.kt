// Giao diện nguồn bản đồ. Ứng dụng chỉ làm việc qua các interface này để đổi nhà cung cấp
// (VIETMAP, Mock, OpenStreetMap) mà không sửa phần dẫn đường và đồng bộ đồng hồ.
// Mọi hàm gọi mạng là hàm chặn: phải gọi ngoài luồng giao diện.
package vn.fitmap.core.map

import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.Projector
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.nav.ManeuverSpec
import vn.fitmap.core.nav.Route
import vn.fitmap.core.nav.buildRoute

/** Lỗi từ nhà cung cấp bản đồ. [httpStatus] = 0 khi lỗi không đến từ HTTP; [code] là mã lỗi của nhà cung cấp nếu có. */
class MapProviderException(
    message: String,
    val httpStatus: Int = 0,
    val code: String? = null,
    cause: Throwable? = null
) : Exception(message, cause)

enum class Vehicle(val apiName: String) {
    MOTORCYCLE("motorcycle"),
    CAR("car")
}

/** Một gợi ý tìm kiếm. Chưa có tọa độ: lấy tọa độ bằng [PlaceSearch.detail] với [refId]. */
data class PlaceSuggestion(
    val refId: String,
    val name: String,
    val address: String,
    val display: String,
    val distanceKm: Double?
)

data class PlaceDetail(
    val refId: String?,
    val name: String,
    val address: String,
    val display: String,
    val location: LatLon
)

interface PlaceSearch {
    /** Gợi ý theo chuỗi gõ. [focus] = vị trí người dùng để ưu tiên kết quả gần. */
    fun autocomplete(text: String, focus: LatLon?): List<PlaceSuggestion>

    /** Chi tiết một địa điểm (có tọa độ). Trả về null khi không tìm thấy. */
    fun detail(refId: String): PlaceDetail?

    /** Địa điểm gần một tọa độ, gần nhất đứng trước. */
    fun reverse(location: LatLon): List<PlaceDetail>
}

/** Một chỉ dẫn trên tuyến: tại điểm thứ [pointIndex] thực hiện [sign] để vào đường [street]. */
data class RouteInstruction(val pointIndex: Int, val sign: Int, val street: String)

data class RouteResult(
    val points: List<LatLon>,
    val instructions: List<RouteInstruction>,
    val distanceMeters: Double,
    val timeSeconds: Double
) {
    /** Chuyển sang tuyến trong hệ phẳng cục bộ của [projector] để đưa vào RouteTracker và WatchSync. */
    fun toRoute(id: String, projector: Projector): Route {
        val pts = ArrayList<Pt>(points.size)
        for (p in points) pts.add(projector.toXY(p.lat, p.lon))
        val mans = ArrayList<ManeuverSpec>(instructions.size)
        for (ins in instructions) {
            mans.add(ManeuverSpec(ins.pointIndex.coerceIn(0, pts.size - 1), ins.sign, ins.street))
        }
        return buildRoute(id, pts, mans, timeSeconds)
    }
}

interface Router {
    /** Tìm tuyến từ [from] tới [to]. [headingDeg] = hướng đang di chuyển (0–360), null nếu không biết. */
    fun route(from: LatLon, to: LatLon, vehicle: Vehicle, headingDeg: Double? = null): RouteResult
}

/** Một đoạn đường trong ô bản đồ. [cls]: 0 = trục chính, 1 = đường nhánh, 2 = ngõ. [pts] là mét trong hệ phẳng. */
class RoadWay(val cls: Int, val name: String, val pts: List<Pt>)

fun interface RoadGeometrySource {
    /**
     * Các đoạn đường nằm trong ô (tx, ty) cạnh [size] mét, đã cắt theo biên ô,
     * tọa độ tính trong hệ phẳng cục bộ (chưa trừ góc ô).
     */
    fun roadsInTile(tx: Int, ty: Int, size: Int): List<RoadWay>
}
