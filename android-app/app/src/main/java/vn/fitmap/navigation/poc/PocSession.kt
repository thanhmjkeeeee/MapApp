// Phiên thử nghiệm P1: nối GPS thật với lõi dẫn đường (:core) và kênh Wear Engine.
// Mọi hàm phải được gọi trên luồng chính.
package vn.fitmap.navigation.poc

import android.location.Location
import android.os.SystemClock
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.Projector
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.geo.clipSegment
import vn.fitmap.core.geo.haversine
import vn.fitmap.core.map.MockMapProvider
import vn.fitmap.core.map.RoadGeometrySource
import vn.fitmap.core.map.RoadWay
import vn.fitmap.core.map.Vehicle
import vn.fitmap.core.nav.Fix
import vn.fitmap.core.nav.ManeuverSpec
import vn.fitmap.core.nav.Route
import vn.fitmap.core.nav.RouteTracker
import vn.fitmap.core.nav.buildRoute
import vn.fitmap.core.protocol.Assembler
import vn.fitmap.core.protocol.DEFAULT_MAX_FRAME
import vn.fitmap.core.protocol.MsgType
import vn.fitmap.core.protocol.encodeMessage
import vn.fitmap.core.protocol.msgOf
import vn.fitmap.core.sync.FrameSender
import vn.fitmap.core.sync.RouteMeta
import vn.fitmap.core.sync.WatchSync
import vn.fitmap.navigation.settings.AppSettings
import vn.fitmap.navigation.watch.WearEngineLink
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

data class FixInfo(
    val lat: Double,
    val lon: Double,
    val accuracyM: Float,
    val speedKmh: Float,
    val timeMs: Long
)

data class SessionState(
    /** Đang gửi tọa độ GPS liên tục. */
    val streaming: Boolean = false,
    /** Mã tuyến đang đồng bộ với đồng hồ, null khi chưa có. */
    val routeId: String? = null,
    val lastFix: FixInfo? = null,
    /** Số bản tin LOCATION_UPDATE đã đưa vào hàng đợi gửi. */
    val locationUpdates: Int = 0,
    /** Đang chờ GPS (chưa có vị trí hoặc quá hạn chưa có vị trí mới). */
    val waitingForGps: Boolean = false,
    val lastWatchMessage: String? = null,
    val log: List<String> = emptyList()
)

