import SwiftUI
import UIKit
import WebKit

/// 불씨 웹 엔진을 보여 주는 화면.
/// 웹 쪽에서 window.webkit.messageHandlers.bulssi.postMessage({type, ...}) 로 기기 기능을 부탁할 수 있어요.
struct WebAppView: UIViewRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalFiles(root: LocalFiles.webRoot()), forURLScheme: LocalFiles.scheme)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        // 웹 쪽이 "앱 안에서 돌고 있다"는 걸 알 수 있게, 페이지보다 먼저 표시를 넣어 둬요
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
        let flag = "window.BULSSI_NATIVE = { platform: 'ios', version: '\(version)' };"
        config.userContentController.addUserScript(
            WKUserScript(source: flag, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.add(context.coordinator, name: "bulssi")

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsBackForwardNavigationGestures = false
        if #available(iOS 16.4, *) { web.isInspectable = true }
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        context.coordinator.webView = web
        web.load(URLRequest(url: LocalFiles.startURL))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}
}

/// 웹 화면과 기기 사이의 다리: 알림 창, 바깥 링크, 복사, 파일 저장, 진동
final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    weak var webView: WKWebView?

    // MARK: 웹 → 기기 부탁

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "copy":
            UIPasteboard.general.string = body["text"] as? String ?? ""
        case "saveFile":
            let name = (body["name"] as? String).map(Self.safeName) ?? "code.txt"
            share(name: name, text: body["text"] as? String ?? "")
        case "engine":
            // 엔진 상태를 기기 기록(콘솔)에 남겨요. 자동 시험(CI)에서 이 줄을 찾아요
            let line = "engine \(body["lang"] as? String ?? "") \(body["state"] as? String ?? "") \(body["label"] as? String ?? "")"
            NSLog("BULSSI %@", line)
            // 자동 시험(CI)이 읽을 수 있게 앱의 임시 폴더에도 적어 둬요
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("engine-status.txt")
            try? (line + "\n").write(to: file, atomically: true, encoding: .utf8)
        case "haptic":
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        default:
            break
        }
    }

    private static func safeName(_ name: String) -> String {
        let bad = CharacterSet(charactersIn: "/\\:")
        let cleaned = name.components(separatedBy: bad).joined(separator: "_")
        return cleaned.isEmpty ? "code.txt" : cleaned
    }

    /// 코드를 임시 파일로 만든 뒤 공유 창(파일에 저장, AirDrop 등)을 띄워요
    private func share(name: String, text: String) {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            try text.write(to: file, atomically: true, encoding: .utf8)
        } catch {
            return
        }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        present(sheet)
    }

    private func present(_ controller: UIViewController) {
        guard let web = webView, let top = Self.topController(from: web) else { return }
        if let pop = controller.popoverPresentationController {
            pop.sourceView = web
            pop.sourceRect = CGRect(x: web.bounds.midX, y: web.bounds.midY, width: 1, height: 1)
            pop.permittedArrowDirections = []
        }
        top.present(controller, animated: true)
    }

    private static func topController(from view: UIView) -> UIViewController? {
        var top = view.window?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }

    // MARK: 바깥 링크는 Safari 로

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == LocalFiles.scheme || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
            return decisionHandler(.allow)
        }
        if action.targetFrame?.isMainFrame ?? true {
            UIApplication.shared.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    // 메모리가 부족해서 웹 화면이 꺼지면 다시 켜요
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: LocalFiles.startURL))
    }

    // MARK: alert / confirm / prompt (파이썬 input() 대체 창 등)

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler() })
        present(alert)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler(true) })
        present(alert)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "확인", style: .default) { [weak alert] _ in
            completionHandler(alert?.textFields?.first?.text)
        })
        present(alert)
    }
}
