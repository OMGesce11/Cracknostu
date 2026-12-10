package app.cracknostu.p2p

import android.Manifest
import android.app.Activity
import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import android.system.Os
import android.system.OsConstants
import android.util.Base64
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

@InvokeArg
class BeginArgs { lateinit var owner: String; lateinit var fileName: String; var fileSize: Long = -1 }
@InvokeArg
class TokenArgs { lateinit var owner: String; lateinit var token: String }
@InvokeArg
class WriteArgs { lateinit var owner: String; lateinit var token: String; lateinit var data: String; var offset: Long = -1 }
@InvokeArg
class OwnerArgs { lateinit var owner: String }

private class Download(
    val owner: String, val name: String, val size: Long, val output: FileOutputStream,
    val uri: Uri? = null, val descriptor: ParcelFileDescriptor? = null, val partial: File? = null,
    var offset: Long = 0
)

@TauriPlugin(permissions = [Permission(alias = "legacyDownloads", strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE])])
class P2PDownloadsPlugin(private val activity: Activity) : Plugin(activity) {
    // Sıralı disk yazımı, sınırlı iş kuyruğu. Büyük/yavaş disk RAM'i büyütemez.
    private val io = ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS, ArrayBlockingQueue<Runnable>(32))
    private val downloads = HashMap<String, Download>()
    private fun work(invoke: Invoke, action: () -> JSObject) {
        try {
            io.execute {
                try { invoke.resolve(action()) }
                catch (error: Exception) { invoke.reject(error.message ?: "İndirilenler'e yazılamadı") }
            }
        } catch (_: Exception) { invoke.reject("Dosya yazıcısı meşgul veya kapalı") }
    }
    private fun requireDownload(owner: String, token: String): Download {
        val file = downloads[token] ?: error("Geçersiz dosya yetkisi")
        require(file.owner == owner) { "Dosya başka pencereye ait" }
        return file
    }
    private fun safeName(raw: String): String {
        require(raw.length <= 1024) { "Dosya adı çok uzun" }
        var name = raw.replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f\\x7f\\u202a-\\u202e\\u2066-\\u2069]"), "-").trim('.', ' ')
        if (name.isEmpty()) name = "dosya"
        val dot = name.lastIndexOf('.')
        val ext = if (dot > 0 && name.length - dot <= 17) name.substring(dot) else ""
        var stem = name.dropLast(ext.length)
        while ((stem + ext).toByteArray(Charsets.UTF_8).size > 200) stem = stem.dropLast(1)
        return stem + ext
    }
    @Command
    fun begin(invoke: Invoke) {
        if (Build.VERSION.SDK_INT <= 28 && getPermissionState("legacyDownloads") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyDownloads", invoke, "downloadsPermission")
            return
        }
        create(invoke)
    }
    @PermissionCallback
    private fun downloadsPermission(invoke: Invoke) {
        if (getPermissionState("legacyDownloads") == PermissionState.GRANTED) create(invoke)
        else invoke.reject("İndirilenler'e kayıt izni verilmedi; hiçbir dosya baytı kabul edilmedi")
    }
    @Suppress("DEPRECATION")
    private fun create(invoke: Invoke) = work(invoke) {
        val args = invoke.parseArgs(BeginArgs::class.java)
        require(args.owner.length <= 80 && args.fileSize in 0..9007199254740991L) { "Geçersiz dosya teklifi" }
        require(downloads.size < 32 && downloads.values.count { it.owner == args.owner } < 8) { "Çok fazla açık dosya" }
        val name = safeName(args.fileName)
        val token = UUID.randomUUID().toString()
        if (Build.VERSION.SDK_INT >= 29) {
            val resolver = activity.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream")
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: error("İndirilenler oluşturulamadı")
            var descriptor: ParcelFileDescriptor? = null
            try {
                descriptor = resolver.openFileDescriptor(uri, "w") ?: error("Dosya açılamadı")
                downloads[token] = Download(args.owner, name, args.fileSize, ParcelFileDescriptor.AutoCloseOutputStream(descriptor), uri, descriptor)
            } catch (error: Exception) { descriptor?.close(); resolver.delete(uri, null, null); throw error }
        } else {
            val root = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            require(root.isDirectory || root.mkdirs()) { "İndirilenler klasörü açılamadı" }
            val partial = File(root, ".cracknostu-$token.part")
            val fd = Os.open(partial.path, OsConstants.O_CREAT or OsConstants.O_EXCL or OsConstants.O_WRONLY, 384)
            try { downloads[token] = Download(args.owner, name, args.fileSize, FileOutputStream(fd), partial = partial) }
            catch (error: Exception) { Os.close(fd); partial.delete(); throw error }
        }
        JSObject().apply { put("token", token) }
    }
    @Command
    fun write(invoke: Invoke) = work(invoke) {
        val args = invoke.parseArgs(WriteArgs::class.java)
        val file = requireDownload(args.owner, args.token)
        require(args.data.length <= 87384 && args.offset == file.offset && args.data.matches(Regex("[A-Za-z0-9+/]*={0,2}"))) { "Geçersiz parça/sıra" }
        val chunk = Base64.decode(args.data, Base64.NO_WRAP)
        require(chunk.isNotEmpty() && chunk.size <= 65536 && file.offset + chunk.size <= file.size) { "Dosya boyutu aşıldı" }
        file.output.write(chunk)
        file.offset += chunk.size
        // Bu yanıt tamamlanmadan RTC alıcısı gönderene disk ACK vermez.
        JSObject().apply { put("offset", file.offset) }
    }
    @Command
    fun finish(invoke: Invoke) = work(invoke) {
        val args = invoke.parseArgs(TokenArgs::class.java)
        val file = requireDownload(args.owner, args.token)
        require(file.offset == file.size) { "Eksik dosya tamamlanamaz" }
        file.output.fd.sync()
        file.output.close()
        file.descriptor?.close()
        var name = file.name
        if (Build.VERSION.SDK_INT >= 29 && file.uri != null) {
            val resolver = activity.contentResolver
            require(resolver.update(file.uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null) == 1) { "Dosya yayınlanamadı" }
            resolver.query(file.uri, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) name = cursor.getString(0)
            }
        } else {
            val partial = file.partial ?: error("Yarım dosya bulunamadı")
            val ext = file.name.substringAfterLast('.', "").let { if (it.isEmpty()) "" else ".$it" }
            val stem = file.name.dropLast(ext.length)
            var index = 0
            while (true) {
                val target = File(partial.parentFile, if (index == 0) file.name else "$stem ($index)$ext")
                index++
                val fd = try { Os.open(target.path, OsConstants.O_CREAT or OsConstants.O_EXCL or OsConstants.O_WRONLY, 384) }
                    catch (error: android.system.ErrnoException) { if (error.errno == OsConstants.EEXIST) continue else throw error }
                try {
                    FileOutputStream(fd).use { output ->
                        partial.inputStream().use { input -> input.copyTo(output, 65536) }
                        output.fd.sync()
                    }
                    require(partial.delete()) { "Yarım dosya temizlenemedi" }
                    name = target.name
                    break
                } catch (error: Exception) { target.delete(); throw error }
            }
        }
        downloads.remove(args.token)
        JSObject().apply { put("path", "İndirilenler/$name") }
    }
    private fun discard(file: Download) {
        try { file.output.close() } catch (_: Exception) {}
        try { file.descriptor?.close() } catch (_: Exception) {}
        try { file.uri?.let { activity.contentResolver.delete(it, null, null) } } catch (_: Exception) {}
        file.partial?.delete()
    }
    @Command
    fun abort(invoke: Invoke) = work(invoke) {
        val args = invoke.parseArgs(TokenArgs::class.java)
        val file = downloads[args.token]
        if (file != null) {
            require(file.owner == args.owner) { "Dosya başka pencereye ait" }
            downloads.remove(args.token)
            discard(file)
        }
        JSObject()
    }
    @Command
    fun abortOwner(invoke: Invoke) = work(invoke) {
        val args = invoke.parseArgs(OwnerArgs::class.java)
        val owned = downloads.filterValues { it.owner == args.owner }.keys.toList()
        for (token in owned) downloads.remove(token)?.let { discard(it) }
        JSObject()
    }
    override fun onDestroy() {
        io.queue.clear()
        try { io.execute { downloads.values.forEach { discard(it) }; downloads.clear() } } catch (_: Exception) {}
        io.shutdown()
        super.onDestroy()
    }
}
