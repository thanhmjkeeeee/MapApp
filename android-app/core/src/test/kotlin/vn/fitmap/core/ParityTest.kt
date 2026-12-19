// Kiểm tra bản Kotlin cho kết quả trùng với bản JS qua shared/protocol/test-vectors.json.
package vn.fitmap.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.fitmap.core.TestVectors.int
import vn.fitmap.core.TestVectors.num
import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.Projector
import vn.fitmap.core.geo.angleDiff
import vn.fitmap.core.geo.clipSegment
import vn.fitmap.core.geo.decodePolyline
import vn.fitmap.core.geo.encodePolyline
import vn.fitmap.core.geo.haversine
import vn.fitmap.core.geo.projectOnSegment
import vn.fitmap.core.map.MockMapProvider
import vn.fitmap.core.map.Vehicle
import vn.fitmap.core.nav.Fix
import vn.fitmap.core.nav.RouteTracker
import vn.fitmap.core.nav.formatDistance
import vn.fitmap.core.nav.formatDuration
import vn.fitmap.core.nav.signFromAngle
import vn.fitmap.core.nav.signText
import vn.fitmap.core.protocol.Assembler
import vn.fitmap.core.protocol.Json
import vn.fitmap.core.protocol.MsgType
import vn.fitmap.core.protocol.Sign
import vn.fitmap.core.protocol.asciiJson
import vn.fitmap.core.protocol.crc32
import vn.fitmap.core.protocol.encodeMessage
import vn.fitmap.core.protocol.msgOf
import vn.fitmap.core.protocol.packPoints
import vn.fitmap.core.protocol.unpackPoints
import vn.fitmap.core.geo.Pt
import vn.fitmap.core.sync.FrameSender
import vn.fitmap.core.sync.RouteMeta
import vn.fitmap.core.sync.WatchSync

class ParityTest {

    @Test
    fun crc32MatchesVectors() {
        for (case in TestVectors.list("crc32")) {
            case as List<*>
            assertEquals(case[1], crc32(case[0] as String))
        }
    }

    @Test
    fun asciiJsonMatchesVectors() {
        for (case in TestVectors.list("asciiJson")) {
            case as List<*>
            // Đối tượng đọc từ JSON giữ thứ tự khóa (LinkedHashMap), số nguyên là Long.
            assertEquals(case[1], asciiJson(case[0]))
        }
        val s = asciiJson(msgOf("st" to "Đường Láng"))
        assertTrue(s.all { it.code < 0x80 })
        assertEquals("Đường Láng", (Json.parse(s) as Map<*, *>)["st"])
    }

    @Test
    fun jsonNumbersPrintLikeJavaScript() {
        assertEquals("[1,-2,3,0,1.5,150,0.1,0.000001,1e-7,1.5e-7,12345678.5,1e+21,100000000000000000000]",
            Json.stringify(listOf(1, -2L, 3.0, -0.0, 1.5, 150.0, 0.1, 1e-6, 1e-7, 1.5e-7, 12345678.5, 1e21, 1e20)))
        assertEquals("{\"a\":null,\"b\":true,\"c\":\"x\\ny\\\"\"}",
            Json.stringify(msgOf("a" to null, "b" to true, "c" to "x\ny\"")))
    }

    @Test
    fun polylineMatchesVectors() {
        for (case in TestVectors.list("polyline")) {
            case as List<*>
            val expected = case[1] as List<*>
            val got = decodePolyline(case[0] as String)
            assertEquals(expected.size, got.size)
            for (i in expected.indices) {
                val e = expected[i] as List<*>
                assertEquals(num(e[0]), got[i].lat, 0.0)
                assertEquals(num(e[1]), got[i].lon, 0.0)
            }
            assertEquals(case[0], encodePolyline(got))
        }
    }

    @Test
    fun projectorMatchesVectors() {
        val v = TestVectors.obj("projector")
        val proj = Projector(num(v["lat0"]), num(v["lon0"]))
        for (case in v["cases"] as List<*>) {
            case as List<*>
            val lat = num(case[0])
            val lon = num(case[1])
            val expected = case[2] as List<*>
            val xy = proj.toXY(lat, lon)
            // Math.cos của JVM và của V8 có thể lệch 1 ulp: cho phép sai số 1e-6 m.
            assertEquals(num(expected[0]), xy.x, 1e-6)
            assertEquals(num(expected[1]), xy.y, 1e-6)
            val back = proj.toLatLon(xy.x, xy.y)
            assertEquals(lat, back.lat, 1e-9)
            assertEquals(lon, back.lon, 1e-9)
            val flat = Math.hypot(xy.x, xy.y)
            val real = haversine(proj.lat0, proj.lon0, lat, lon)
            assertTrue(Math.abs(flat - real) / real < 0.002)
        }
    }

