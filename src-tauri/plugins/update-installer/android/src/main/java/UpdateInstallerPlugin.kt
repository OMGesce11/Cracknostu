package app.cracknostu.updater

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import app.tauri.plugin.JSObject
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class OpenApkArgs { lateinit var path: String }

// Ayrı sınıf: Tauri'nin genel FileProvider manifest girdisiyle birleşmez.
class UpdateFileProvider : FileProvider()

@TauriPlugin
class UpdateInstallerPlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun openApk(invoke: Invoke) {
        try {
            val args = invoke.parseArgs(OpenApkArgs::class.java)
            val root = File(activity.cacheDir, "updates").canonicalFile
            val file = File(args.path).canonicalFile
            require(file.path.startsWith(root.path + File.separator) && file.isFile &&
                Regex("Cracknostu-\\d+\\.\\d+\\.\\d+(?:-[A-Za-z0-9.-]+)?-universal\\.apk").matches(file.name)) {
                "Yalnız doğrulanmış güncelleme APK'sı açılabilir"
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
                val permission = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.packageName))
                activity.startActivity(permission)
                invoke.resolve(JSObject().apply { put("status", "permission-required") })
                return
            }
            val uri = FileProvider.getUriForFile(activity,
                activity.packageName + ".cracknostu.updates", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                clipData = ClipData.newRawUri("Cracknostu güncellemesi", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            invoke.resolve(JSObject().apply { put("status", "installer") })
        } catch (error: Exception) {
            invoke.reject(error.message ?: "Android yükleyicisi açılamadı")
        }
    }
}