class PocSession(
    private val link: WearEngineLink,
    private val settings: AppSettings
) {
    private val _state = MutableStateFlow(SessionState())
    val state: StateFlow<SessionState> = _state.asStateFlow()

    private val _stopRequested = MutableSharedFlow<Unit>(extraBufferCapacity = 2)
    /** Đồng hồ gửi lệnh STOP: dịch vụ nền nghe luồng này để dừng gửi. */
    val stopRequested: SharedFlow<Unit> = _stopRequested.asSharedFlow()

    private val assembler = Assembler()
    private val timeFormat = SimpleDateFormat("HH:mm:ss", Locale.US)

    private var projector: Projector? = null
    private var originLatLon: LatLon? = null
    private var tracker: RouteTracker? = null
    private var sync: WatchSync? = null
    private var routeCounter = 0
    private var testXfer = 0
    private var needStraightRoute = false
    private var lastFixAt = 0L
    private var lastBearing = 0.0
    private var gpsLostSent = false

    private val sender = FrameSender { frame, type, _ -> link.send(frame, type) }

    private fun update(transform: (SessionState) -> SessionState) {
        _state.value = transform(_state.value)
    }

    fun log(line: String) {
        val stamped = timeFormat.format(Date()) + "  " + line
        update { it.copy(log = (it.log + stamped).takeLast(MAX_LOG_LINES)) }
    }

    private fun nextRouteId(): String {
        routeCounter++
        return "p" + Integer.toString(routeCounter, 36)
    }

    // ---- Gửi dòng chữ ----

    /**
     * Bản tin thử của PoC: {"v":1,"t":"TX","m":"..."}. Loại TX chỉ có ở ứng dụng thử nghiệm,
     * không thuộc giao thức trong docs/api/protocol.md.
     */
    fun sendText(text: String) {
        val msg = msgOf("v" to 1, "t" to TYPE_TEXT, "m" to text)
        val frames = encodeMessage(msg, Integer.toString(testXfer++ % 1296, 36), DEFAULT_MAX_FRAME)
        for (f in frames) link.send(f, TYPE_TEXT)
        log("Gửi dòng chữ: ${frames.size} khung, ${frames.sumOf { it.length }} byte")
    }

    // ---- Gửi dữ liệu bản đồ mẫu ----

    /**
     * Gửi NS + RD + MD của bản đồ mô phỏng, gốc tọa độ đặt tại [location]
     * (hoặc tại gốc mặc định của bản đồ mô phỏng khi chưa có vị trí GPS).
     */
    fun sendSampleMap(location: Location?) {
        val origin = if (location != null) LatLon(location.latitude, location.longitude) else MockMapProvider.DEFAULT_ORIGIN
        val city = MockMapProvider(origin)
        val mock = city.routeBetweenNodes(city.startNode, city.places[1].node, Vehicle.MOTORCYCLE)
        if (mock == null) {
            log("Bản đồ mẫu: không dựng được tuyến")
            return
        }
        val specs = mock.maneuvers.map { ManeuverSpec(it.idx, it.sign, it.street) }
        val route = buildRoute(nextRouteId(), mock.pts, specs, mock.time)
        startSession(origin, route, city, RouteMeta(Vehicle.MOTORCYCLE.apiName, city.places[1].name))
        log(
            if (location != null) "Gửi bản đồ mẫu quanh vị trí GPS, tuyến ${route.id}"
            else "Chưa có vị trí GPS: gửi bản đồ mẫu tại gốc mặc định, tuyến ${route.id}"
        )
    }

    // ---- Gửi tọa độ GPS liên tục ----

    fun startStream() {
        needStraightRoute = true
        lastFixAt = SystemClock.elapsedRealtime()
        gpsLostSent = false
        update { it.copy(streaming = true, waitingForGps = true, locationUpdates = 0) }
        log("Bắt đầu gửi tọa độ GPS, chu kỳ ${settings.current.updateIntervalSec} giây")
    }

    fun stopStream() {
        if (!_state.value.streaming) return
        val s = sync
        if (s != null && s.hasRoute) s.stop() // NAVIGATION_STOP
        sync = null
        tracker = null
        projector = null
        originLatLon = null
        needStraightRoute = false
        update { it.copy(streaming = false, waitingForGps = false, routeId = null) }
        log("Dừng gửi tọa độ GPS")
    }

    /** Một lần định vị GPS mới từ dịch vụ nền. */
    fun onFix(location: Location) {
        lastFixAt = SystemClock.elapsedRealtime()
        val speed = if (location.hasSpeed()) location.speed else 0f
        if (location.hasBearing()) lastBearing = location.bearing.toDouble()
        val info = FixInfo(
            lat = location.latitude,
            lon = location.longitude,
            accuracyM = if (location.hasAccuracy()) location.accuracy else 0f,
            speedKmh = speed * 3.6f,
            timeMs = location.time
        )
        update { it.copy(lastFix = info, waitingForGps = false) }
        if (!_state.value.streaming) return

        val origin = originLatLon
        val tooFar = origin != null &&
            haversine(origin.lat, origin.lon, location.latitude, location.longitude) > MAX_DISTANCE_FROM_ORIGIN_M
        if (needStraightRoute || sync == null || tooFar) {
            needStraightRoute = false
            startStraightRoute(location)
        }
        val proj = projector ?: return
        val tr = tracker ?: return
        val s = sync ?: return
        val xy = proj.toXY(location.latitude, location.longitude)
        val fix = Fix(xy.x, xy.y, speed.toDouble(), lastBearing, info.accuracyM.toDouble())
        val res = tr.update(fix)
        gpsLostSent = false
        // P1 chỉ đo đường truyền: không tính lại tuyến khi lệch (res.offRoute) và không gửi ARRIVAL khi tới cuối tuyến.
        val cfg = settings.current
        if (cfg.syncEnabled) {
            s.turnAlertsEnabled = cfg.vibration
            s.location(res, fix)
            update { it.copy(locationUpdates = it.locationUpdates + 1) }
        }
    }

    /** Gọi mỗi giây khi đang gửi: báo CONNECTION_STATUS gps=0 khi quá hạn chưa có vị trí mới. */
    fun tick() {
        if (!_state.value.streaming) return
        val limit = max(GPS_LOST_MIN_MS, settings.current.updateIntervalSec * 3000L)
        if (SystemClock.elapsedRealtime() - lastFixAt <= limit) return
        if (!_state.value.waitingForGps) update { it.copy(waitingForGps = true) }
        val s = sync
        if (!gpsLostSent && s != null && s.hasRoute && settings.current.syncEnabled) {
            gpsLostSent = true
            s.gpsLost()
            log("Mất GPS: đã gửi CS gps=0")
        }
    }

    /** Tuyến thẳng 5 km từ vị trí hiện tại theo hướng đang đi (hướng Bắc khi đứng yên) để đồng hồ có thứ để vẽ. */
    private fun startStraightRoute(location: Location) {
        val origin = LatLon(location.latitude, location.longitude)
        val moving = location.hasBearing() && location.hasSpeed() && location.speed >= 1.5f
        val headingRad = Math.toRadians(if (moving) location.bearing.toDouble() else 0.0)
        val end = Pt(STRAIGHT_ROUTE_M * sin(headingRad), STRAIGHT_ROUTE_M * cos(headingRad))
        val pts = listOf(Pt(0.0, 0.0), end)
        // Thời gian ước tính theo 30 km/h.
        val route = buildRoute(nextRouteId(), pts, emptyList(), STRAIGHT_ROUTE_M / (30 / 3.6))
        val city = MockMapProvider(origin)
        val roads = RoadGeometrySource { tx, ty, size ->
            val out = ArrayList<RoadWay>(city.roadsInTile(tx, ty, size))
            val x0 = (tx * size).toDouble()
            val y0 = (ty * size).toDouble()
            val s = clipSegment(0.0, 0.0, end.x, end.y, x0, y0, x0 + size, y0 + size)
            if (s != null && (s[0] != s[2] || s[1] != s[3])) {
                out.add(RoadWay(0, STRAIGHT_ROUTE_NAME, listOf(Pt(s[0], s[1]), Pt(s[2], s[3]))))
            }
            out
        }
        startSession(origin, route, roads, RouteMeta(Vehicle.MOTORCYCLE.apiName, "Điểm thử P1"))
        log("Tuyến thử thẳng ${route.id} từ vị trí GPS hiện tại")
    }

    private fun startSession(origin: LatLon, route: Route, roads: RoadGeometrySource, meta: RouteMeta) {
        originLatLon = origin
        projector = Projector(origin.lat, origin.lon)
        tracker = RouteTracker(route)
        val s = WatchSync(
            origin = origin,
            sender = sender,
            tiles = roads,
            onCommand = { code -> onWatchCommand(code) }
        )
        s.turnAlertsEnabled = settings.current.vibration
        sync = s
        s.setRoute(route, meta, false) // NS → RD → MD
        update { it.copy(routeId = route.id) }
    }

    // ---- Chiều đồng hồ → điện thoại ----

    /** Một khung tin nhận từ đồng hồ. */
    fun onWatchFrame(frame: String) {
        val now = SystemClock.elapsedRealtime()
        val m = assembler.feed(frame, now) ?: return
        val type = m["t"] as? String ?: return
        val summary = when (type) {
            MsgType.SYNC_REQUEST -> if (m["tl"] != null) "SQ xin ô bản đồ" else "SQ xin gửi lại toàn bộ"
            MsgType.COMMAND -> "CM " + (m["c"] ?: "")
            TYPE_TEXT -> "TX " + (m["m"] ?: "")
            else -> type
        }
        update { it.copy(lastWatchMessage = summary) }
        log("Đồng hồ gửi: $summary")
        sync?.onWatchMessage(m, now)
    }

    private fun onWatchCommand(code: String) {
        if (code == "STOP") {
            _stopRequested.tryEmit(Unit)
        }
        // MUTE / UNMUTE: P1 chưa có giọng nói, chỉ ghi nhật ký (đã ghi trong onWatchFrame).
    }

    /** Đồng hồ kết nối lại: gửi lại NS → RD → MD (WatchSync tự chống gọi dồn 3 giây). */
    fun onReconnected() {
        val s = sync ?: return
        if (s.resync(SystemClock.elapsedRealtime())) log("Đồng hồ kết nối lại: đã gửi lại toàn bộ trạng thái")
    }

    companion object {
        /** Loại bản tin thử, chỉ dùng trong PoC. */
        const val TYPE_TEXT = "TX"
        private const val MAX_LOG_LINES = 40
        private const val STRAIGHT_ROUTE_M = 5000.0
        private const val STRAIGHT_ROUTE_NAME = "Tuyến thử P1"
        private const val GPS_LOST_MIN_MS = 5000L

        // Phép chiếu phẳng chỉ chính xác trong khoảng 20 km quanh gốc: xa hơn thì dựng phiên mới.
        private const val MAX_DISTANCE_FROM_ORIGIN_M = 15000.0
    }
}
