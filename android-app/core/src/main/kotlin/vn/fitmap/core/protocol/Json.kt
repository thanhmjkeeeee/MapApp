// Bộ ghi/đọc JSON tối giản, không phụ thuộc thư viện ngoài để :core chạy được trên JVM thuần.
// Bộ ghi cho kết quả trùng từng byte với JSON.stringify của JavaScript:
// khóa theo thứ tự chèn (dùng LinkedHashMap), số nguyên không có phần thập phân.
package vn.fitmap.core.protocol

import java.math.BigDecimal

class JsonException(message: String) : Exception(message)

object Json {

    /** Tương đương JSON.stringify(value). Nhận Map (khóa String), Iterable, mảng, String, Number, Boolean, null. */
    fun stringify(value: Any?): String {
        val sb = StringBuilder()
        write(value, sb, false)
        return sb.toString()
    }

    /** Tương đương asciiJson của shared/codec.js: mọi ký tự ≥ U+0080 thành \uXXXX (hex thường). */
    fun asciiJson(value: Any?): String {
        val sb = StringBuilder()
        write(value, sb, true)
        return sb.toString()
    }

    private fun write(value: Any?, sb: StringBuilder, ascii: Boolean) {
        when (value) {
            null -> sb.append("null")
            is String -> writeString(value, sb, ascii)
            is Boolean -> sb.append(if (value) "true" else "false")
            is Int, is Long, is Short, is Byte -> sb.append(value.toString())
            is Number -> sb.append(jsNumber(value.toDouble()))
            is Map<*, *> -> {
                sb.append('{')
                var first = true
                for ((k, v) in value) {
                    if (!first) sb.append(',')
                    first = false
                    writeString(k.toString(), sb, ascii)
                    sb.append(':')
                    write(v, sb, ascii)
                }
                sb.append('}')
            }
            is Iterable<*> -> {
                sb.append('[')
                var first = true
                for (v in value) {
                    if (!first) sb.append(',')
                    first = false
                    write(v, sb, ascii)
                }
                sb.append(']')
            }
            is IntArray -> write(value.asList(), sb, ascii)
            is LongArray -> write(value.asList(), sb, ascii)
            is DoubleArray -> write(value.asList(), sb, ascii)
            is Array<*> -> write(value.asList(), sb, ascii)
            else -> throw JsonException("Kiểu không ghi được ra JSON: " + value.javaClass.name)
        }
    }

    private fun writeString(s: String, sb: StringBuilder, ascii: Boolean) {
        sb.append('"')
        for (i in s.indices) {
            val ch = s[i]
            val c = ch.code
            when {
                ch == '"' -> sb.append("\\\"")
                ch == '\\' -> sb.append("\\\\")
                c == 0x08 -> sb.append("\\b")
                c == 0x0c -> sb.append("\\f")
                c == 0x0a -> sb.append("\\n")
                c == 0x0d -> sb.append("\\r")
                c == 0x09 -> sb.append("\\t")
                c < 0x20 -> appendUnicode(c, sb)
                ascii && c >= 0x80 -> appendUnicode(c, sb)
                // JSON.stringify viết surrogate lẻ thành \\uXXXX; cặp surrogate hợp lệ giữ nguyên.
                ch.isHighSurrogate() && !(i + 1 < s.length && s[i + 1].isLowSurrogate()) -> appendUnicode(c, sb)
                ch.isLowSurrogate() && !(i > 0 && s[i - 1].isHighSurrogate()) -> appendUnicode(c, sb)
                else -> sb.append(ch)
            }
        }
        sb.append('"')
    }

    private fun appendUnicode(c: Int, sb: StringBuilder) {
        val h = Integer.toHexString(c)
        sb.append("\\u")
        for (i in h.length until 4) sb.append('0')
        sb.append(h)
    }

    /**
     * Số theo cách Number.prototype.toString của JavaScript.
     * Bản tin giao thức chỉ chứa số nguyên; nhánh số thực dựa trên Double.toString của JVM
     * (trùng với JS trên JDK 19+; JDK cũ hơn có thể thừa chữ số ở một số ít giá trị).
     */
    fun jsNumber(d: Double): String {
        if (d.isNaN() || d.isInfinite()) return "null"
        if (d == 0.0) return "0"
        val abs = Math.abs(d)
        if (d == Math.floor(d) && abs < 1e21) {
            return if (abs < 9.0e18) d.toLong().toString() else BigDecimal(d).toPlainString()
        }
        val s = d.toString()
        if (abs >= 1e-6 && abs < 1e21) {
            if (s.indexOf('E') < 0) return s
            return BigDecimal(s).stripTrailingZeros().toPlainString()
        }
        // Dạng mũ: JVM "1.5E-8" → JS "1.5e-8"; "1.0E21" → "1e+21".
        val e = s.indexOf('E')
        if (e < 0) return s
        var mantissa = s.substring(0, e)
        if (mantissa.endsWith(".0")) mantissa = mantissa.substring(0, mantissa.length - 2)
        val exp = s.substring(e + 1)
        return mantissa + "e" + (if (exp.startsWith("-")) exp else "+$exp")
    }

