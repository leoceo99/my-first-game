import Foundation
import WebKit

/// 앱 안에 넣어 둔 Web 폴더의 파일을 pybridge://localhost/… 주소로 웹 화면에 건네줘요.
/// (file:// 로 열면 워커·모듈·wasm 이 막히기 때문에, 진짜 웹 서버처럼 대답해 줘요)
final class LocalFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "pybridge"
    static let startURL = URL(string: "pybridge://localhost/index.html")!

    private let root: URL

    init(root: URL) {
        self.root = root.standardizedFileURL
    }

    /// 앱 꾸러미 안의 Web 폴더 위치
    static func webRoot() -> URL {
        if let url = Bundle.main.url(forResource: "Web", withExtension: nil) { return url }
        if let url = Bundle.module.url(forResource: "Web", withExtension: nil) { return url }
        return Bundle.main.bundleURL.appendingPathComponent("Web")
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL

        // Web 폴더 밖은 절대 보여 주지 않아요
        guard file.path.hasPrefix(root.path + "/"),
              let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            let body = Data("없는 파일이에요: \(path)".utf8)
            respond(task, url: url, status: 404, type: "text/plain; charset=utf-8", data: body)
            return
        }
        respond(task, url: url, status: 200, type: Self.mimeType(file.pathExtension), data: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // 파일을 한 번에 건네주기 때문에 멈출 일이 없어요
    }

    private func respond(_ task: WKURLSchemeTask, url: URL, status: Int, type: String, data: Data) {
        let headers = [
            "Content-Type": type,
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
            "Access-Control-Allow-Origin": "*",
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            task.didFailWithError(URLError(.cannotParseResponse))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    static func mimeType(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "wasm": return "application/wasm"
        case "py", "txt", "c", "h", "cpp", "hpp": return "text/plain; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "gif": return "image/gif"
        case "webp": return "image/webp"
        case "mp3": return "audio/mpeg"
        case "wav": return "audio/wav"
        case "ogg": return "audio/ogg"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        case "ttf": return "font/ttf"
        case "zip", "whl": return "application/zip"
        case "tar": return "application/x-tar"
        default: return "application/octet-stream"
        }
    }
}
