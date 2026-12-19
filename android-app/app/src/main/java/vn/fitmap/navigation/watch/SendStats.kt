package vn.fitmap.navigation.watch

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale

/**
 * Một lần gửi khung qua Wear Engine.
 * [queueMs] = thời gian chờ trong hàng đợi của ứng dụng; [latencyMs] = từ lúc gọi P2pClient.send tới lúc
 * nhận SendCallback.onSendResult (hoặc tới lúc tác vụ báo lỗi / hết thời gian chờ).
 */
data class SendSample(
    val wallTimeMs: Long,
    val type: String,
    val bytes: Int,
    val queueMs: Long,
    val latencyMs: Long,
    val resultCode: Int,
    val ok: Boolean
)

data class StatsSummary(
    val frames: Int = 0,
    val okFrames: Int = 0,
    val failures: Int = 0,
    val bytes: Long = 0,
    val minLatencyMs: Long = 0,
    val avgLatencyMs: Long = 0,
    val maxLatencyMs: Long = 0,
    /** Byte gửi thành công mỗi giây, tính trên khoảng từ mẫu đầu tới mẫu cuối. 0 khi chưa đủ dữ liệu. */
    val bytesPerSecond: Long = 0
)

/** Gom mẫu độ trễ gửi khung. An toàn đa luồng. */
class SendStats {
    private val lock = Any()
    private val samples = ArrayList<SendSample>()
    private var okBytes = 0L
    private var sumLatency = 0L
    private var okCount = 0
    private var failCount = 0
    private var totalBytes = 0L
    private var minLatency = Long.MAX_VALUE
    private var maxLatency = 0L
    private var firstAt = 0L
    private var lastAt = 0L

    private val _summary = MutableStateFlow(StatsSummary())
    val summary: StateFlow<StatsSummary> = _summary.asStateFlow()

    fun add(sample: SendSample) {
        synchronized(lock) {
            if (samples.size < MAX_SAMPLES) samples.add(sample)
            if (firstAt == 0L) firstAt = sample.wallTimeMs
            lastAt = sample.wallTimeMs + sample.latencyMs
            totalBytes += sample.bytes
            if (sample.ok) {
                okCount++
                okBytes += sample.bytes
                sumLatency += sample.latencyMs
                if (sample.latencyMs < minLatency) minLatency = sample.latencyMs
                if (sample.latencyMs > maxLatency) maxLatency = sample.latencyMs
            } else {
                failCount++
            }
            val spanMs = lastAt - firstAt
            _summary.value = StatsSummary(
                frames = okCount + failCount,
                okFrames = okCount,
                failures = failCount,
                bytes = totalBytes,
                minLatencyMs = if (okCount > 0) minLatency else 0,
                avgLatencyMs = if (okCount > 0) sumLatency / okCount else 0,
                maxLatencyMs = maxLatency,
                bytesPerSecond = if (spanMs >= 1000) okBytes * 1000 / spanMs else 0
            )
        }
    }

    fun reset() {
        synchronized(lock) {
            samples.clear()
            okBytes = 0; sumLatency = 0; okCount = 0; failCount = 0; totalBytes = 0
            minLatency = Long.MAX_VALUE; maxLatency = 0; firstAt = 0; lastAt = 0
            _summary.value = StatsSummary()
        }
    }

    fun sampleCount(): Int = synchronized(lock) { samples.size }

    /** Bảng CSV của các mẫu đã lưu (tối đa [MAX_SAMPLES] mẫu đầu). */
    fun toCsv(): String {
        val copy = synchronized(lock) { ArrayList(samples) }
        val sb = StringBuilder("time_ms,type,bytes,queue_ms,latency_ms,result_code,ok\n")
        for (s in copy) {
            sb.append(String.format(Locale.US, "%d,%s,%d,%d,%d,%d,%d\n",
                s.wallTimeMs, s.type, s.bytes, s.queueMs, s.latencyMs, s.resultCode, if (s.ok) 1 else 0))
        }
        return sb.toString()
    }

    companion object {
        const val MAX_SAMPLES = 50_000
    }
}
