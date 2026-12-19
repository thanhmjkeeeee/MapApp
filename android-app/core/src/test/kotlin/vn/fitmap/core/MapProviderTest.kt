// Kiểm tra dựng URL và phân tích phản hồi của VietmapApi, OverpassRoads bằng lớp HTTP giả (không gọi mạng).
// Các mẫu phản hồi dưới đây dựng theo bảng trường trong docs/research/02, KHÔNG phải phản hồi thật.
package vn.fitmap.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import vn.fitmap.core.geo.LatLon
import vn.fitmap.core.geo.Projector
import vn.fitmap.core.geo.encodePolyline
import vn.fitmap.core.map.HttpResponse
import vn.fitmap.core.map.HttpTransport
import vn.fitmap.core.map.MapProviderException
import vn.fitmap.core.map.MockMapProvider
import vn.fitmap.core.map.OverpassRoads
import vn.fitmap.core.map.Vehicle
import vn.fitmap.core.map.VietmapApi
import vn.fitmap.core.protocol.Sign

class MapProviderTest {

    private class FakeHttp(private val status: Int, private val body: String) : HttpTransport {
        var lastUrl: String? = null
        var lastForm: String? = null
        var lastHeaders: Map<String, String> = emptyMap()

        override fun get(url: String, headers: Map<String, String>): HttpResponse {
            lastUrl = url
            lastHeaders = headers
            return HttpResponse(status, body)
        }

        override fun postForm(url: String, form: String, headers: Map<String, String>): HttpResponse {
            lastUrl = url
            lastForm = form
            lastHeaders = headers
            return HttpResponse(status, body)
        }
    }

    @Test
    fun vietmapUrlsUseOnlyDocumentedParameters() {
        val api = VietmapApi("k e/y", FakeHttp(200, "[]"))
        assertEquals(
            "https://maps.vietmap.vn/api/route/v4?apikey=k%20e%2Fy&point=18.733800,105.620900&point=17.756970,106.123510" +
                "&vehicle=motorcycle&points_encoded=true&alternative=false",
            api.routeUrl(LatLon(18.7338, 105.6209), LatLon(17.75697, 106.12351), Vehicle.MOTORCYCLE)
        )
        assertTrue(api.routeUrl(LatLon(1.0, 2.0), LatLon(3.0, 4.0), Vehicle.CAR, -90.0).endsWith("&vehicle=car&points_encoded=true&alternative=false&heading=270"))
        assertEquals(
            "https://maps.vietmap.vn/api/autocomplete/v4?apikey=k%20e%2Fy&text=l%C3%A1ng%20h%E1%BA%A1&focus=21.010500,105.800500",
            api.autocompleteUrl("láng hạ", LatLon(21.0105, 105.8005))
        )
        assertEquals("https://maps.vietmap.vn/api/place/v4?apikey=k%20e%2Fy&refid=auto%3AABC", api.placeUrl("auto:ABC"))
        assertEquals(
            "https://maps.vietmap.vn/api/reverse/v4?apikey=k%20e%2Fy&lat=21.010500&lng=105.800500",
            api.reverseUrl(LatLon(21.0105, 105.8005))
        )
        assertFalse(api.redact(api.placeUrl("x")).contains("k%20e"))
    }

    @Test
    fun vietmapRouteResponseBecomesRoute() {
        val pts = listOf(LatLon(21.0, 105.8), LatLon(21.001, 105.8), LatLon(21.001, 105.802), LatLon(21.003, 105.802))
        val body = "{\"code\":\"OK\",\"paths\":[{\"distance\":540.5,\"time\":90000,\"points\":\"" +
            encodePolyline(pts).replace("\\", "\\\\") + "\",\"instructions\":[" +
            "{\"distance\":111,\"sign\":0,\"interval\":[0,1],\"text\":\"a\",\"time\":1,\"street_name\":\"Đường Láng\"}," +
            "{\"distance\":208,\"sign\":2,\"interval\":[1,2],\"text\":\"b\",\"time\":1,\"street_name\":\"Láng Hạ\"}," +
            "{\"distance\":222,\"sign\":-2,\"interval\":[2,3],\"text\":\"c\",\"time\":1,\"street_name\":\"Thái Hà\"}," +
            "{\"distance\":0,\"sign\":4,\"interval\":[3,3],\"text\":\"d\",\"time\":0,\"street_name\":\"\"}]}]}"
        val http = FakeHttp(200, body)
        val result = VietmapApi("key", http).route(pts[0], pts[3], Vehicle.MOTORCYCLE)
        assertTrue(http.lastUrl!!.contains("vehicle=motorcycle"))
        assertEquals(4, result.points.size)
        assertEquals(540.5, result.distanceMeters, 0.0)
        assertEquals(90.0, result.timeSeconds, 0.0)
        assertEquals(listOf(1, 2, 3), result.instructions.map { it.pointIndex })
        assertEquals(listOf(Sign.RIGHT, Sign.LEFT, Sign.FINISH), result.instructions.map { it.sign })

        val route = result.toRoute("r9", Projector(pts[0].lat, pts[0].lon))
        assertEquals(4, route.pts.size)
        assertEquals(3, route.maneuvers.size)
        assertEquals("Láng Hạ", route.maneuvers[0].street)
        assertEquals(90.0, route.time, 0.0)
        assertTrue(Math.abs(route.total - 540.0) < 15)
    }

