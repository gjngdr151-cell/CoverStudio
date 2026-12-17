package com.coverstudio.offline

import android.Manifest
import android.annotation.TargetApi
import android.app.Activity
import android.app.WallpaperColors
import android.app.WallpaperManager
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
import android.os.Handler
import android.os.Looper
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
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingLegacyBytes: ByteArray? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val aiExecutor = Executors.newSingleThreadExecutor()
    private var lastPushedPaletteJson: String? = null
    private var colorsChangedListener: WallpaperManager.OnColorsChangedListener? = null
    private var pageLoaded: Boolean = false

    private val filePickerRequest = 4102
    private val createDocumentRequest = 4103

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setupEdgeToEdgeWindow()
        val initialDark = resolveInitialDarkTheme()
        applySystemBarTheme(isDark = initialDark)
        lastPushedPaletteJson = readMonetPaletteJson()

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
        webView.addJavascriptInterface(AiBridge(), "AndroidAI")
        webView.addJavascriptInterface(ThemeBridge(), "AndroidTheme")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != "appassets.androidplatform.net"

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pageLoaded = true
                pushSystemPaletteIfChanged(force = false)
            }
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

    override fun onStart() {
        super.onStart()
        registerWallpaperColorsListener()
    }

    override fun onStop() {
        unregisterWallpaperColorsListener()
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        syncAllSystemThemeState()
        requestHighRefreshRate()
    }

    /**
     * Requests the highest refresh mode available at the current display resolution.
     * Android and the device's refresh-rate policy remain free to choose a lower rate.
     */
    @Suppress("DEPRECATION")
    private fun requestHighRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        try {
            val display = windowManager.defaultDisplay ?: return
            val currentMode = display.mode
            val targetMode = display.supportedModes
                .filter {
                    it.physicalWidth == currentMode.physicalWidth &&
                    it.physicalHeight == currentMode.physicalHeight
                }
                .maxByOrNull { it.refreshRate }
                ?: return
            if (targetMode.refreshRate < 75f) return

            val params = window.attributes
            if (params.preferredDisplayModeId != targetMode.modeId) {
                params.preferredDisplayModeId = targetMode.modeId
                window.attributes = params
            }
        } catch (_: Throwable) {
            // Refresh-rate preference is optional; never block app startup.
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            syncAllSystemThemeState()
            requestHighRefreshRate()
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val systemDark = isSystemDarkConfiguration(newConfig)
        val effectiveDark = resolveEffectiveDarkTheme(systemDark)
        applySystemBarTheme(isDark = effectiveDark)
        if (::webView.isInitialized && pageLoaded) {
            val js = "window.__csOnSystemThemeChange && window.__csOnSystemThemeChange($systemDark);"
            webView.post { webView.evaluateJavascript(js, null) }
        }
        pushSystemPaletteIfChanged(force = true)
    }

    override fun onDestroy() {
        unregisterWallpaperColorsListener()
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

    private fun resolveEffectiveDarkTheme(systemDark: Boolean = isSystemDarkConfiguration()): Boolean {
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        return when (prefs.getString(KEY_THEME_MODE, MODE_SYSTEM)) {
            "dark" -> true
            "light" -> false
            else -> systemDark
        }
    }

    private fun resolveInitialDarkTheme(): Boolean = resolveEffectiveDarkTheme()

    private fun mixColor(a: Int, b: Int, ratioB: Float): Int {
        val t = ratioB.coerceIn(0f, 1f)
        val inv = 1f - t
        val r = (Color.red(a) * inv + Color.red(b) * t).toInt().coerceIn(0, 255)
        val g = (Color.green(a) * inv + Color.green(b) * t).toInt().coerceIn(0, 255)
        val bl = (Color.blue(a) * inv + Color.blue(b) * t).toInt().coerceIn(0, 255)
        return Color.rgb(r, g, bl)
    }

    private fun colorToHex(colorInt: Int): String =
        String.format("#%06x", 0xFFFFFF and colorInt)

    private fun readSystemColorHex(resId: Int): String? {
        return try {
            val c = resources.getColor(resId, theme)
            colorToHex(c)
        } catch (_: Throwable) {
            null
        }
    }

    @TargetApi(Build.VERSION_CODES.S)
    private fun readMonetBackgroundColor(isDark: Boolean): Int {
        return try {
            if (isDark) {
                val n900 = resources.getColor(android.R.color.system_neutral1_900, theme)
                mixColor(n900, Color.BLACK, 0.45f)
            } else {
                resources.getColor(android.R.color.system_neutral1_50, theme)
            }
        } catch (_: Throwable) {
            if (isDark) Color.rgb(11, 12, 16) else Color.rgb(244, 245, 248)
        }
    }

    private fun readMonetPaletteJson(): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return ""
        }
        return readMonetPaletteJsonApi31()
    }

    @TargetApi(Build.VERSION_CODES.S)
    private fun readMonetPaletteJsonApi31(): String {
        return try {
            val accent1 = JSONObject().apply {
                readSystemColorHex(android.R.color.system_accent1_0)?.let { put("0", it) }
                readSystemColorHex(android.R.color.system_accent1_10)?.let { put("10", it) }
                readSystemColorHex(android.R.color.system_accent1_50)?.let { put("50", it) }
                readSystemColorHex(android.R.color.system_accent1_100)?.let { put("100", it) }
                readSystemColorHex(android.R.color.system_accent1_200)?.let { put("200", it) }
                readSystemColorHex(android.R.color.system_accent1_300)?.let { put("300", it) }
                readSystemColorHex(android.R.color.system_accent1_400)?.let { put("400", it) }
                readSystemColorHex(android.R.color.system_accent1_500)?.let { put("500", it) }
                readSystemColorHex(android.R.color.system_accent1_600)?.let { put("600", it) }
                readSystemColorHex(android.R.color.system_accent1_700)?.let { put("700", it) }
                readSystemColorHex(android.R.color.system_accent1_800)?.let { put("800", it) }
                readSystemColorHex(android.R.color.system_accent1_900)?.let { put("900", it) }
                readSystemColorHex(android.R.color.system_accent1_1000)?.let { put("1000", it) }
            }
            val accent2 = JSONObject().apply {
                readSystemColorHex(android.R.color.system_accent2_0)?.let { put("0", it) }
                readSystemColorHex(android.R.color.system_accent2_10)?.let { put("10", it) }
                readSystemColorHex(android.R.color.system_accent2_50)?.let { put("50", it) }
                readSystemColorHex(android.R.color.system_accent2_100)?.let { put("100", it) }
                readSystemColorHex(android.R.color.system_accent2_200)?.let { put("200", it) }
                readSystemColorHex(android.R.color.system_accent2_300)?.let { put("300", it) }
                readSystemColorHex(android.R.color.system_accent2_400)?.let { put("400", it) }
                readSystemColorHex(android.R.color.system_accent2_500)?.let { put("500", it) }
                readSystemColorHex(android.R.color.system_accent2_600)?.let { put("600", it) }
                readSystemColorHex(android.R.color.system_accent2_700)?.let { put("700", it) }
                readSystemColorHex(android.R.color.system_accent2_800)?.let { put("800", it) }
                readSystemColorHex(android.R.color.system_accent2_900)?.let { put("900", it) }
                readSystemColorHex(android.R.color.system_accent2_1000)?.let { put("1000", it) }
            }
            val accent3 = JSONObject().apply {
                readSystemColorHex(android.R.color.system_accent3_0)?.let { put("0", it) }
                readSystemColorHex(android.R.color.system_accent3_10)?.let { put("10", it) }
                readSystemColorHex(android.R.color.system_accent3_50)?.let { put("50", it) }
                readSystemColorHex(android.R.color.system_accent3_100)?.let { put("100", it) }
                readSystemColorHex(android.R.color.system_accent3_200)?.let { put("200", it) }
                readSystemColorHex(android.R.color.system_accent3_300)?.let { put("300", it) }
                readSystemColorHex(android.R.color.system_accent3_400)?.let { put("400", it) }
                readSystemColorHex(android.R.color.system_accent3_500)?.let { put("500", it) }
                readSystemColorHex(android.R.color.system_accent3_600)?.let { put("600", it) }
                readSystemColorHex(android.R.color.system_accent3_700)?.let { put("700", it) }
                readSystemColorHex(android.R.color.system_accent3_800)?.let { put("800", it) }
                readSystemColorHex(android.R.color.system_accent3_900)?.let { put("900", it) }
                readSystemColorHex(android.R.color.system_accent3_1000)?.let { put("1000", it) }
            }
            val neutral1 = JSONObject().apply {
                readSystemColorHex(android.R.color.system_neutral1_0)?.let { put("0", it) }
                readSystemColorHex(android.R.color.system_neutral1_10)?.let { put("10", it) }
                readSystemColorHex(android.R.color.system_neutral1_50)?.let { put("50", it) }
                readSystemColorHex(android.R.color.system_neutral1_100)?.let { put("100", it) }
                readSystemColorHex(android.R.color.system_neutral1_200)?.let { put("200", it) }
                readSystemColorHex(android.R.color.system_neutral1_300)?.let { put("300", it) }
                readSystemColorHex(android.R.color.system_neutral1_400)?.let { put("400", it) }
                readSystemColorHex(android.R.color.system_neutral1_500)?.let { put("500", it) }
                readSystemColorHex(android.R.color.system_neutral1_600)?.let { put("600", it) }
                readSystemColorHex(android.R.color.system_neutral1_700)?.let { put("700", it) }
                readSystemColorHex(android.R.color.system_neutral1_800)?.let { put("800", it) }
                readSystemColorHex(android.R.color.system_neutral1_900)?.let { put("900", it) }
                readSystemColorHex(android.R.color.system_neutral1_1000)?.let { put("1000", it) }
            }
            val neutral2 = JSONObject().apply {
                readSystemColorHex(android.R.color.system_neutral2_0)?.let { put("0", it) }
                readSystemColorHex(android.R.color.system_neutral2_10)?.let { put("10", it) }
                readSystemColorHex(android.R.color.system_neutral2_50)?.let { put("50", it) }
                readSystemColorHex(android.R.color.system_neutral2_100)?.let { put("100", it) }
                readSystemColorHex(android.R.color.system_neutral2_200)?.let { put("200", it) }
                readSystemColorHex(android.R.color.system_neutral2_300)?.let { put("300", it) }
                readSystemColorHex(android.R.color.system_neutral2_400)?.let { put("400", it) }
                readSystemColorHex(android.R.color.system_neutral2_500)?.let { put("500", it) }
                readSystemColorHex(android.R.color.system_neutral2_600)?.let { put("600", it) }
                readSystemColorHex(android.R.color.system_neutral2_700)?.let { put("700", it) }
                readSystemColorHex(android.R.color.system_neutral2_800)?.let { put("800", it) }
                readSystemColorHex(android.R.color.system_neutral2_900)?.let { put("900", it) }
                readSystemColorHex(android.R.color.system_neutral2_1000)?.let { put("1000", it) }
            }

            if (accent1.length() == 0 || neutral1.length() == 0) {
                return ""
            }

            JSONObject().apply {
                put("isMonet", true)
                put("source", "android-monet")
                put("sdk", Build.VERSION.SDK_INT)
                put("accent1", accent1)
                put("accent2", accent2)
                put("accent3", accent3)
                put("neutral1", neutral1)
                put("neutral2", neutral2)
            }.toString()
        } catch (_: Throwable) {
            ""
        }
    }

    private fun registerWallpaperColorsListener() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        if (colorsChangedListener != null) return
        try {
            val wm = getSystemService(WallpaperManager::class.java) ?: return
            val listener = WallpaperManager.OnColorsChangedListener { _: WallpaperColors?, _: Int ->
                syncAllSystemThemeState()
            }
            wm.addOnColorsChangedListener(listener, mainHandler)
            colorsChangedListener = listener
        } catch (_: Throwable) {
            colorsChangedListener = null
        }
    }

    private fun unregisterWallpaperColorsListener() {
        val listener = colorsChangedListener ?: return
        colorsChangedListener = null
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O_MR1) return
        try {
            val wm = getSystemService(WallpaperManager::class.java)
            wm?.removeOnColorsChangedListener(listener)
        } catch (_: Throwable) {
            // Non-fatal
        }
    }

    private fun syncAllSystemThemeState() {
        val systemDark = isSystemDarkConfiguration()
        val effectiveDark = resolveEffectiveDarkTheme(systemDark)
        applySystemBarTheme(isDark = effectiveDark)
        if (::webView.isInitialized && pageLoaded) {
            val themeJs = "window.__csOnSystemThemeChange && window.__csOnSystemThemeChange($systemDark);"
            webView.post { webView.evaluateJavascript(themeJs, null) }
        }
        pushSystemPaletteIfChanged(force = false)
    }

    private fun pushSystemPaletteIfChanged(force: Boolean) {
        if (!::webView.isInitialized || !pageLoaded) return
        val json = readMonetPaletteJson()
        if (!force && json == lastPushedPaletteJson) return
        lastPushedPaletteJson = json
        applySystemBarTheme(resolveEffectiveDarkTheme())
        val quoted = JSONObject.quote(json)
        val js = "window.__csOnSystemPaletteChange && window.__csOnSystemPaletteChange($quoted);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    private fun backgroundColorForTheme(isDark: Boolean): Int {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return readMonetBackgroundColor(isDark)
        }
        return if (isDark) Color.rgb(11, 12, 16) else Color.rgb(244, 245, 248)
    }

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

    inner class AiBridge {
        @JavascriptInterface
        fun removeBackground(dataUrl: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,64}"))) return
            aiExecutor.execute {
                var resultDataUrl = ""
                var errorMessage = ""
                var connection: HttpURLConnection? = null
                try {
                    val comma = dataUrl.indexOf(',')
                    require(comma >= 0 && dataUrl.substring(0, comma).contains("base64")) {
                        "Не удалось подготовить изображение"
                    }
                    val imageBytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                    require(imageBytes.isNotEmpty() && imageBytes.size <= 30 * 1024 * 1024) {
                        "Размер изображения превышает допустимый предел"
                    }

                    val boundary = "----CoverStudioAI" + System.nanoTime().toString()
                    connection = (URL("https://bgninja.com/api/remove").openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        doOutput = true
                        connectTimeout = 30000
                        readTimeout = 120000
                        useCaches = false
                        setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                        setRequestProperty("Accept", "image/png")
                    }
                    connection.outputStream.use { output ->
                        fun writeText(value: String) = output.write(value.toByteArray(Charsets.UTF_8))
                        writeText("--$boundary\r\n")
                        writeText("Content-Disposition: form-data; name=\"src\"\r\n\r\n")
                        writeText("cover-studio\r\n")
                        writeText("--$boundary\r\n")
                        writeText("Content-Disposition: form-data; name=\"file\"; filename=\"cover-studio.png\"\r\n")
                        writeText("Content-Type: image/png\r\n\r\n")
                        output.write(imageBytes)
                        writeText("\r\n--$boundary--\r\n")
                    }

                    val status = connection.responseCode
                    if (status != HttpURLConnection.HTTP_OK) {
                        val responseText = try {
                            (connection.errorStream ?: connection.inputStream).bufferedReader().use { it.readText() }
                        } catch (_: Throwable) { "" }
                        errorMessage = when (status) {
                            402 -> "Бесплатный лимит ИИ на сегодня исчерпан (10 обработок в сутки на IP)."
                            413 -> "Изображение превышает допустимый размер или разрешение сервиса."
                            429 -> "Сервис занят двумя одновременными запросами с этого IP. Попробуйте позже."
                            else -> try {
                                JSONObject(responseText).optString("error").takeIf { it.isNotBlank() }
                                    ?: "Сервис ИИ временно недоступен (HTTP $status)."
                            } catch (_: Throwable) {
                                "Сервис ИИ временно недоступен (HTTP $status)."
                            }
                        }
                    } else {
                        val mime = connection.contentType.orEmpty().substringBefore(';').trim()
                        require(mime == "image/png") { "Сервис вернул неподдерживаемый формат результата" }
                        val outputBytes = connection.inputStream.use { it.readBytes() }
                        require(outputBytes.isNotEmpty() && outputBytes.size <= 40 * 1024 * 1024) {
                            "Сервис вернул пустой или слишком большой результат"
                        }
                        resultDataUrl = "data:image/png;base64," + Base64.encodeToString(outputBytes, Base64.NO_WRAP)
                    }
                } catch (error: Throwable) {
                    errorMessage = error.message ?: "Не удалось связаться с сервисом ИИ"
                } finally {
                    connection?.disconnect()
                }

                val resultJson = JSONObject.quote(resultDataUrl)
                val errorJson = JSONObject.quote(errorMessage)
                val callbackJson = JSONObject.quote(callbackId)
                mainHandler.post {
                    if (::webView.isInitialized) {
                        webView.evaluateJavascript(
                            "window.__csAiBackgroundResult && window.__csAiBackgroundResult($callbackJson, $resultJson, $errorJson);",
                            null
                        )
                    }
                }
            }
        }
    }

    inner class ThemeBridge {
        @JavascriptInterface
        fun isSystemDark(): Boolean = isSystemDarkConfiguration()

        @JavascriptInterface
        fun getSystemPaletteJson(): String = readMonetPaletteJson()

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
