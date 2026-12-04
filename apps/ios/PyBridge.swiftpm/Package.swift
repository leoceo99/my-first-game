// swift-tools-version: 5.9

// 파이브릿지 아이패드·아이폰 앱.
// 아이패드의 Swift Playgrounds 앱에서 이 폴더(PyBridge.swiftpm)를 열면 바로 실행되고,
// 같은 곳에서 App Store Connect로 올릴 수도 있어요.
// Web 폴더는 tools/build-apps.sh 가 채워 줘요 (웹 앱 + 파이썬 엔진).

import PackageDescription
import AppleProductTypes

let package = Package(
    name: "PyBridge",
    platforms: [
        .iOS("17.0")
    ],
    products: [
        .iOSApplication(
            name: "PyBridge",
            targets: ["AppModule"],
            bundleIdentifier: "com.pybridge.app",
            teamIdentifier: "",
            displayVersion: "1.0",
            bundleVersion: "1",
            appIcon: .asset("AppIcon"),
            accentColor: .presetColor(.blue),
            supportedDeviceFamilies: [
                .pad,
                .phone
            ],
            supportedInterfaceOrientations: [
                .portrait,
                .landscapeRight,
                .landscapeLeft,
                .portraitUpsideDown(.when(deviceFamilies: [.pad]))
            ],
            appCategory: .developerTools
        )
    ],
    targets: [
        .executableTarget(
            name: "AppModule",
            path: ".",
            resources: [
                .copy("Web")
            ]
        )
    ]
)
