# 파이브릿지 앱 (아이패드·아이폰·안드로이드)

파이브릿지를 **설치하는 진짜 앱**으로 만드는 폴더예요.

## 구조: 네이티브 껍데기 + 엔진

```
┌──────────── 네이티브 앱 (Swift / Kotlin) ────────────┐
│  화면 전체 = 웹 엔진 화면 (WKWebView / WebView)        │
│    └ docs/ 의 파이브릿지 + 파이썬 엔진(Pyodide)이        │
│      앱 안에 같이 들어 있어요 → 인터넷 없이 실행          │
│  기기 기능 다리: 복사, 파일 저장·공유, 진동, 알림 창       │
│  (나중에: 게임 화면, 소리, 컨트롤러, AI 열쇠 보관 …)     │
└──────────────────────────────────────────────────┘
```

- 앱 안에서 웹 화면은 `pybridge://localhost/`(iOS), `https://appassets.androidplatform.net/`(안드로이드) 주소로 열려요. 둘 다 앱 꾸러미 안의 파일을 그대로 보여 주는 가짜 주소예요.
- 웹 쪽은 `docs/js/native.js` 로 "앱 안에서 돌고 있다"는 걸 알아채요. 그러면 엔진을 앱 안의 사본에서 읽고, 서비스 워커는 켜지 않아요.
- 웹 쪽에서 기기 기능이 필요하면 `tellNative(type, data)` 를 불러요. 지금 있는 것은 `copy`, `saveFile`, `haptic` 이에요.

| 폴더 | 내용 |
|---|---|
| `ios/PyBridge.swiftpm` | 아이패드·아이폰 앱 (Swift Playgrounds 로 열어요) |
| `android` | 안드로이드 앱 (Gradle 프로젝트) |
| `../tools/build-apps.sh` | 웹 앱과 엔진을 두 앱 안에 넣고 `build/PyBridge.swiftpm.zip` 을 만들어요 |
| `../tools/make-icon-svg.py` | 아이콘 그림: 붓글씨 "파이브릿지" (East Sea Dokdo 글꼴) + 게임 「등불」의 밤하늘 색 |
| `../tools/make-icons.mjs` | 그 그림으로 앱·웹 아이콘 PNG 를 크기별로 만들어요 |
| `../.github/workflows/apps.yml` | 코드를 올릴 때마다 GitHub 이 APK 와 아이패드 꾸러미를 만들어요 |

## 아이패드에서 실행하기 (Mac 없이)

1. 아이패드에 **Swift Playgrounds** 앱을 설치해요 (App Store, 무료).
2. 아이패드 Safari 로 GitHub 저장소 → **Actions** 탭 → "앱 만들기" 중 맨 위(가장 최근) 작업 → 맨 아래 **Artifacts** 의 `PyBridge-ipad-swiftpm` 을 내려받아요. (GitHub 로그인이 필요해요)
3. 파일 앱에서 받은 zip 을 눌러 풀어요. zip 이 두 번 싸여 있을 수 있어요. 그러면 한 번 더 눌러서 `PyBridge.swiftpm` 이 나올 때까지 풀어요.
4. `PyBridge.swiftpm` 을 누르면 Swift Playgrounds 에서 열려요. ▶ 버튼을 누르면 실행돼요.
5. 앱 미리보기 위의 메뉴에서 **"앱 설치"** 를 고르면 홈 화면에 파이브릿지 아이콘이 생겨요.

## 앱스토어에 올리기 (Mac 없이)

1. [Apple Developer Program](https://developer.apple.com/programs/) 에 가입해요 (1년 129,000원 / $99).
2. Swift Playgrounds 에서 앱 설정(⚙︎)을 열어요.
   - **팀**을 고르고, **번들 ID**를 내 것으로 정해요 (예: `com.내이름.pybridge`).
   - 이름·버전도 여기서 정해요.
3. 메뉴에서 **"App Store Connect 에 업로드"** 를 눌러요.
4. [App Store Connect](https://appstoreconnect.apple.com) 에서 다음을 채워요: 스크린샷, 설명, 개인정보 처리방침 주소, 연령 등급. 그다음 **TestFlight** 으로 먼저 시험하고, 심사를 신청해요.

심사에서 신경 쓸 점:

- 파이썬 엔진이 앱 안에 들어 있어요. 그래서 "앱이 실행 코드를 내려받는다"는 문제(가이드라인 2.5.2)를 피해요. 다만 `import numpy` 같은 추가 패키지는 처음 쓸 때 인터넷에서 받아요. 교육·코딩 앱은 사용자가 쓴 코드를 실행해도 돼요. 그래도 심사 메모에 "사용자가 직접 쓴 코드를 실행하는 학습용 코딩 앱"이라고 적어 두면 좋아요.
- 첫 화면 글꼴은 Google Fonts 에서 받아요. 인터넷이 없으면 기기 기본 글꼴로 보여요 (기능에는 문제없어요).

## 안드로이드에서 실행하기

1. GitHub → **Actions** → "앱 만들기" → **Artifacts** 의 `PyBridge-android-apk` 를 내려받아 풀어요.
2. 안드로이드 기기에서 `app-debug.apk` 를 열어 설치해요. "출처를 알 수 없는 앱" 허용이 필요해요.

**Play 스토어용 파일**은 아직 없어요. 여기에는 서명된 AAB 가 필요해요 (만드는 일: `gradle bundleRelease` 와 서명 열쇠). 개발자 등록비는 1회 $25 예요. 올릴 때가 되면 GitHub 비밀값에 서명 열쇠를 넣고, 워크플로에 단계를 하나 더하면 돼요.

## 컴퓨터에서 직접 만들기

```bash
tools/build-apps.sh                       # 웹 + 엔진을 두 앱에 넣고, build/PyBridge.swiftpm.zip 만들기
cd apps/android && gradle assembleDebug   # 안드로이드 SDK 가 있어야 해요
```

`apps/ios/PyBridge.swiftpm/Web` 과 `apps/android/app/src/main/assets/web` 은 만들어지는 폴더라서 저장소에 올리지 않아요.
