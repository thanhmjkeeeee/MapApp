// Lớp gọi HTTP tối giản trên java.net.HttpURLConnection (có sẵn trên JVM và Android).
// Tách thành interface để test phân tích phản hồi mà không cần mạng.
package vn.fitmap.core.map

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URI

class HttpResponse(val status: Int, val body: String)

interface HttpTransport {
    /** GET [url]. Ném java.io.IOException khi lỗi mạng. */
    fun get(url: String, headers: Map<String, String> = emptyMap()): HttpResponse

    /** POST [url] với thân dạng application/x-www-form-urlencoded. */
    fun postForm(url: String, form: String, headers: Map<String, String> = emptyMap()): HttpResponse
}

class UrlConnectionTransport(
    private val connectTimeoutMs: Int = 10_000,
    private val readTimeoutMs: Int = 20_000
) : HttpTransport {

    override fun get(url: String, headers: Map<String, String>): HttpResponse = request(url, null, headers)

    override fun postForm(url: String, form: String, headers: Map<String, String>): HttpResponse =
        request(url, form, headers)

    private fun request(url: String, form: String?, headers: Map<String, String>): HttpResponse {
        val conn = URI(url).toURL().openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = connectTimeoutMs
            conn.readTimeout = readTimeoutMs
            conn.requestMethod = if (form == null) "GET" else "POST"
            conn.setRequestProperty("Accept", "application/json")
            for ((k, v) in headers) conn.setRequestProperty(k, v)
            if (form != null) {
                val bytes = form.toByteArray(Charsets.UTF_8)
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
                conn.setFixedLengthStreamingMode(bytes.size)
                conn.outputStream.use { it.write(bytes) }
            }
            val status = conn.responseCode
            val stream: InputStream? = if (status in 200..299) conn.inputStream else conn.errorStream
            val body = if (stream == null) "" else stream.use { readAll(it) }
            return HttpResponse(status, body)
        } finally {
            conn.disconnect()
        }
    }

    private fun readAll(input: InputStream): String {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
        }
        return String(out.toByteArray(), Charsets.UTF_8)
    }
}