    @Test
    fun vietmapErrorsAreReported() {
        try {
            VietmapApi("key", FakeHttp(200, "{\"code\":\"ZERO_RESULTS\",\"paths\":[]}"))
                .route(LatLon(1.0, 2.0), LatLon(3.0, 4.0), Vehicle.CAR)
            assertTrue("phải ném lỗi", false)
        } catch (e: MapProviderException) {
            assertEquals("ZERO_RESULTS", e.code)
        }
        try {
            VietmapApi("key", FakeHttp(423, "")).reverse(LatLon(1.0, 2.0))
            assertTrue("phải ném lỗi", false)
        } catch (e: MapProviderException) {
            assertEquals(423, e.httpStatus)
        }
        try {
            VietmapApi("", FakeHttp(200, "[]")).reverse(LatLon(1.0, 2.0))
            assertTrue("phải ném lỗi", false)
        } catch (e: MapProviderException) {
            assertEquals(0, e.httpStatus)
        }
    }

    @Test
    fun vietmapPlaceSearchResponsesAreParsed() {
        val api = VietmapApi("key", FakeHttp(200, "[]"))
        val list = api.parseAutocomplete(
            "[{\"ref_id\":\"auto:1\",\"distance\":0.25,\"address\":\"Láng Hạ, Hà Nội\",\"name\":\"Rạp\",\"display\":\"Rạp Láng Hạ\"},{\"name\":\"thiếu ref\"}]"
        )
        assertEquals(1, list.size)
        assertEquals("auto:1", list[0].refId)
        assertEquals(0.25, list[0].distanceKm!!, 0.0)
        assertEquals(0, api.autocomplete("l", null).size) // dưới 2 ký tự: không gọi API

        val place = api.parsePlace("{\"display\":\"D\",\"name\":\"N\",\"address\":\"A\",\"lat\":21.01,\"lng\":105.8}", "auto:1")
        assertNotNull(place)
        assertEquals(LatLon(21.01, 105.8), place!!.location)
        assertNull(api.parsePlace("{\"name\":\"không có tọa độ\"}", "x"))

        val rev = api.parseReverse("[{\"lat\":21.0,\"lng\":105.0,\"ref_id\":\"r\",\"name\":\"N\",\"address\":\"A\",\"display\":\"D\"}]")
        assertEquals(1, rev.size)
        assertEquals("r", rev[0].refId)
    }

    @Test
    fun overpassWaysAreClippedAndClassified() {
        val proj = Projector(21.0, 105.8)
        val a = proj.toLatLon(-100.0, 200.0)
        val b = proj.toLatLon(500.0, 200.0)
        val c = proj.toLatLon(100.0, 50.0)
        val d = proj.toLatLon(100.0, 350.0)
        fun node(p: LatLon) = "{\"lat\":${p.lat},\"lon\":${p.lon}}"
        val body = "{\"elements\":[" +
            "{\"type\":\"way\",\"id\":1,\"tags\":{\"highway\":\"primary\",\"name\":\"Đường Láng\"},\"geometry\":[${node(a)},${node(b)}]}," +
            "{\"type\":\"way\",\"id\":2,\"tags\":{\"highway\":\"service\"},\"geometry\":[${node(c)},${node(d)}]}," +
            "{\"type\":\"way\",\"id\":3,\"tags\":{\"highway\":\"footway\"},\"geometry\":[${node(c)},${node(d)}]}," +
            "{\"type\":\"node\",\"id\":4,\"lat\":21.0,\"lon\":105.8}]}"
        val http = FakeHttp(200, body)
        val roads = OverpassRoads(proj, "FitMapTest/0.1", http)
        val ways = roads.roadsInTile(0, 0, 400)
        assertEquals("https://overpass-api.de/api/interpreter", http.lastUrl)
        assertTrue(http.lastForm!!.startsWith("data=%5Bout%3Ajson%5D"))
        assertEquals("FitMapTest/0.1", http.lastHeaders["User-Agent"])
        assertEquals(2, ways.size)
        assertEquals(0, ways[0].cls)
        assertEquals("Đường Láng", ways[0].name)
        assertEquals(0.0, ways[0].pts[0].x, 1e-6)   // cắt tại biên trái của ô
        assertEquals(400.0, ways[0].pts[1].x, 1e-6) // cắt tại biên phải của ô
        assertEquals(200.0, ways[0].pts[0].y, 1e-6)
        assertEquals(2, ways[1].cls)
        assertEquals("", ways[1].name)
        assertTrue(roads.isCached(0, 0, 400))
        http.lastUrl = null
        roads.roadsInTile(0, 0, 400)
        assertNull(http.lastUrl) // lần hai lấy từ bộ nhớ đệm

        assertEquals(0, OverpassRoads.roadClass("trunk_link"))
        assertEquals(1, OverpassRoads.roadClass("residential"))
        assertNull(OverpassRoads.roadClass("cycleway"))
    }

    @Test
    fun mockProviderImplementsSearchAndRouting() {
        val city = MockMapProvider()
        val hits = city.autocomplete("lang ha", MockMapProvider.DEFAULT_ORIGIN)
        assertTrue(hits.isNotEmpty())
        assertTrue(hits.any { it.refId == "work" })
        val detail = city.detail("work")
        assertNotNull(detail)
        val result = city.route(MockMapProvider.DEFAULT_ORIGIN, detail!!.location, Vehicle.MOTORCYCLE)
        assertTrue(result.points.size >= 2)
        assertEquals(Sign.FINISH, result.instructions.last().sign)
        assertEquals(1, city.reverse(MockMapProvider.DEFAULT_ORIGIN).size)
        assertNull(city.detail("không có"))
    }
}
