package com.coverstudio.offline

import android.Manifest
import android.annotation.TargetApi
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.io.FileOutputStream

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingLegacyBytes: ByteArray? = null

    private val filePickerRequest = 4102
    private val createDocumentRequest = 4103

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setupEdgeToEdgeWindow()
        val initialDark = resolveInitialDarkTheme()
        applySystemBarTheme(isDark = initialDark)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(backgroundColorForTheme(initialDark))
        }
        setContentView(webView)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.databaseEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowContentAccess = true
        webView.settings.javaScriptCanOpenWindowsAutomatically = false
        webView.settings.setSupportMultipleWindows(false)
        webView.addJavascriptInterface(DownloadBridge(), "AndroidDownload")
        webView.addJavascriptInterface(ThemeBridge(), "AndroidTheme")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != "appassets.androidplatform.net"
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback

                val (primaryType, extraMimeTypes) = resolvePickerMimeTypes(params?.acceptTypes)
                val allowMultiple = params?.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = primaryType
                    if (!extraMimeTypes.isNullOrEmpty()) {
                        putExtra(Intent.EXTRA_MIME_TYPES, extraMimeTypes)
                    }
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
                }

                return try {
                    startActivityForResult(intent, filePickerRequest)
                    true
                } catch (_: ActivityNotFoundException) {
                    filePathCallback?.onReceiveValue(null)
                    filePathCallback = null
                    showToast("Не найден системный файловый менеджер")
                    false
                }
            }
        }
        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val systemDark = isSystemDarkConfiguration(newConfig)
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        val savedMode = prefs.getString(KEY_THEME_MODE, MODE_SYSTEM) ?: MODE_SYSTEM
        if (savedMode == MODE_SYSTEM) {
            applySystemBarTheme(isDark = systemDark)
        }
        if (::webView.isInitialized) {
            val js = "window.__csOnSystemThemeChange && window.__csOnSystemThemeChange($systemDark);"
            webView.post { webView.evaluateJavascript(js, null) }
        }
    }

    override fun onDestroy() {
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        pendingLegacyBytes = null
        super.onDestroy()
    }

    private fun resolvePickerMimeTypes(acceptTypes: Array<String>?): Pair<String, Array<String>?> {
        val tokens = acceptTypes
            ?.flatMap { it.split(',') }
            ?.map { it.trim().lowercase() }
            ?.filter { it.isNotEmpty() }
            .orEmpty()

        if (tokens.isEmpty() || tokens.contains("*/*")) {
            return "*/*" to null
        }

        val mimeTypes = LinkedHashSet<String>()
        var hasWildcardImage = false
        var hasFontRequest = false
        var hasUnmappedExtension = false

        for (token in tokens) {
            when {
                token == "image/*" -> {
                    hasWildcardImage = true
                    mimeTypes.add("image/*")
                }
                token.startsWith("image/") -> {
                    mimeTypes.add(token)
                }
                token in FONT_EXTENSIONS || token.startsWith("font/") -> {
                    // Android document providers often report font files as application/octet-stream
                    // or omit woff/woff2 mappings, so filtering strictly hides valid font files.
                    hasFontRequest = true
                }
                token == ".json" || token == "application/json" || token == "text/json" -> {
                    mimeTypes.add("application/json")
                    mimeTypes.add("text/json")
                    mimeTypes.add("text/plain")
                    mimeTypes.add("application/octet-stream")
                }
                token.startsWith(".") -> {
                    val ext = token.removePrefix(".")
                    val mapped = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
                    if (!mapped.isNullOrBlank()) {
                        mimeTypes.add(mapped)
                    } else {
                        hasUnmappedExtension = true
                    }
                }
                token.contains("/") -> {
                    mimeTypes.add(token)
                }
                else -> {
                    hasUnmappedExtension = true
                }
            }
        }

        if (hasFontRequest || hasUnmappedExtension || mimeTypes.isEmpty()) {
            return "*/*" to null
        }

        if (mimeTypes.all { it.startsWith("image/") }) {
            return if (hasWildcardImage || mimeTypes.size == 1) {
                (if (hasWildcardImage) "image/*" else mimeTypes.first()) to null
            } else {
                "image/*" to mimeTypes.toTypedArray()
            }
        }

        return if (mimeTypes.size == 1) {
            mimeTypes.first() to null
        } else {
            "*/*" to mimeTypes.toTypedArray()
        }
    }

    private fun isSystemDarkConfiguration(config: Configuration = resources.configuration): Boolean {
        val nightMode = config.uiMode and Configuration.UI_MODE_NIGHT_MASK
        return nightMode == Configuration.UI_MODE_NIGHT_YES
    }

    private fun resolveInitialDarkTheme(): Boolean {
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        return when (prefs.getString(KEY_THEME_MODE, MODE_SYSTEM)) {
            "dark" -> true
            "light" -> false
            else -> isSystemDarkConfiguration()
        }
    }

    private fun backgroundColorForTheme(isDark: Boolean): Int =
        if (isDark) Color.rgb(11, 12, 16) else Color.rgb(244, 245, 248)

    private fun setupEdgeToEdgeWindow() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
        window.clearFlags(
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS or
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION
        )
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val params = window.attributes
            params.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = params
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }
    }

    private fun applySystemBarTheme(isDark: Boolean) {
        val barColor = backgroundColorForTheme(isDark)
        window.setBackgroundDrawable(ColorDrawable(barColor))
        window.decorView.setBackgroundColor(barColor)
        if (::webView.isInitialized) {
            webView.setBackgroundColor(barColor)
        }

        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }

        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !isDark
        controller.isAppearanceLightNavigationBars = !isDark

        @Suppress("DEPRECATION")
        var flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        if (!isDark) {
            flags = flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                flags = flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            }
        }
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = flags
    }

    inner class ThemeBridge {
        @JavascriptInterface
        fun isSystemDark(): Boolean = isSystemDarkConfiguration()

        @JavascriptInterface
        fun setThemeMode(mode: String?, isDark: Boolean) {
            val normalized = when (mode) {
                "light", "dark" -> mode
                else -> MODE_SYSTEM
            }
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_THEME_MODE, normalized)
                .putBoolean(KEY_IS_DARK, isDark)
                .apply()
            runOnUiThread { applySystemBarTheme(isDark) }
        }

        @JavascriptInterface
        fun setDark(isDark: Boolean) {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_IS_DARK, isDark)
                .apply()
            runOnUiThread { applySystemBarTheme(isDark) }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            filePickerRequest -> {
                val result = if (resultCode == RESULT_OK && data != null) {
                    val clip = data.clipData
                    if (clip != null) Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
                    else data.data?.let { arrayOf(it) }
                } else null
                filePathCallback?.onReceiveValue(result)
                filePathCallback = null
            }

            createDocumentRequest -> {
                val bytes = pendingLegacyBytes
                pendingLegacyBytes = null
                if (bytes == null) return

                val targetUri = if (resultCode == RESULT_OK) data?.data else null
                if (targetUri == null) {
                    showToast("Сохранение отменено")
                    return
                }

                try {
                    val output = contentResolver.openOutputStream(targetUri)
                        ?: throw IllegalStateException("Не удалось открыть поток записи")
                    output.use { it.write(bytes) }
                    showToast("Файл сохранён")
                } catch (e: Exception) {
                    showToast("Ошибка сохранения: ${e.message}")
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    private fun showToast(message: String) {
        runOnUiThread {
            Toast.makeText(this@MainActivity, message, Toast.LENGTH_LONG).show()
        }
    }

    @TargetApi(Build.VERSION_CODES.Q)
    private fun saveViaMediaStoreDownloads(fileName: String, mime: String, bytes: ByteArray) {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, fileName)
            put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("Не удалось создать файл")
        try {
            val output = contentResolver.openOutputStream(uri)
                ?: throw IllegalStateException("Не удалось открыть поток записи")
            output.use { it.write(bytes) }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            contentResolver.update(uri, values, null, null)
        } catch (e: Exception) {
            contentResolver.delete(uri, null, null)
            throw e
        }
        showToast("Файл сохранён в Загрузки")
    }

    private fun buildUniqueFile(directory: File, fileName: String): File {
        var candidate = File(directory, fileName)
        if (!candidate.exists()) return candidate

        val dotIndex = fileName.lastIndexOf('.')
        val hasExtension = dotIndex > 0 && dotIndex < fileName.length - 1
        val base = if (hasExtension) fileName.substring(0, dotIndex) else fileName
        val ext = if (hasExtension) fileName.substring(dotIndex) else ""

        var index = 1
        while (candidate.exists()) {
            candidate = File(directory, "$base ($index)$ext")
            index++
        }
        return candidate
    }

    @Suppress("DEPRECATION")
    private fun saveLegacyApi23To28(fileName: String, mime: String, bytes: ByteArray) {
        val hasWritePermission =
            checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED

        if (hasWritePermission) {
            val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            if (downloadsDir.exists() || downloadsDir.mkdirs()) {
                val targetFile = buildUniqueFile(downloadsDir, fileName)
                FileOutputStream(targetFile).use { it.write(bytes) }
                MediaScannerConnection.scanFile(
                    this,
                    arrayOf(targetFile.absolutePath),
                    arrayOf(mime),
                    null
                )
                showToast("Файл сохранён в Загрузки")
                return
            }
        }

        // Without WRITE_EXTERNAL_STORAGE (or if public Downloads is unavailable), use SAF ACTION_CREATE_DOCUMENT.
        runOnUiThread {
            pendingLegacyBytes = bytes
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = mime
                putExtra(Intent.EXTRA_TITLE, fileName)
            }
            try {
                startActivityForResult(intent, createDocumentRequest)
            } catch (_: ActivityNotFoundException) {
                pendingLegacyBytes = null
                try {
                    val fallbackDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    if (!fallbackDir.exists()) fallbackDir.mkdirs()
                    val fallbackFile = buildUniqueFile(fallbackDir, fileName)
                    FileOutputStream(fallbackFile).use { it.write(bytes) }
                    showToast("Файл сохранён: ${fallbackFile.name}")
                } catch (e: Exception) {
                    showToast("Ошибка сохранения: ${e.message}")
                }
            }
        }
    }

    private fun sanitizeExportFileName(raw: String, fallback: String = "CoverStudio_export"): String {
        val cleaned = raw
            .trim()
            .replace(Regex("[\\u0000-\\u001F\\u007F/\\\\?%*:|\"<>]"), "_")
            .replace(Regex("\\s+"), "_")
            .replace(Regex("_+"), "_")
            .trim('.', '_', '-', ' ')
            .replace("..", "_")
            .take(120)
        return if (cleaned.isBlank() || cleaned.all { it == '_' }) fallback else cleaned
    }

    inner class DownloadBridge {
        @JavascriptInterface
        fun saveDataUrl(fileName: String, dataUrl: String): Boolean {
            return try {
                val comma = dataUrl.indexOf(',')
                if (comma < 0) return false
                val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                if (bytes.isEmpty()) return false
                val mime = Regex("data:([^;,]+)").find(dataUrl)?.groupValues?.get(1)
                    ?: "application/octet-stream"
                val safeName = sanitizeExportFileName(fileName)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    saveViaMediaStoreDownloads(safeName, mime, bytes)
                } else {
                    saveLegacyApi23To28(safeName, mime, bytes)
                }
                true
            } catch (e: Exception) {
                showToast("Ошибка сохранения: ${e.message}")
                false
            }
        }
    }

    companion object {
        private const val PREFS_NAME = "cover_studio_native"
        private const val KEY_IS_DARK = "is_dark"
        private const val KEY_THEME_MODE = "theme_mode"
        private const val MODE_SYSTEM = "system"
        private val FONT_EXTENSIONS = setOf(".woff2", ".woff", ".ttf", ".otf")
    }
}
