package vn.fitmap.navigation.location

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow

/**
 * Vị trí GPS từ android.location.LocationManager (không dùng Google Play Services).
 * Bên gọi phải có quyền ACCESS_FINE_LOCATION trước khi thu thập luồng.
 */
class GpsSource(context: Context) {
    private val appContext = context.applicationContext

    /** GPS của máy đang bật hay không. */
    fun isGpsEnabled(): Boolean {
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return try {
            lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
        } catch (e: Exception) {
            false
        }
    }

    /** Lần định vị GPS gần nhất mà hệ thống còn giữ, null nếu không có hoặc chưa có quyền. */
    @SuppressLint("MissingPermission")
    fun lastKnown(): Location? {
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        return try {
            lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
        } catch (e: Exception) {
            null
        }
    }

    /** Luồng vị trí GPS, mỗi [intervalMs] một lần. Đóng luồng kèm lỗi khi thiếu quyền hoặc máy không có GPS. */
    @SuppressLint("MissingPermission")
    fun updates(intervalMs: Long): Flow<Location> = callbackFlow {
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) {
            close(IllegalStateException("Máy không có dịch vụ định vị"))
            return@callbackFlow
        }
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                trySend(location)
            }

            // Ba hàm dưới là hàm trừu tượng trước Android 11: phải ghi đè để không lỗi trên máy cũ.
            override fun onProviderEnabled(provider: String) {}

            override fun onProviderDisabled(provider: String) {}

            @Deprecated("Không còn được gọi từ Android 10")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
            }
        }
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, intervalMs, 0f, listener, Looper.getMainLooper())
        } catch (e: SecurityException) {
            close(e)
            return@callbackFlow
        } catch (e: IllegalArgumentException) {
            close(e)
            return@callbackFlow
        }
        awaitClose { lm.removeUpdates(listener) }
    }
}