    @Test
    fun angleDiffAndSignFromAngleMatchVectors() {
        for (case in TestVectors.list("angleDiff")) {
            case as List<*>
            assertEquals(num(case[2]), angleDiff(num(case[0]), num(case[1])), 0.0)
        }
        for (case in TestVectors.list("signFromAngle")) {
            case as List<*>
            assertEquals(int(case[1]), signFromAngle(num(case[0])))
        }
        assertEquals("Rẽ phải", signText(Sign.RIGHT))
        assertEquals("Đi tiếp", signText(99))
    }

    @Test
    fun projectOnSegmentMatchesVectors() {
        for (case in TestVectors.list("projectOnSegment")) {
            case as List<*>
            val e = case[6] as Map<*, *>
            val p = projectOnSegment(num(case[0]), num(case[1]), num(case[2]), num(case[3]), num(case[4]), num(case[5]))
            assertEquals(num(e["t"]), p.t, 0.0)
            assertEquals(num(e["x"]), p.x, 0.0)
            assertEquals(num(e["y"]), p.y, 0.0)
            assertEquals(num(e["d"]), p.d, 0.0)
        }
    }

    @Test
    fun clipSegmentMatchesJsTests() {
        assertArrayEquals(doubleArrayOf(0.0, 5.0, 20.0, 5.0), clipSegment(-10.0, 5.0, 30.0, 5.0, 0.0, 0.0, 20.0, 20.0), 0.0)
        assertNull(clipSegment(-10.0, 30.0, 30.0, 30.0, 0.0, 0.0, 20.0, 20.0))
    }

    @Test
    fun formatDistanceAndDurationMatchVectors() {
        for (case in TestVectors.list("formatDistance")) {
            case as List<*>
            assertEquals(case[1], formatDistance(num(case[0])))
        }
        for (case in TestVectors.list("formatDuration")) {
            case as List<*>
            assertEquals(case[1], formatDuration(num(case[0])))
        }
    }

    @Test
    fun chunkingFramesMatchVectorsByteForByte() {
        val v = TestVectors.obj("chunking")
        @Suppress("UNCHECKED_CAST")
        val message = LinkedHashMap(v["message"] as Map<String, Any?>)
        val expected = v["frames"] as List<*>
        val frames = encodeMessage(message, v["xferId"] as String, int(v["maxFrame"]))
        assertEquals(expected, frames)
        assertTrue(frames.size > 1)
        for (f in frames) assertTrue(f.length <= int(v["maxFrame"]))

        // Ghép lại khi khung đến sai thứ tự và trùng.
        val asm = Assembler()
        var out: Map<String, Any?>? = asm.feed(frames[frames.size - 1], 0)
        assertNull(out)
        for (i in frames.indices.reversed()) out = asm.feed(frames[i], 1) ?: out
        assertNotNull(out)
        assertEquals(MsgType.ROUTE_DATA, out!!["t"])
        assertEquals("Nguyễn Chí Thanh", (out["n"] as List<*>)[0])
        assertEquals(1, asm.stats.ok)

        // Sai CRC: bỏ cả bản tin.
        val bad = Assembler()
        var res: Map<String, Any?>? = null
        for (i in frames.indices) {
            val f = if (i == 1) frames[i].substring(0, frames[i].length - 1) + "9" else frames[i]
            res = bad.feed(f, 0) ?: res
        }
        assertNull(res)
        assertEquals(1, bad.stats.crcError)

        // Khung thiếu hết hạn sau 15 s.
        val slow = Assembler()
        slow.feed(frames[0], 0)
        assertNull(slow.feed("{\"v\":2,\"t\":\"LU\"}", 16000))
        assertEquals(1, slow.stats.expired)
        assertEquals(1, slow.stats.parseError)
    }

