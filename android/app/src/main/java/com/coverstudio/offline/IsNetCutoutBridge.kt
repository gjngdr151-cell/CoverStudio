package com.coverstudio.offline

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.Executors

/**
 * Fully local IS-Net inference bridge for the WebView cutout editor.
 * The model is copied from packaged assets to private app storage on first use.
 */
class IsNetCutoutBridge(
    private val context: Context,
    private val webView: WebView
) {
    companion object {
        private const val MODEL_ASSET = "models/isnet-general-use.fp16w.onnx"
        private const val MODEL_FILE = "isnet-general-use.fp16w.onnx"
        private const val INPUT_SIZE = 1024
        private const val MAX_DATA_URL_CHARS = 18 * 1024 * 1024
    }

    private val executor = Executors.newSingleThreadExecutor()
    private val environment: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
    @Volatile private var session: OrtSession? = null
    private val sessionLock = Any()

    @JavascriptInterface
    fun process(dataUrl: String?, requestId: String?) {
        val id = requestId?.take(80)?.takeIf { it.isNotBlank() } ?: return
        if (dataUrl.isNullOrBlank() || dataUrl.length > MAX_DATA_URL_CHARS ||
            !dataUrl.startsWith("data:image/")) {
            postResult(id, false, error = "Некорректное изображение")
            return
        }
        // JavaScript interface methods run on a WebView background thread.
        // WebView properties must only be read on the UI thread, so validate the
        // trusted local origin inside WebView.post before queuing inference.
        webView.post {
            if (webView.url?.startsWith("https://appassets.androidplatform.net/") != true) {
                postResult(id, false, error = "Локальный редактор недоступен")
                return@post
            }
            try {
                executor.execute {
                    var decoded: Bitmap? = null
                    var inputBitmap: Bitmap? = null
                    try {
                        val comma = dataUrl.indexOf(',')
                        require(comma > 0) { "Некорректные данные изображения" }
                        val bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                        decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                            ?: throw IllegalArgumentException("Не удалось прочитать изображение")
                        inputBitmap = if (decoded!!.width != INPUT_SIZE || decoded!!.height != INPUT_SIZE) {
                            Bitmap.createScaledBitmap(decoded!!, INPUT_SIZE, INPUT_SIZE, true)
                        } else decoded
                        val maskBytes = runInference(inputBitmap!!)
                        val encoded = Base64.encodeToString(maskBytes, Base64.NO_WRAP)
                        postResult(id, true, mask = encoded)
                    } catch (error: Throwable) {
                        android.util.Log.e("IsNetCutoutBridge", "Local inference failed", error)
                        postResult(id, false, error = error.message ?: error.javaClass.simpleName)
                    } finally {
                        if (inputBitmap != null && inputBitmap !== decoded) inputBitmap?.recycle()
                        decoded?.recycle()
                    }
                }
            } catch (error: Throwable) {
                android.util.Log.e("IsNetCutoutBridge", "Could not queue local inference", error)
                postResult(id, false, error = error.message ?: "Не удалось запустить локальную обработку")
            }
        }
    }

    private fun getSession(): OrtSession {
        session?.let { return it }
        synchronized(sessionLock) {
            session?.let { return it }
            val modelFile = File(context.filesDir, MODEL_FILE)
            if (!modelFile.isFile || modelFile.length() == 0L) {
                context.assets.open(MODEL_ASSET).use { input ->
                    FileOutputStream(modelFile).use { output -> input.copyTo(output) }
                }
            }
            val options = OrtSession.SessionOptions()
            try {
                options.setIntraOpNumThreads(4)
                options.setInterOpNumThreads(1)
                session = environment.createSession(modelFile.absolutePath, options)
            } finally {
                options.close()
            }
            return session ?: throw IllegalStateException("Не удалось загрузить модель IS-Net")
        }
    }

    private fun runInference(bitmap: Bitmap): ByteArray {
        val pixels = IntArray(INPUT_SIZE * INPUT_SIZE)
        bitmap.getPixels(pixels, 0, INPUT_SIZE, 0, 0, INPUT_SIZE, INPUT_SIZE)

        val inputBuffer: FloatBuffer = ByteBuffer
            .allocateDirect(INPUT_SIZE * INPUT_SIZE * 3 * 4)
            .order(ByteOrder.nativeOrder())
            .asFloatBuffer()
        val planeSize = INPUT_SIZE * INPUT_SIZE
        for (i in pixels.indices) {
            val color = pixels[i]
            inputBuffer.put(i, (Color.red(color) / 255f) - 0.5f)
            inputBuffer.put(planeSize + i, (Color.green(color) / 255f) - 0.5f)
            inputBuffer.put(planeSize * 2 + i, (Color.blue(color) / 255f) - 0.5f)
        }
        inputBuffer.position(0)

        val activeSession = getSession()
        val inputTensor = OnnxTensor.createTensor(
            environment,
            inputBuffer,
            longArrayOf(1, 3, INPUT_SIZE.toLong(), INPUT_SIZE.toLong())
        )
        try {
            activeSession.run(mapOf("input_image" to inputTensor), setOf("output_image")).use { result ->
                val output = result.get("output_image").orElseThrow() as OnnxTensor
                val outputBuffer = output.floatBuffer
                val values = FloatArray(planeSize)
                outputBuffer.get(values)

                var minValue = Float.POSITIVE_INFINITY
                var maxValue = Float.NEGATIVE_INFINITY
                for (value in values) {
                    if (value < minValue) minValue = value
                    if (value > maxValue) maxValue = value
                }
                val range = (maxValue - minValue).coerceAtLeast(1e-6f)
                val mask = Bitmap.createBitmap(INPUT_SIZE, INPUT_SIZE, Bitmap.Config.ARGB_8888)
                val maskPixels = IntArray(planeSize)
                for (i in values.indices) {
                    val alpha = (((values[i] - minValue) / range) * 255f)
                        .toInt().coerceIn(0, 255)
                    maskPixels[i] = Color.argb(255, alpha, alpha, alpha)
                }
                mask.setPixels(maskPixels, 0, INPUT_SIZE, 0, 0, INPUT_SIZE, INPUT_SIZE)
                val stream = ByteArrayOutputStream()
                try {
                    check(mask.compress(Bitmap.CompressFormat.PNG, 100, stream)) {
                        "Не удалось сформировать маску"
                    }
                    return stream.toByteArray()
                } finally {
                    mask.recycle()
                    stream.close()
                }
            }
        } finally {
            inputTensor.close()
        }
    }

    private fun postResult(
        requestId: String,
        success: Boolean,
        mask: String? = null,
        error: String? = null
    ) {
        val payload = JSONObject()
            .put("id", requestId)
            .put("ok", success)
            .apply {
                if (mask != null) put("mask", mask)
                if (error != null) put("error", error)
            }
            .toString()
        val quoted = JSONObject.quote(payload)
        webView.post {
            webView.evaluateJavascript(
                "window.__csIsnetResult && window.__csIsnetResult($quoted);",
                null
            )
        }
    }

    fun close() {
        executor.shutdown()
        synchronized(sessionLock) {
            try { session?.close() } catch (_: Throwable) { }
            session = null
        }
    }
}