    /**
     * Đọc JSON. Object → LinkedHashMap<String, Any?>, mảng → ArrayList<Any?>,
     * số nguyên vừa kiểu Long → Long, số khác → Double.
     */
    fun parse(text: String): Any? {
        val p = Parser(text)
        p.skipWs()
        val v = p.readValue()
        p.skipWs()
        if (p.pos != text.length) throw JsonException("Thừa ký tự sau JSON tại vị trí ${p.pos}")
        return v
    }

    private class Parser(val s: String) {
        var pos = 0

        fun skipWs() {
            while (pos < s.length) {
                val c = s[pos]
                if (c == ' ' || c == '\n' || c == '\r' || c == '\t') pos++ else break
            }
        }

        fun readValue(): Any? {
            if (pos >= s.length) throw JsonException("JSON kết thúc sớm")
            return when (val c = s[pos]) {
                '{' -> readObject()
                '[' -> readArray()
                '"' -> readString()
                't' -> literal("true", true)
                'f' -> literal("false", false)
                'n' -> literal("null", null)
                else -> if (c == '-' || (c in '0'..'9')) readNumber()
                else throw JsonException("Ký tự không hợp lệ '$c' tại vị trí $pos")
            }
        }

        private fun literal(word: String, value: Any?): Any? {
            if (!s.startsWith(word, pos)) throw JsonException("Giá trị không hợp lệ tại vị trí $pos")
            pos += word.length
            return value
        }

        private fun readObject(): LinkedHashMap<String, Any?> {
            val map = LinkedHashMap<String, Any?>()
            pos++ // {
            skipWs()
            if (pos < s.length && s[pos] == '}') { pos++; return map }
            while (true) {
                skipWs()
                if (pos >= s.length || s[pos] != '"') throw JsonException("Thiếu tên khóa tại vị trí $pos")
                val key = readString()
                skipWs()
                if (pos >= s.length || s[pos] != ':') throw JsonException("Thiếu dấu ':' tại vị trí $pos")
                pos++
                skipWs()
                map[key] = readValue()
                skipWs()
                if (pos >= s.length) throw JsonException("JSON kết thúc sớm")
                val c = s[pos++]
                if (c == '}') return map
                if (c != ',') throw JsonException("Thiếu dấu ',' tại vị trí ${pos - 1}")
            }
        }

        private fun readArray(): ArrayList<Any?> {
            val list = ArrayList<Any?>()
            pos++ // [
            skipWs()
            if (pos < s.length && s[pos] == ']') { pos++; return list }
            while (true) {
                skipWs()
                list.add(readValue())
                skipWs()
                if (pos >= s.length) throw JsonException("JSON kết thúc sớm")
                val c = s[pos++]
                if (c == ']') return list
                if (c != ',') throw JsonException("Thiếu dấu ',' tại vị trí ${pos - 1}")
            }
        }

        private fun readString(): String {
            val sb = StringBuilder()
            pos++ // "
            while (true) {
                if (pos >= s.length) throw JsonException("Chuỗi chưa đóng")
                val c = s[pos++]
                when {
                    c == '"' -> return sb.toString()
                    c == '\\' -> {
                        if (pos >= s.length) throw JsonException("Chuỗi chưa đóng")
                        when (val e = s[pos++]) {
                            '"' -> sb.append('"')
                            '\\' -> sb.append('\\')
                            '/' -> sb.append('/')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000c')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (pos + 4 > s.length) throw JsonException("Mã \\u thiếu chữ số")
                                val code = s.substring(pos, pos + 4).toIntOrNull(16)
                                    ?: throw JsonException("Mã \\u không hợp lệ tại vị trí $pos")
                                sb.append(code.toChar())
                                pos += 4
                            }
                            else -> throw JsonException("Ký tự thoát không hợp lệ '\\$e'")
                        }
                    }
                    c.code < 0x20 -> throw JsonException("Ký tự điều khiển trong chuỗi tại vị trí ${pos - 1}")
                    else -> sb.append(c)
                }
            }
        }

        private fun readNumber(): Any {
            val start = pos
            var integral = true
            if (s[pos] == '-') pos++
            while (pos < s.length) {
                val c = s[pos]
                if (c in '0'..'9') {
                    pos++
                } else if (c == '.' || c == 'e' || c == 'E' || c == '+' || c == '-') {
                    integral = false
                    pos++
                } else break
            }
            val token = s.substring(start, pos)
            if (integral) {
                val l = token.toLongOrNull()
                if (l != null) return l
            }
            return token.toDoubleOrNull() ?: throw JsonException("Số không hợp lệ '$token'")
        }
    }
}
