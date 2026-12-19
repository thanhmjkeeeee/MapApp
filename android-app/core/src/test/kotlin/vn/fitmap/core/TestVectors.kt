package vn.fitmap.core

import vn.fitmap.core.geo.Pt
import vn.fitmap.core.nav.ManeuverSpec
import vn.fitmap.core.nav.Route
import vn.fitmap.core.nav.buildRoute
import vn.fitmap.core.protocol.Json
import java.io.File

/** Đọc shared/protocol/test-vectors.json (sinh bởi scripts/make-test-vectors.mjs). */
object TestVectors {

    val root: Map<String, Any?> by lazy {
        @Suppress("UNCHECKED_CAST")
        Json.parse(locate().readText(Charsets.UTF_8)) as Map<String, Any?>
    }

    private fun locate(): File {
        val rel = "shared/protocol/test-vectors.json"
        val tried = ArrayList<String>()
        // 1. Đường dẫn do Gradle truyền vào (core/build.gradle.kts).
        System.getProperty("fitmap.vectors")?.let {
            val f = File(it)
            if (f.isFile) return f
            tried.add(f.path)
        }
        // 2. Đi ngược từ thư mục làm việc lên tới gốc kho mã.
        var dir: File? = File(System.getProperty("user.dir") ?: ".").absoluteFile
        while (dir != null) {
            val f = File(dir, rel)
            if (f.isFile) return f
            tried.add(f.path)
            dir = dir.parentFile
        }
        throw IllegalStateException("Không tìm thấy $rel. Đã thử: $tried")
    }

    fun obj(name: String): Map<String, Any?> {
        @Suppress("UNCHECKED_CAST")
        return root[name] as Map<String, Any?>
    }

    fun list(name: String): List<Any?> = root[name] as List<Any?>

    fun num(v: Any?): Double = (v as Number).toDouble()

    fun int(v: Any?): Int = (v as Number).toInt()

    /** Dựng lại tuyến của bộ vector (mục `route`). */
    fun route(): Route {
        val r = obj("route")
        val pts = (r["pts"] as List<*>).map { p -> p as List<*>; Pt(num(p[0]), num(p[1])) }
        val mans = (r["maneuvers"] as List<*>).map { m ->
            m as Map<*, *>
            ManeuverSpec(int(m["idx"]), int(m["sign"]), m["street"] as String)
        }
        return buildRoute(r["id"] as String, pts, mans, num(r["time"]))
    }
}
