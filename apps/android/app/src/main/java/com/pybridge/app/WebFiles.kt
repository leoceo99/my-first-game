package com.pybridge.app

import android.content.Context
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.IOException

/**
 * 앱 안에 넣어 둔 assets/web 폴더의 파일을 https://appassets.androidplatform.net/… 주소로 건네줘요.
 * (file:// 로 열면 워커·모듈·wasm 이 막혀서, 진짜 웹 서버처럼 대답해 줘요)
 */
class WebFiles(private val context: Context) : WebViewAssetLoader.PathHandler {

    override fun handle(path: String): WebResourceResponse {
        val clean = path.ifEmpty { "index.html" }
        if (clean.split('/').any { it == ".." }) return notFound(clean)
        return try {
            val stream = context.assets.open("web/$clean")
            val type = mimeType(clean)
            val charset = if (type.startsWith("text/") || type.endsWith("json") || type.endsWith("javascript")) "utf-8" else null
            WebResourceResponse(type, charset, stream).apply {
                responseHeaders = mapOf("Cache-Control" to "no-cache", "Access-Control-Allow-Origin" to "*")
            }
        } catch (e: IOException) {
            notFound(clean)
        }
    }

    private fun notFound(path: String) = WebResourceResponse(
        "text/plain", "utf-8", 404, "Not Found", emptyMap(),
        ByteArrayInputStream("없는 파일이에요: $path".toByteArray()),
    )

    companion object {
        fun mimeType(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "json", "webmanifest" -> "application/json"
            "wasm" -> "application/wasm"
            "py", "txt", "c", "h", "cpp", "hpp" -> "text/plain"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "gif" -> "image/gif"
            "webp" -> "image/webp"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            "ogg" -> "audio/ogg"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "zip", "whl" -> "application/zip"
            "tar" -> "application/x-tar"
            else -> "application/octet-stream"
        }
    }
}