    @Test
    fun shortMessageIsOneFrameAndPackRoundTrips() {
        val frames = encodeMessage(msgOf("t" to MsgType.LOCATION_UPDATE, "r" to "r1", "s" to 1, "x" to 10, "y" to 20), "a", 900)
        assertEquals(listOf("{\"t\":\"LU\",\"r\":\"r1\",\"s\":1,\"x\":10,\"y\":20,\"v\":1}"), frames)
        val m = Assembler().feed(frames[0], 0)
        assertEquals(10L, m!!["x"])
        // v đã có sẵn thì giữ nguyên vị trí (bản tin thử TX của PoC).
        assertEquals(listOf("{\"v\":1,\"t\":\"TX\",\"m\":\"xin ch\\u00e0o\"}"),
            encodeMessage(msgOf("v" to 1, "t" to "TX", "m" to "xin chào"), "a", 900))

        val pts = listOf(Pt(1.4, -2.5), Pt(10.5, 7.49), Pt(-3.0, 0.0))
        val flat = packPoints(pts)
        assertEquals(listOf(1, -2, 10, 9, -14, -7), flat)
        assertEquals(listOf(Pt(1.0, -2.0), Pt(11.0, 7.0), Pt(-3.0, 0.0)), unpackPoints(flat))
    }

    @Test
    fun trackerMatchesVectorsForAllFixes() {
        val v = TestVectors.obj("tracker")
        val fixes = v["fixes"] as List<*>
        val results = v["results"] as List<*>
        assertEquals(fixes.size, results.size)
        val route = TestVectors.route()
        assertEquals(num(TestVectors.obj("route")["total"]), route.total, 1e-9)
        val tracker = RouteTracker(route)
        for (i in fixes.indices) {
            val r = tracker.update(fixOf(fixes[i]))
            val e = results[i] as Map<*, *>
            val at = "fix #$i"
            assertEquals(at, int(e["seg"]), r.seg)
            assertEquals(at, (e["along"] as Number).toLong(), Math.round(r.along))
            assertEquals(at, (e["distanceToTurn"] as Number).toLong(), Math.round(r.distanceToTurn))
            assertEquals(at, (e["remainingDistance"] as Number).toLong(), Math.round(r.remainingDistance))
            assertEquals(at, (e["remainingTime"] as Number).toLong(), r.remainingTime)
            assertEquals(at, e["offRoute"], r.offRoute)
            assertEquals(at, int(e["maneuverIndex"]), r.maneuverIndex)
            assertEquals(at, int(e["sign"]), r.maneuver.sign)
            assertEquals(at, e["street"], r.maneuver.street)
            assertEquals(at, e["arrived"], r.arrived)
        }
    }

    @Test
    fun mockProviderBuildsTheVectorRoute() {
        val city = MockMapProvider()
        val route = city.routeBetweenNodes(city.startNode, city.places[1].node, Vehicle.MOTORCYCLE)!!
        val expected = TestVectors.route()
        assertEquals(expected.id, route.id)
        assertEquals(expected.pts.size, route.pts.size)
        for (i in expected.pts.indices) {
            assertEquals(expected.pts[i].x, route.pts[i].x, 1e-9)
            assertEquals(expected.pts[i].y, route.pts[i].y, 1e-9)
        }
        assertEquals(expected.maneuvers, route.maneuvers.map { it.copy(at = expected.maneuvers[route.maneuvers.indexOf(it)].at) })
        assertEquals(expected.total, route.total, 1e-6)
        assertEquals(expected.time, route.time, 1e-6)
    }

    @Test
    fun watchSyncEmitsExactlyTheVectorFrames() {
        val v = TestVectors.obj("sync")
        val expected = (v["frames"] as List<*>).map { it as String }
        val origin = v["origin"] as Map<*, *>
        val meta = v["meta"] as Map<*, *>
        val frames = ArrayList<String>()
        val city = MockMapProvider()
        val sync = WatchSync(
            origin = LatLon(num(origin["lat"]), num(origin["lon"])),
            sender = FrameSender { frame, _, _ -> frames.add(frame) },
            tiles = city,
            tileSize = int(v["tileSize"]),
            maxFrame = 900
        )
        val route = TestVectors.route()
        sync.setRoute(route, RouteMeta(meta["vehicle"] as String, meta["destination"] as String), false)
        assertEquals(int(v["startFrameCount"]), frames.size)

        val tracker = RouteTracker(route)
        val fixes = TestVectors.obj("tracker")["fixes"] as List<*>
        for (f in fixes) {
            val fix = fixOf(f)
            sync.location(tracker.update(fix), fix)
        }
        assertTrue(frames.size >= expected.size)
        for (i in expected.indices) assertEquals("khung #$i", expected[i], frames[i])
    }

