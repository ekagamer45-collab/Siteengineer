package id.siteengineer.laporan_harian

import android.app.ActivityManager
import android.content.Context
import io.flutter.embedding.android.FlutterActivity
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val channelName = "id.siteengineer/device_profile"

    override fun configureFlutterEngine(flutterEngine: io.flutter.embedding.engine.FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName).setMethodCallHandler { call, result ->
            if (call.method == "getProfile") {
                val activityManager = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                val memoryInfo = ActivityManager.MemoryInfo()
                activityManager.getMemoryInfo(memoryInfo)
                val profile = mapOf(
                    "totalRamMb" to memoryInfo.totalMem / (1024 * 1024),
                    "availableRamMb" to memoryInfo.availMem / (1024 * 1024),
                    "processorCount" to Runtime.getRuntime().availableProcessors(),
                    "manufacturer" to (android.os.Build.MANUFACTURER ?: ""),
                    "brand" to (android.os.Build.BRAND ?: ""),
                    "model" to (android.os.Build.MODEL ?: ""),
                    "device" to (android.os.Build.DEVICE ?: ""),
                    "sdkInt" to android.os.Build.VERSION.SDK_INT
                )
                result.success(profile)
            } else {
                result.notImplemented()
            }
        }
    }
}
