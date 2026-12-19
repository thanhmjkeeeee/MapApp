// Kênh Wear Engine P2P tới đồng hồ.
// Chỉ dùng lớp và hàm của Wear Engine có trong hai dự án tham chiếu:
//   - Explore-In-HMOS/moveo-mobile (Kotlin): HiWear.getAuthClient/getDeviceClient/getP2pClient, checkPermissions,
//     requestPermission, bondedDevices, setPeerPkgName, setPeerFingerPrint, ping, send, unregisterReceiver
//   - huaweicodelabs/WearEngine (Java): getBondedDevices, ping, send + SendCallback, registerReceiver + Receiver,
//     Message.Builder().setPayload(byte[]), Message.getData(), Device.getName/getUuid/isConnected
// Hai dự án này không có API theo dõi trạng thái kết nối, nên việc tự kết nối lại được làm bằng cách
// gọi lại getBondedDevices theo chu kỳ.
// CHƯA BIÊN DỊCH, CHƯA CHẠY TRÊN THIẾT BỊ.
package vn.fitmap.navigation.watch

import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import com.huawei.hmf.tasks.OnFailureListener
import com.huawei.hmf.tasks.OnSuccessListener
import com.huawei.wearengine.HiWear
import com.huawei.wearengine.auth.AuthCallback
import com.huawei.wearengine.auth.AuthClient
import com.huawei.wearengine.auth.Permission
import com.huawei.wearengine.device.Device
import com.huawei.wearengine.device.DeviceClient
import com.huawei.wearengine.p2p.Message
import com.huawei.wearengine.p2p.P2pClient
import com.huawei.wearengine.p2p.Receiver
import com.huawei.wearengine.p2p.SendCallback
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow

enum class PermissionState { UNKNOWN, GRANTED, DENIED }

data class LinkState(
    /** Huawei Health (com.huawei.health) đã cài trên điện thoại. */
    val healthInstalled: Boolean = false,
    /** Quyền Wear Engine DEVICE_MANAGER. */
    val permission: PermissionState = PermissionState.UNKNOWN,
    /** Tên đồng hồ đang chọn, null khi chưa tìm thấy. */
    val deviceName: String? = null,
    /** Đồng hồ đang chọn có đang kết nối với Huawei Health không. */
    val connected: Boolean = false,
    /** Đã đăng ký nhận tin từ đồng hồ. */
    val receiverRegistered: Boolean = false,
    /** Mã trả về của lần Ping gần nhất và thời gian chờ mã đó (ms). */
    val lastPingCode: Int? = null,
    val lastPingMs: Long? = null,
    /** Đã khai báo tên gói và vân tay của ứng dụng đồng hồ trong local.properties. */
    val peerConfigured: Boolean = false,
    val lastError: String? = null
)