    @Test
    fun watchSyncAnswersSyncRequestsAndDebouncesResync() {
        val frames = ArrayList<String>()
        val commands = ArrayList<String>()
        val city = MockMapProvider()
        val sync = WatchSync(MockMapProvider.DEFAULT_ORIGIN, FrameSender { frame, _, _ -> frames.add(frame) }, city,
            onCommand = { commands.add(it) })
        val route = TestVectors.route()
        sync.setRoute(route, RouteMeta("motorcycle", "Cơ quan"), false)
        frames.clear()

        // SQ kèm tl: chỉ gửi lại các ô được xin.
        sync.onWatchMessage(msgOf("v" to 1, "t" to "SQ", "r" to route.id, "tl" to listOf(listOf(0L, 0L), listOf(1L, 0L))), 1000)
        assertEquals(2, frames.size)
        assertTrue(frames[0].startsWith("{\"t\":\"MD\",\"r\":\"r1\",\"tx\":0,\"ty\":0,"))
        frames.clear()

        // SQ không có tl: gửi lại toàn bộ, chống gọi dồn 3 s.
        sync.onWatchMessage(msgOf("v" to 1, "t" to "SQ", "r" to route.id), 5000)
        assertEquals(11, frames.size)
        assertTrue(frames[0].startsWith("{\"t\":\"NS\""))
        assertTrue(frames[1].startsWith("{\"t\":\"RD\""))
        frames.clear()
        sync.onWatchMessage(msgOf("v" to 1, "t" to "SQ", "r" to route.id), 7000)
        assertEquals(0, frames.size)
        assertTrue(sync.resync(8000))

        sync.onWatchMessage(msgOf("v" to 1, "t" to "CM", "c" to "STOP"), 9000)
        assertEquals(listOf("STOP"), commands)
    }

    @Test
    fun watchSyncKeepsAtMostSixteenTilesAndDropsTheFarthest() {
        val frames = ArrayList<String>()
        val city = MockMapProvider()
        val sync = WatchSync(MockMapProvider.DEFAULT_ORIGIN, FrameSender { frame, _, _ -> frames.add(frame) }, city)
        val route = TestVectors.route()
        sync.setRoute(route, RouteMeta("motorcycle", "Cơ quan"), false) // 9 ô quanh điểm xuất phát
        frames.clear()

        // Nhảy tới cuối tuyến: vị trí hiện tại nằm ở góc Đông Bắc.
        val end = route.pts[route.pts.size - 1]
        val fixEnd = Fix(end.x, end.y, 9.0, 0.0, 5.0)
        sync.location(RouteTracker(route).update(fixEnd), fixEnd)
        val sentNearEnd = frames.count { it.startsWith("{\"t\":\"MD\"") }
        assertTrue(sentNearEnd in 1..2)

        // Xin thêm ô gần cuối tuyến cho tới khi tổng số ô là 17: ô (-2,-2), xa vị trí hiện tại nhất, phải bị bỏ.
        val extra = listOf(listOf(6L, 6L), listOf(6L, 7L), listOf(7L, 6L), listOf(7L, 7L), listOf(6L, 8L),
            listOf(8L, 6L), listOf(7L, 8L), listOf(8L, 7L)).take(17 - 9 - sentNearEnd)
        sync.onWatchMessage(msgOf("v" to 1, "t" to "SQ", "r" to route.id, "tl" to extra), 0)
        frames.clear()

        // Quay về điểm xuất phát: ô (-2,-2) đã bị bỏ nên được gửi lại đầu tiên; các ô còn giữ thì không gửi lại.
        // Ô thứ hai là (0,-1), ô lân cận chưa từng gửi (mỗi lần định vị gửi tối đa 2 ô).
        val start = route.pts[0]
        val fixStart = Fix(start.x, start.y, 9.0, 0.0, 5.0)
        sync.location(RouteTracker(route).update(fixStart), fixStart)
        val md = frames.filter { it.startsWith("{\"t\":\"MD\"") }
        assertEquals(2, md.size)
        assertEquals("{\"t\":\"MD\",\"r\":\"r1\",\"tx\":-2,\"ty\":-2,\"z\":400,\"n\":[],\"w\":[],\"v\":1}", md[0])
        assertTrue(md[1].startsWith("{\"t\":\"MD\",\"r\":\"r1\",\"tx\":0,\"ty\":-1,"))
    }

    private fun fixOf(f: Any?): Fix {
        f as Map<*, *>
        return Fix(num(f["x"]), num(f["y"]), num(f["speed"]), num(f["bearing"]), num(f["accuracy"]))
    }
}
