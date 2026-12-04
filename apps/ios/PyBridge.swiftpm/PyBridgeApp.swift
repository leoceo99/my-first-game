import SwiftUI

// 앱의 시작점. 화면 전체를 웹 엔진 화면(WebAppView)으로 채워요.
// 안전 영역(노치·홈 막대)은 웹 쪽 CSS(env(safe-area-inset-*))가 알아서 비켜 가요.
@main
struct PyBridgeApp: App {
    var body: some Scene {
        WindowGroup {
            WebAppView()
                .ignoresSafeArea()
                .background(Color(red: 0xe9 / 255, green: 0xee / 255, blue: 0xf3 / 255))
        }
    }
}