class WearEngineLink(
    context: Context,
    private val peerPkgName: String,
    private val peerFingerprint: String,
    private val stats: SendStats
) {
    private val appContext = context.applicationContext
    private val main = Handler(Looper.getMainLooper())

    private var authClient: AuthClient? = null
    private var deviceClient: DeviceClient? = null
    private var p2pClient: P2pClient? = null

    private var device: Device? = null
    private var receiver: Receiver? = null
    private var everConnected = false

    private val _state = MutableStateFlow(
        LinkState(peerConfigured = peerPkgName.isNotEmpty() && peerFingerprint.isNotEmpty())
    )
    val state: StateFlow<LinkState> = _state.asStateFlow()

    private val _incoming = MutableSharedFlow<String>(extraBufferCapacity = 64)
    /** Khung tin nhận từ đồng hồ (chuỗi UTF-8 của Message.getData()). */
    val incoming: SharedFlow<String> = _incoming.asSharedFlow()

    private val _reconnected = MutableSharedFlow<Unit>(extraBufferCapacity = 4)
    /** Phát ra khi đồng hồ kết nối lại sau khi mất kết nối: bên nghe cần gửi lại toàn bộ trạng thái. */
    val reconnected: SharedFlow<Unit> = _reconnected.asSharedFlow()

    private val _samples = MutableSharedFlow<SendSample>(extraBufferCapacity = 256)
    /** Mẫu độ trễ của từng khung đã gửi. */
    val samples: SharedFlow<SendSample> = _samples.asSharedFlow()

    // ---- Hàng đợi gửi: mỗi lúc một khung, khung sau chờ SendCallback của khung trước ----

    private class Pending(val frame: String, val type: String, val queuedAt: Long, val wallTime: Long) {
        var sentAt = 0L
        var bytes = 0
    }

    private val queue = ArrayDeque<Pending>()
    private var inFlight: Pending? = null
    private var sendToken = 0L

    // ---- Tự kết nối lại ----

    private var monitorOn = false
    private val monitorTick = object : Runnable {
        override fun run() {
            if (!monitorOn) return
            if (_state.value.permission == PermissionState.GRANTED) findDevice()
            main.postDelayed(this, MONITOR_INTERVAL_MS)
        }
    }

    private fun auth(): AuthClient {
        authClient?.let { return it }
        val created: AuthClient = HiWear.getAuthClient(appContext)
        authClient = created
        return created
    }

    private fun devices(): DeviceClient {
        deviceClient?.let { return it }
        val created: DeviceClient = HiWear.getDeviceClient(appContext)
        deviceClient = created
        return created
    }

    private fun p2p(): P2pClient {
        p2pClient?.let { return it }
        val created: P2pClient = HiWear.getP2pClient(appContext)
        // Tên gói và vân tay chứng chỉ ký của ứng dụng đồng hồ: bắt buộc trước khi ping, gửi, nhận.
        created.setPeerPkgName(peerPkgName)
        created.setPeerFingerPrint(peerFingerprint)
        p2pClient = created
        return created
    }

    private fun post(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post { block() }
    }

    private fun update(transform: (LinkState) -> LinkState) {
        _state.value = transform(_state.value)
    }

    private fun fail(what: String, e: Exception?) {
        val detail = e?.message ?: e?.javaClass?.simpleName ?: "lỗi không rõ"
        Log.w(TAG, "$what: $detail", e)
        post { update { it.copy(lastError = "$what: $detail") } }
    }

    private inline fun guarded(what: String, block: () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            fail(what, e)
        }
    }

    fun clearError() {
        post { update { it.copy(lastError = null) } }
    }

    // ---- Huawei Health ----

    /** Kiểm tra Huawei Health đã cài chưa. Cần khai báo <queries> trong AndroidManifest (Android 11+). */
    fun refreshHealthInstalled(): Boolean {
        val installed = try {
            @Suppress("DEPRECATION")
            appContext.packageManager.getPackageInfo(HEALTH_PACKAGE, 0)
            true
        } catch (e: PackageManager.NameNotFoundException) {
            false
        }
        post { update { it.copy(healthInstalled = installed) } }
        return installed
    }

    // ---- Quyền Wear Engine ----

    fun checkPermission() {
        guarded("Kiểm tra quyền Wear Engine") {
            auth().checkPermissions(arrayOf<Permission>(Permission.DEVICE_MANAGER))
                .addOnSuccessListener(OnSuccessListener { permissions: Array<Boolean?>? ->
                    var granted = permissions != null && permissions.isNotEmpty()
                    if (permissions != null) {
                        for (p in permissions) if (p != true) granted = false
                    }
                    post {
                        update { it.copy(permission = if (granted) PermissionState.GRANTED else PermissionState.DENIED) }
                        if (granted) findDevice()
                    }
                })
                .addOnFailureListener(OnFailureListener { e: Exception? ->
                    fail("Kiểm tra quyền Wear Engine", e)
                })
        }
    }

    /** Mở màn hình cấp quyền của Huawei Health. */
    fun requestPermission() {
        guarded("Xin quyền Wear Engine") {
            auth().requestPermission(object : AuthCallback {
                override fun onOk(permissions: Array<Permission?>?) {
                    post {
                        update { it.copy(permission = PermissionState.GRANTED, lastError = null) }
                        findDevice()
                    }
                }

                override fun onCancel() {
                    post {
                        update {
                            it.copy(permission = PermissionState.DENIED, lastError = "Người dùng chưa cấp quyền Wear Engine")
                        }
                    }
                }
            }, Permission.DEVICE_MANAGER)
        }
    }

    // ---- Thiết bị ----

    /** Lấy danh sách đồng hồ đã ghép trong Huawei Health và chọn chiếc đang kết nối. */
    fun findDevice() {
        guarded("Tìm đồng hồ") {
            devices().bondedDevices
                .addOnSuccessListener(OnSuccessListener { deviceList: MutableList<Device?>? ->
                    post { onDevices(deviceList) }
                })
                .addOnFailureListener(OnFailureListener { e: Exception? ->
                    fail("Tìm đồng hồ", e)
                })
        }
    }

    private fun onDevices(list: List<Device?>?) {
        val all = ArrayList<Device>()
        if (list != null) for (d in list) if (d != null) all.add(d)
        val previousUuid = device?.uuid
        val selected: Device? = all.firstOrNull { it.isConnected == true }
            ?: all.firstOrNull { previousUuid != null && it.uuid == previousUuid }
            ?: all.firstOrNull()

        val wasConnected = _state.value.connected
        val nowConnected = selected != null && selected.isConnected == true
        val changed = selected?.uuid != previousUuid
        val name: String? = selected?.name
        device = selected
        update {
            it.copy(
                deviceName = name,
                connected = nowConnected,
                receiverRegistered = if (nowConnected && !changed) it.receiverRegistered else false,
                lastError = if (all.isEmpty()) "Huawei Health chưa ghép đồng hồ nào" else it.lastError
            )
        }
        if (nowConnected) {
            if (!_state.value.receiverRegistered) registerReceiver()
            if (!wasConnected && everConnected) _reconnected.tryEmit(Unit)
            everConnected = true
        } else if (wasConnected) {
            failQueued(RESULT_NO_DEVICE)
        }
    }

    private fun connectedDevice(): Device? = if (_state.value.connected) device else null

    /** Bật/tắt việc dò lại đồng hồ theo chu kỳ để tự đăng ký lại bộ nhận khi kết nối trở lại. */
    fun setAutoReconnect(enabled: Boolean) {
        post {
            if (enabled == monitorOn) return@post
            monitorOn = enabled
            main.removeCallbacks(monitorTick)
            if (enabled) main.postDelayed(monitorTick, MONITOR_INTERVAL_MS)
        }
    }

    // ---- Ping ----

    fun ping() {
        val d = connectedDevice()
        if (d == null) {
            update { it.copy(lastError = "Chưa có đồng hồ đang kết nối") }
            return
        }
        guarded("Ping") {
            val t0 = SystemClock.elapsedRealtime()
            p2p().ping(d) { result ->
                val elapsed = SystemClock.elapsedRealtime() - t0
                post { update { it.copy(lastPingCode = result, lastPingMs = elapsed) } }
            }.addOnSuccessListener { aVoid: Void? ->
                Log.d(TAG, "Ping: đã gửi yêu cầu")
            }.addOnFailureListener { e: Exception? ->
                fail("Ping", e)
            }
        }
    }

    // ---- Nhận ----

    /** Đăng ký nhận tin từ đồng hồ đang kết nối. Gọi lại sau mỗi lần kết nối lại. */
    fun registerReceiver() {
        val d = connectedDevice() ?: return
        guarded("Đăng ký nhận tin") {
            val client = p2p()
            val old = receiver
            if (old != null) {
                try {
                    client.unregisterReceiver(old)
                } catch (e: Exception) {
                    Log.w(TAG, "Hủy bộ nhận cũ lỗi: ${e.message}")
                }
            }
            val created = object : Receiver {
                override fun onReceiveMessage(message: Message?) {
                    val data = message?.data ?: return
                    _incoming.tryEmit(String(data, Charsets.UTF_8))
                }
            }
            receiver = created
            client.registerReceiver(d, created)
                .addOnSuccessListener { aVoid: Void? ->
                    post { update { it.copy(receiverRegistered = true) } }
                }
                .addOnFailureListener { e: Exception? ->
                    fail("Đăng ký nhận tin", e)
                }
        }
    }

    // ---- Gửi ----

    /**
     * Xếp một khung vào hàng đợi gửi. Gọi trên luồng chính.
     * Kết quả từng khung phát qua [samples] và cộng vào [SendStats].
     */
    fun send(frame: String, type: String) {
        post {
            val p = Pending(frame, type, SystemClock.elapsedRealtime(), System.currentTimeMillis())
            p.bytes = frame.toByteArray(Charsets.UTF_8).size
            if (queue.size >= MAX_QUEUE) {
                record(p, RESULT_QUEUE_FULL, 0)
                return@post
            }
            queue.addLast(p)
            pump()
        }
    }

    /** Số khung đang chờ gửi (kể cả khung đang gửi). */
    fun pendingCount(): Int = queue.size + (if (inFlight != null) 1 else 0)

    private fun pump() {
        while (inFlight == null) {
            val p = queue.removeFirstOrNull() ?: return
            val d = connectedDevice()
            if (d == null) {
                record(p, RESULT_NO_DEVICE, 0)
                continue
            }
            val token = ++sendToken
            inFlight = p
            p.sentAt = SystemClock.elapsedRealtime()
            try {
                val builder = Message.Builder()
                builder.setPayload(p.frame.toByteArray(Charsets.UTF_8))
                val message = builder.build()
                val callback = object : SendCallback {
                    override fun onSendResult(resultCode: Int) {
                        post { complete(token, resultCode) }
                    }

                    override fun onSendProgress(progress: Long) {
                        // Không dùng cho bản tin ngắn.
                    }
                }
                p2p().send(d, message, callback)
                    .addOnSuccessListener { aVoid: Void? ->
                        // Tác vụ được nhận; kết quả gửi đến qua SendCallback.onSendResult.
                    }
                    .addOnFailureListener { e: Exception? ->
                        Log.w(TAG, "Gửi khung lỗi: ${e?.message}")
                        post { complete(token, RESULT_TASK_FAILED) }
                    }
                main.postDelayed({ complete(token, RESULT_TIMEOUT) }, SEND_TIMEOUT_MS)
            } catch (e: Exception) {
                fail("Gửi khung", e)
                complete(token, RESULT_TASK_FAILED)
            }
        }
    }

    private fun complete(token: Long, resultCode: Int) {
        val p = inFlight ?: return
        if (token != sendToken) return // kết quả đến muộn của một khung đã hết thời gian chờ
        inFlight = null
        record(p, resultCode, SystemClock.elapsedRealtime() - p.sentAt)
        pump()
    }

    private fun failQueued(resultCode: Int) {
        while (true) {
            val p = queue.removeFirstOrNull() ?: break
            record(p, resultCode, 0)
        }
    }

    private fun record(p: Pending, resultCode: Int, latencyMs: Long) {
        val queueMs = if (p.sentAt > 0) p.sentAt - p.queuedAt else SystemClock.elapsedRealtime() - p.queuedAt
        val sample = SendSample(
            wallTimeMs = p.wallTime,
            type = p.type,
            bytes = p.bytes,
            queueMs = queueMs,
            latencyMs = latencyMs,
            resultCode = resultCode,
            ok = resultCode == RESULT_SEND_OK
        )
        stats.add(sample)
        _samples.tryEmit(sample)
    }

    fun close() {
        post {
            monitorOn = false
            main.removeCallbacksAndMessages(null)
            val old = receiver
            val client = p2pClient
            if (old != null && client != null) {
                try {
                    client.unregisterReceiver(old)
                } catch (e: Exception) {
                    Log.w(TAG, "Hủy bộ nhận lỗi: ${e.message}")
                }
            }
            receiver = null
        }
    }

    companion object {
        private const val TAG = "WearEngineLink"
        const val HEALTH_PACKAGE = "com.huawei.health"

        /** Mã SendCallback.onSendResult khi gửi thành công (nguồn cộng đồng, docs/research/01 mục 5; 206 = thất bại). */
        const val RESULT_SEND_OK = 207

        /** Mã PingCallback.onPingResult (nguồn cộng đồng): 200 chưa cài, 201 đã cài chưa mở, 202 đang chạy. */
        const val PING_NOT_INSTALLED = 200
        const val PING_NOT_RUNNING = 201
        const val PING_RUNNING = 202

        // Mã nội bộ của ứng dụng (không phải mã của Wear Engine).
        const val RESULT_QUEUE_FULL = -1
        const val RESULT_NO_DEVICE = -2
        const val RESULT_TASK_FAILED = -3
        const val RESULT_TIMEOUT = -4

        private const val MAX_QUEUE = 128
        private const val SEND_TIMEOUT_MS = 8000L
        private const val MONITOR_INTERVAL_MS = 5000L
    }
}
