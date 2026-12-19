package vn.fitmap.navigation

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import vn.fitmap.navigation.poc.PocScreen
import vn.fitmap.navigation.poc.PocViewModel
import vn.fitmap.navigation.ui.FitMapTheme

class MainActivity : ComponentActivity() {

    private val viewModel: PocViewModel by viewModels()

    /** true khi người dùng bấm "Gửi tọa độ GPS liên tục" lúc chưa có quyền vị trí. */
    private var startStreamAfterGrant = false

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
            viewModel.refresh()
            val locationGranted = result[Manifest.permission.ACCESS_FINE_LOCATION] == true
            if (startStreamAfterGrant && locationGranted) viewModel.startStream()
            startStreamAfterGrant = false
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            FitMapTheme {
                PocScreen(
                    viewModel = viewModel,
                    onRequestRuntimePermissions = { requestRuntimePermissions() },
                    onStartStream = { startStream() }
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.refresh()
    }

    /**
     * Xin quyền vị trí chính xác (kèm vị trí gần đúng, bắt buộc từ Android 12) và quyền thông báo (Android 13+).
     * Không xin ACCESS_BACKGROUND_LOCATION: vị trí khi tắt màn hình do dịch vụ tiền cảnh kiểu location đảm nhận.
     * Wear Engine đi qua Huawei Health nên không xin quyền Bluetooth (hai dự án tham chiếu cũng không khai báo).
     */
    private fun requestRuntimePermissions() {
        val permissions = ArrayList<String>()
        permissions.add(Manifest.permission.ACCESS_FINE_LOCATION)
        permissions.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        permissionLauncher.launch(permissions.toTypedArray())
    }

    private fun startStream() {
        if (!viewModel.startStream()) {
            startStreamAfterGrant = true
            requestRuntimePermissions()
        }
    }
}
