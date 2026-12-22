# 자료조사 — "오버워치 수준의 모든 게임"을 위해 (2026년 12월)

이 문서는 기획(산맥)을 다시 짜기 전에 찾아본 것과, 거기서 **무엇을 정했는지**를 적어 둔 곳이에요.
출처는 문단 끝에 달았어요. 숫자는 출처마다 조금씩 달라서, 기획에는 **넉넉한 쪽**을 썼어요.

## 1. 게임 회사는 팀을 어떻게 나누나

- 게임 제작 책들은 보통 **제작(프로듀서), 아트, 프로그래밍, 기획, 오디오, QA(시험)** 를 핵심 부서로 나눠요.
  큰 회사는 여기에 출시·운영, 데이터, 고객 대응, 재무·법무가 붙고, 큰 게임은 100명이 넘어요.
- 기획 안에서도 시스템·레벨·이야기 기획으로 다시 나뉘고, 아트도 원화·3D·애니메이션·이펙트·UI·테크아트로 나뉘어요.
- **정한 것**: 다섯 앱(기획실·개발실·아트실·사운드실·운영실) 나누기는 그대로 맞아요.
  **제작(프로듀서) 몫** — 일정, 할 일, 이정표, 자산 관리 — 은 모든 팀이 같이 쓰는 **0 시작 화면(회사 사무실)** 이 맡아요.

출처: [The Game Production Handbook — Roles on the Team](https://www.oreilly.com/library/view/the-game-production/9781449688097/chapter002.xhtml),
[UMBC Development Roles](https://userpages.cs.umbc.edu/olano/class/493-25-2/roles.md.html),
[Understanding the Roles of Game Dev Professionals](https://www.gamedeveloper.com/game-platforms/understanding-the-roles-of-game-dev-professionals),
[How AAA games are made](https://businesscloud.co.uk/news/how-aaa-games-are-made-why-studios-turn-to-external-development-partners/)

## 2. 오버워치는 속이 어떻게 생겼나 (기준을 재려고)

- 오버워치 개발자의 GDC 2017 발표: 게임 전체가 **ECS**(물체 = 부품 묶음, 동작 = 시스템) 구조이고, 손님 쪽 시스템 약 46개, 부품 종류 약 103개.
  네트워크에서 중요한 건 **움직임·무기·상태 스크립트** 세 시스템이고, 손님이 **먼저 움직여 보고(예측)** 서버와 다르면 **맞추는(보정)** 방식이에요.
  기술(능력)을 네트워크로 맞추는 이야기는 따로 발표가 있어요(2부).
- **정한 것**: 개발실 엔진의 "게임 구조"는 ECS로, 네트워크 키트는 "예측 + 보정 + 서버 판정"을 기본으로 해요.
  기획실의 능력 설계기는 "상태 스크립트"처럼 **데이터로 된 기술**을 만들고, 엔진이 그것을 네트워크로 맞춰요.

출처: [GDC Vault — Overwatch Gameplay Architecture and Netcode](https://gdcvault.com/play/1024001),
[How Overwatch Uses ECS for Gameplay and Netcode](https://glasp.co/youtube/W3aieHjyNvw),
[Overwatch developers talk about how their netcode works](https://www.destructoid.com/?p=182789),
[Game Backend Deep Dive — Overwatch](https://edgegap.com/blog/game-backend-deep-dive-overwatch-2016-netcode-architecture-rollback)

## 3. 큰 엔진은 무엇을 갖고 있나 (빠진 것이 없게)

- **언리얼 엔진 5**: 아주 많은 면을 그대로 그리는 기술(Nanite — 손으로 LOD를 안 만들어도 됨), 실시간 전역 조명(Lumen),
  큰 세계를 격자로 나눠 필요한 칸만 불러오는 **월드 파티션**, 가상 그림자, 화질 올리기(TSR), 리깅·애니메이션 도구(Control Rig), 컷신 시간 줄(Sequencer),
  절차적 소리(MetaSounds). 물리(Chaos), 이펙트(Niagara), 사람 얼굴(MetaHuman)도 있어요.
- **Godot 4.6**(2026년 1월): 새 3D 프로젝트의 기본 물리가 **Jolt**, IK가 돌아왔고, 반사 개선, 다른 앱 안에 넣어 쓰는 LibGodot.
- **정한 것**: 불씨 엔진(개발실)과 도구(아트실·기획실)의 목록을 이 둘에 맞춰 빠짐없이 적어요.
  다만 **노트북 브라우저**에서 Nanite·Lumen 같은 "사진 같은 그래픽"은 목표가 아니에요. 목표는 오버워치처럼 **스타일 있는 3D를 60 FPS로**예요.
  큰 세계 나눠 불러오기(월드 파티션 방식), 컷신 시간 줄, 절차적 소리는 불씨에도 넣어요.

출처: [Unreal Engine 5](https://www.unrealengine.com/en-US/unreal), [Unreal Engine 5 — Wikipedia](https://en.wikipedia.org/wiki/Unreal_Engine_5),
[Godot 4.6 release](https://godotengine.org/releases/4.6/), [Godot 4.6 — Phoronix](https://phoronix.com/news/godot-4.6-released),
[Godot 4.6 for CG artists](https://www.cgchannel.com/2026/01/discover-5-key-features-for-cg-artists-in-godot-4-6/)

## 4. 장르마다 꼭 필요한 기술 (특히 네트워크)

- **격투 게임 → 롤백**: 상대 입력을 기다리지 않고 **짐작해서 먼저 진행**하고, 틀리면 **되돌아가 다시 계산**해요. 60 FPS에서 한 프레임은 약 16ms라 지연에 아주 예민해요.
  라이엇의 2XKO는 롤백 + 서버 구조를 섞고, **입력 지연 3프레임**을 고정으로 둬서 되돌리는 길이를 줄여요. 롤백은 엔진이 **상태를 통째로 저장·복원**할 수 있어야 해서, 처음부터 설계해야 해요.
- **실시간 전략(RTS) → 결정론적 락스텝**: 모든 컴퓨터가 **같은 입력으로 똑같이 계산**하고 입력만 주고받아요(유닛 수천 개도 가볍게).
  CPU마다 소수점 계산이 달라질 수 있어서 **정수·고정소수점 계산**을 쓰고, 길 찾기도 같은 순서로, 틱마다 **상태 체크섬**을 보내 어긋남을 바로 잡아요.
- **배틀로얄 → 관심 영역 복제**: 언리얼은 포트나이트 배틀로얄(약 5.5km², 100명)을 위해 **Replication Graph**를 만들었어요 — 손님마다 "보내야 할 물체 목록"을 공간·관심별로 묶어 서버 계산을 줄여요.
  100명 서버 틱은 20~30Hz 정도를 흔히 쓰고, 발로란트(10명)는 128틱이에요(한 판이 CPU 코어 하나를 다 써요).
- **오픈월드 → 나눠 불러오기 + LOD**: 세계 전체를 메모리에 못 올리니 플레이어 근처만 불러오고, 멀리 있는 것은 단계별로 간단하게(LOD, 묶음 LOD).
- **MMO → 구역·샤드**: 손님은 **근처 서버**와만 이어지고, 같은 내용을 가진 **평행 세계(샤드·채널)** 로 사람을 나눠요.
- **장르별 시스템**: RPG — 경험치·레벨·대화 선택·가방(인벤토리)·성장, 생존 — 자원 모으기·제작·집 짓기, 레이싱 — 차량 물리(사실적 ↔ 쉬운 조작).
- **정한 것**: 네트워크 키트를 하나가 아니라 **네 가지 방식**(서버 판정+예측 / 롤백 / 락스텝 / 관심 영역 복제)으로 만들고, 장르 틀이 맞는 것을 골라 써요.
  엔진에 **상태 저장·복원(스냅숏)** 과 **결정론 모드(고정소수점)** 를 처음부터 넣어요. 자세한 것은 [장르 지도](genres.md).

출처: [Why rollback netcode is better for fighting games](https://compete.playstation.com/en-us/article/why-is-rollback-netcode-better-for-fighting-games),
[How 2XKO handles online play](https://2xko.riotgames.com/en-us/news/dev/how-2xko-handles-online-play/), [Netcode — Wikipedia](https://en.wikipedia.org/wiki/Netcode),
[Cross-platform RTS synchronization and floating point indeterminism](https://gamedeveloper.com/programming/cross-platform-rts-synchronization-and-floating-point-indeterminism),
[Lockstep and pathfinding](https://www.gamedev.net/forums/topic/627667-lockstep-and-pathfinding/4960850/),
[Replication Graph overview](https://www.unrealengine.com/tech-blog/replication-graph-overview-and-proper-replication-methods),
[Unreal Engine improvements for Fortnite: Battle Royale](https://www.unrealengine.com/tech-blog/unreal-engine-improvements-for-fortnite-battle-royale),
[VALORANT's 128-tick servers](https://technology.riotgames.com/node/112), [Photon BR200 sample](https://blog.photonengine.com/br200-the-battle-royale-sample-is-now-free/),
[Open world games and asset streaming](https://developers.meta.com/horizon/documentation/unity/po-assetstreaming/),
[Streaming, LOD and occlusion](https://cs418.cs.illinois.edu/website/text/nanite.html),
[Player-created online worlds with grid computing and streaming](https://www.gamedeveloper.com/game-platforms/enabling-player-created-online-worlds-with-grid-computing-and-streaming),
[Video game genres guide](https://pixune.com/blog/video-game-genres/)

## 5. 노트북 브라우저로 어디까지 되나 (2026)

| 기술 | 무엇에 쓰나 | 지금 상태 | 정한 것 |
|---|---|---|---|
| **WebGPU** | 3D 그리기, GPU 계산(파티클·군중·스키닝) | 크롬·엣지 113부터, 사파리 26, 파이어폭스 141(윈도우)·145(애플 실리콘 맥). 리눅스·인텔 맥 파이어폭스는 아직 | 3D의 기본. 안 되면 WebGL2로 낮춰 그려요 |
| **WebTransport** | 서버와 빠른 통신(UDP처럼, 순서 안 지켜도 되는 것) | 2026년 3월 사파리 26.4로 모든 주요 브라우저(Baseline). 서버는 HTTP/3 필요 | 전용 서버 연결의 기본. 안 되면 WebSocket |
| **WebRTC** | 기기끼리 바로 잇기(방 코드 대전) | 오래전부터 모두 됨 | 친구 대전(P2P), 롤백 격투 |
| **WebCodecs** | 영상·소리 압축(리플레이 영상, 녹음) | 크롬 계열 오래전부터, 다른 곳도 넓어지는 중 | 리플레이를 영상으로 내보내기, 녹음 압축 |
| **WebAssembly 스레드** (SharedArrayBuffer) | 물리·길 찾기·빌드를 여러 코어로 | 되지만 페이지에 **보안 헤더(COOP/COEP)** 가 필요 | 웹판은 헤더를 넣고, 데스크톱 판은 기본으로 |
| **WebAssembly 64비트 메모리** | 4GB 넘는 큰 세계 | 크롬·엣지·파이어폭스 됨, 사파리는 시험판 | 있으면 쓰고, 없으면 나눠 불러오기로 |
| **Pointer Lock / Gamepad** | 마우스로 시점 돌리기(FPS), 게임패드 | 됨 | 게임 시험의 기본 |
| **WebXR** | VR·AR | 크롬 계열·퀘스트 브라우저만, 사파리(맥)·파이어폭스 안 됨 | 마지막 차례(4차), 헤드셋이 있을 때 |

출처: [WebGPU is now supported in major browsers (web.dev)](https://web.dev/blog/webgpu-supported-major-browsers),
[Frontier Web APIs in 2026](https://www.utsubo.com/blog/frontier-web-apis-2026-production-ready), [WebTransport API — MDN](https://developer.mozilla.org/docs/Web/API/WebTransport_API),
[WebTransport — web features explorer](https://web-platform-dx.github.io/web-features-explorer/features/webtransport/),
[Announcing Interop 2026 (WebKit)](https://webkit.org/blog/17818/announcing-interop-2026), [Memory64 — caniuse](https://caniuse.com/wf-wasm-memory64),
[WebAssembly browser support 2026](https://reintech.io/blog/webassembly-browser-support-2026-compatibility-guide),
[WebXR — caniuse](https://caniuse.com/webxr), [WebXR Device API (W3C)](https://www.w3.org/TR/webxr), [W3C games roadmap — user input](https://w3c.github.io/web-roadmaps/games/userinput.html)

## 6. 노트북 앱으로 감싸기 (데스크톱 판)

- **Tauri** 는 OS의 웹뷰(윈도우 WebView2, 맥 WebKit, 리눅스 WebKitGTK)를 써서 가볍지만, **WebGPU가 OS마다 다르거나 꺼져 있어요**(WebView2 안정판은 플래그가 필요했고, 리눅스는 그래픽 문제가 잦아요).
- **Electron** 은 크롬을 통째로 넣어서 무겁지만, **어느 OS에서나 같은 WebGPU**가 돼요. WebGPU 때문에 Tauri에서 Electron으로 돌아간 개발자 이야기도 있어요.
- **정한 것**: 1차는 **브라우저(크롬·엣지) 웹앱**으로 노트북에서 시험해요(설치 없이, 지금 있는 GitHub Pages 그대로).
  나중의 **데스크톱 판은 크롬을 같이 넣는 방식(Electron 방식)** 으로 해요 — 큰 프로젝트를 디스크 폴더에, 노트북에서 서버판을 진짜 프로그램으로(같은 와이파이 방장), 저장 공간 한계 없이.

출처: [Tauri issue #6381 — WebGPU](https://github.com/tauri-apps/tauri/issues/6381), [Tauri — Linux graphics issues](https://v2.tauri.app/develop/debug/linux-graphics/),
[Electron vs Tauri](https://capgo.app/blog/electron-vs-tauri-capacitor/), [Hacker News discussion](https://hn-git-sveltekit-svelte.vercel.app/item/43652476),
[Unity — WebGPU vs WebGL2](https://docs.unity.com/en-us/engine/6000.6/manual/platform-specific/webgl/develop/graphics/web-graphics-apis-intro.md)

## 7. 조사로 바뀐 것 한눈에

1. 목표가 "오버워치까지"에서 **"오버워치 수준으로 모든 장르"** 로 넓어졌어요 → [장르 지도](genres.md)를 새로 만들고, 다섯 앱의 기획이 이 문서를 규모의 기준으로 삼아요.
2. 네트워크는 한 방식이 아니라 **네 방식**. 엔진에 **스냅숏(저장·복원)과 결정론 모드**가 처음부터 들어가요.
3. 큰 세계(나눠 불러오기·묶음 LOD·지형), 탈것 물리, 파괴·복셀, 군중(수만), 절차 생성, 컷신 시간 줄이 엔진·도구 목록에 들어왔어요.
4. 시험 기기는 **노트북**: 키보드·마우스가 먼저, 크롬·엣지 먼저, 데스크톱 판은 Electron 방식. 아이패드·폰은 두 번째(게임 하기, 펜 그림, 녹음).
5. 차례가 3단계에서 **4단계**로: 1차 2D 모든 장르 → 2차 3D 혼자 하는 게임 → 3차 온라인 대전 → 4차 큰 세계(100명, 오픈월드, 공유 세계, VR).

## 8. 사용자와 비슷한 프로그램 (아이디어안을 위해)

### 누가 혼자 게임을 만드나
- GDC 조사에서 **혼자 만드는 개발자**는 2024년 18% → 2025년 21%로 늘었어요(조사마다 숫자가 많이 달라서, 출처가 분명한 이 숫자를 써요).
- 스팀에는 2025년 한 해에 약 2만 개의 게임이 나왔고 거의 다 인디 게임이에요. 혼자 만든 게임이 1억 달러 넘게 번 경우(Schedule I, 2025)도 있어요.
- **정한 것**: 주 사용자는 "혼자 게임을 만드는 사람". 그 옆에 코드를 처음 배우는 사람, 한 분야만 잘하는 사람, 게임 회사에 가고 싶은 사람.

출처: [Indie developer market analysis 2026](https://fungies.io/indie-developer-market-analysis-2026-2/),
[Indie games accounted for 25% of Steam's revenue in 2025](https://www.notebookcheck.net/Indie-games-accounted-for-25-of-Steam-s-revenue-in-2025.1189429.0.html),
[Indie gaming statistics 2026](https://levvvel.com/statistics/indie-gaming/)

### 비슷한 프로그램과 불씨의 자리
| 종류 | 예 | 잘하는 것 | 불씨와 다른 점 |
|---|---|---|---|
| 큰 엔진 | Unity, Unreal, Godot | 3D·온라인까지 다 되는 엔진 | 엔진만이에요. 그림·소리·서버·운영은 다른 프로그램과 서비스. 설치하고 배우기 어려워요 |
| 브라우저 게임 만들기 | GDevelop, Construct 3 | 설치 없이 코드 없이(이벤트 블록) 2D, 요즘은 3D 편집도 조금 | 2D 중심, 큰 온라인 게임·그림·소리 만들기는 없어요 |
| 브라우저 3D 편집기 | PlayCanvas | 브라우저에서 3D 장면 편집, 같이 편집, 한 번에 공개 | 팀을 위한 3D 장면 도구. 기획·그림·소리·운영은 없어요 |
| 게임 플랫폼 안의 만들기 | Roblox Studio, 포트나이트 UEFN | 서버·플레이어가 이미 있어요 | 그 플랫폼 안에서만. 내 게임을 따로 내보낼 수 없어요 |
| 분야별 도구 | Blender(3D), Aseprite·Krita(그림), Audacity·FMOD(소리), Trello(할 일) | 각 분야에서 깊어요 | 하나씩 따로 배우고 파일을 옮겨야 해요 |

- **정한 것**: 불씨의 자리는 "**게임 회사 다섯 팀을 한 묶음으로, 처음 배우는 사람부터 큰 게임까지, 노트북 브라우저에서**". 분야별 도구와 겨루기보다, 그 도구에서 만든 파일을 잘 **가져오는** 쪽으로 해요.

출처: [GDevelop features](https://gdevelop.io/features), [Construct vs GDevelop 2026](https://app.cinevva.com/guides/construct-vs-gdevelop),
[Best web game engines for 2026](https://app.cinevva.com/guides/web-game-engines-comparison), [Phaser vs PlayCanvas vs Babylon.js 2026](https://tech-insider.org/phaser-vs-playcanvas-vs-babylonjs-2026/)

---

# 나무를 위한 조사 (두 번째 조사)

나무 단계는 **화면·숫자·기술**을 정하는 단계예요. 그래서 이번 조사는 앱마다 "비슷한 도구는 어떻게 하나", "브라우저에서 되나", "출시할 때 지킬 규칙은 무엇인가"를 찾았어요.
각 절 끝의 **그래서 이렇게 정해요**가 나무 파일에 그대로 들어가요.

## 9. 기획실(A) — 비슷한 도구는 어떻게 하나

| 하는 일 | 비슷한 도구 | 배운 것 |
|---|---|---|
| 데이터 표 (A2) | CastleDB | 겉은 스프레드시트인데 **표마다 칸 종류(모델)가 정해져** 있어서 틀린 값을 막아요. 다른 표의 줄을 **바로 고르는 참조 칸**. 모델과 값이 **읽기 쉬운 JSON 파일 하나**에 |
| 2D 지도 (A5) | LDtk | 숫자 칸(IntGrid)을 칠하면 **규칙으로 타일이 자동으로** 깔려요(자동 층). 규칙 묶음, 지역별 규칙(바이옴), 여러 칸짜리 물체(나무·바위)도 규칙으로. 물체(엔티티)는 따로 놓고 크기 제한 |
| 대사 (A6) | Ink, Yarn Spinner | 둘 다 **글로 쓰는 대본**이라 기록·병합(git)에 좋아요. Yarn은 노드 그림 편집기도 있고, 컴파일할 때 **변수 종류 오류를 미리** 알려 줘요. Ink는 모든 갈래를 자동 시험하기 좋아요 |
| 능력·버프 (A3·B7) | 언리얼 GAS | **속성**(체력 같은 숫자) · **효과**(속성을 바로/시간 동안 바꿈, 버프·디버프) · **태그**(상태: "기절", "무적") · **능력**(쿨타임·비용, 태그로 쓸 수 있는지 막음) · **큐**(효과음·파티클) 다섯 가지로 나눠요 |
| 경제 (A8) | Machinations | **샘**(만들어 냄) · **통**(모임) · **빠짐**(없어짐) · **바꿈**(하나를 다른 것으로) · **문**(나눠 보냄) 블록을 이어 흐름을 그리고 **돌려 봐요**. 단, 흐름이 맞다고 재미가 있다는 뜻은 아니에요 |
| 블록 코딩 (B) | Construct 이벤트 시트, GDevelop | **조건 → 행동** 줄, 그 밑의 **하위 이벤트**, 함수, 변수. Construct는 정해진 틀이라 배우기 쉽고, GDevelop은 더 자유롭지만 시트가 복잡해지기 쉬워요. 둘 다 막히면 JavaScript로 |
| 번역 (A10) | ICU MessageFormat, Fluent, 언리얼 문자열 표 | 문장을 이어 붙이지 말고 **복수(plural)·성별(select)** 은 형식 안에서. 자리표시는 `%s`가 아니라 **이름 있는 자리** `{이름}`. 문자열 표에 한 번 쓰고 키로 불러 써요 |

**그래서 이렇게 정해요**
- A2 데이터 표: 칸 종류(숫자·글·참조·목록·그림·색·켜기/끄기)를 표마다 정하고, 참조 칸은 다른 표의 줄을 골라요. 저장은 **표 하나 = JSON 하나**(0-5 기록·병합이 쉽게).
- A5 2D 지도: **숫자 칸 + 자동 타일 규칙 + 물체 층** 세 가지. 규칙 도우미(흔한 8방향 타일 규칙을 한 번에)를 1차에.
- A6 대사: **글 대본이 원본**, 노드 그림은 같은 대본을 보는 두 번째 보기. 변수 종류 검사와 "모든 갈래 돌려 보기"를 A6.8 이야기 검사에.
- A3·B7 능력: GAS처럼 **속성·효과·태그·능력·큐** 다섯 낱말로 통일해요. 영웅 슈팅·MOBA·RPG가 모두 이 틀 위에.
- A8 경제: 샘·통·빠짐·바꿈·문 다섯 블록으로 그리고 "100번 돌려 보기".
- 블록 코딩: **조건 → 행동 + 하위 이벤트**(Construct 방식, 처음 배우는 사람에게 쉬운 쪽). 블록은 언제든 파이썬 글로 바꿔 볼 수 있어요.
- A10 번역: 글 모음은 **키 + 이름 있는 자리 + 복수/성별 형식**. 번역 검사가 자리 빠짐·복수 빠짐을 찾아요.

출처: [CastleDB (GitHub)](https://github.com/KnightNine/castle), [Unity data management with CastleDB](https://gamedeveloper.com/programming/beyond-scriptable-objects-unity-data-management-with-castledb),
[LDtk auto layers](https://ldtk.io/docs/general/auto-layers), [LDtk 1.2.0 devlog](https://deepnight.itch.io/ldtk/devlog/471310/ldtk-120-is-out-happy-new-year), [LDtk 0.9.0 biomes](https://deepnight.itch.io/ldtk/devlog/243249/090-biomes-tags),
[Deep dive: Yarn Spinner](https://gamedeveloper.com/programming/deep-dive-yarn-spinner), [Darner's digest on Yarn Spinner](https://www.blog.radiator.debacle.us/2022/01/darners-digest-vol-3-on-yarn-spinner.html), [Ink narrative](https://dev-tools-portal.pages.dev/tools/ink-narrative/),
[Understanding the Gameplay Ability System (Epic)](https://dev.epicgames.com/documentation/en-us/unreal-engine/understanding-the-unreal-engine-gameplay-ability-system), [Gameplay Effects (Epic)](https://dev.epicgames.com/documentation/en-us/unreal-engine/gameplay-effects-for-the-gameplay-ability-system-in-unreal-engine), [GASDocumentation](https://github.com/phalasz/gasdocumentation),
[Machinations primer](https://dev.to/goldenxp/machinations-primer-2jfe), [Machinations tutorial](https://gamedeveloper.com/design/a-tutorial-to-machinations-diagrams),
[Construct 3 vs GDevelop 2026](https://freedom251.com/construct-3-vs-gdevelop-which-game-engine-should-you-choose-in-2026/), [GDevelop vs Construct (forum)](https://forum.gdevelop.io/t/gdevelop-vs-construct-in-2022/37963),
[ICU plural in game localization](https://loxily.com/en/blog/icu-plural-game-localization), [Fluent 1.0 (Mozilla)](https://hacks.mozilla.org/2019/04/fluent-1-0-a-localization-system-for-natural-sounding-translations/), [MessageFormat 2](https://messageformat.unicode.org/), [Unreal localization](https://dev.epicgames.com/documentation/en-us/unreal-engine/localization-overview-for-unreal-engine)

## 10. 개발실(B) — 브라우저에서 되나

| 질문 | 찾은 것 | 그래서 |
|---|---|---|
| C++를 브라우저 안에서 진짜로 컴파일? | Wasmer가 2024년에 브라우저 안 clang을 보여 줬어요. 크롬·사파리·파이어폭스에서 되지만 **clang 묶음이 약 100MB**(30MB로 줄이는 중), 예는 C만 | 1차는 **지금 있는 해석기**. 진짜 컴파일은 2차에 **골라서 받는 추가 묶음**(처음 한 번 내려받고 저장)으로. 앱 기본 크기는 그대로 |
| 코드 편집기 자동 완성·오류 줄 | CodeMirror 6 + 언어 서버를 **웹 워커 안에서** 돌리는 예가 있어요(자동 완성·마우스 올리면 설명·오류 표시) | 편집기 도움은 **워커에서**, 화면은 안 멈추게 |
| 파이썬 한 줄씩 실행(디버거) | Pyodide에 기본 디버거는 없지만 **`sys.settrace`로 줄마다 멈추는 디버거**를 만든 예가 있어요. 문제는 화면이 안 멈추게 하는 것 | 1차: 파이썬 워커에서 `sys.settrace` + 멈춤·한 줄·계속 버튼. 워커라서 화면은 그대로 |
| 3D 물리 | Rapier는 WebAssembly 판이 **어느 기기에서나 같은 결과(결정론)** 를 기본으로 내요. Jolt도 WebAssembly 판(여러 스레드)이 있어요. 브라우저끼리 직접 비교한 자료는 없어요 | 2차 3D 물리는 **Rapier 먼저**(롤백·락스텝에 결정론이 필요해서). 차량·큰 장면에서 같은 장면으로 둘을 재 보고 정해요 |
| 길 찾기(내비메시) | recast-navigation-js — Recast·Detour의 WebAssembly 판, **군중(Crowd)**, 임시 장애물, 타일 내비메시 | 2차 3D 길 찾기·군중은 이것으로 |
| FPS 마우스 | `requestPointerLock({ unadjustedMovement: true })`로 **OS 마우스 가속을 끈 날 값**. 크롬 계열만, 클릭 같은 사용자 동작 뒤에만 | 되면 날 값, 안 되면 보통 값 + 감도 설정. 시점 잠금은 "클릭해서 시작" 화면으로 |
| 여러 코어(스레드) | SharedArrayBuffer는 **COOP/COEP 헤더**가 있어야 하는데 **GitHub Pages는 헤더를 못 넣어요**. 서비스 워커가 헤더를 넣어 주는 방법(coi-serviceworker)이 흔해요. 대신 다른 곳의 그림·글꼴이 막힐 수 있어요 | 웹판은 **서비스 워커로 헤더**, 외부 파일은 앱 안에 넣어서. 데스크톱 판은 기본으로 |

**그래서 이렇게 정해요** (B 산의 정할 것에 대한 답)
- B4 3D: 엔진을 처음부터 다 만들지 않고 **검증된 WebAssembly 부품**(물리 Rapier, 길 찾기 Recast)을 우리 ECS에 붙여요. 그리기는 WebGPU(안 되면 WebGL2).
- B8 진짜 컴파일: **추가 묶음**으로 내려받는 clang(2차). 인터넷 없이도 한 번 받은 뒤엔 돼요.
- 디버거: 파이썬은 1차부터(`sys.settrace`), C·C++은 우리 해석기라 처음부터 한 줄씩 가능.

출처: [Running Clang in the browser (Wasmer)](https://wasmer.io/posts/clang-in-browser), [Compiling C/C++ to WebAssembly (MDN)](https://developer.mozilla.org/en-US/docs/WebAssembly/C_to_Wasm),
[codemirror-languageserver](https://www.npmjs.com/package/codemirror-languageserver), [codemirror-ts](https://github.com/val-town/codemirror-ts),
[Pyodide debugging](https://pyodide.readthedocs.io/en/stable/development/debugging.html), [Python in the browser — sys.settrace](https://dev.to/viramchoksi/four-things-that-surprised-me-running-python-in-the-browser-4lci),
[Alternatives to ammo.js (PlayCanvas)](https://developer.playcanvas.com/user-manual/physics/ammo-alternatives/), [JoltPhysics.js (npm)](https://npmjs.com/package/jolt-physics), [Physics engine comparison (Godot forum)](https://forum.godotengine.org/t/physics-engine-comparison-rapier-vs-godot-vs-box2d-3d-vs-jolt/142786),
[recast-navigation-js](https://www.npmjs.com/package/recast-navigation),
[Disable mouse acceleration (web.dev)](https://web.dev/articles/disable-mouse-acceleration), [Pointer Lock API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API),
[COOP and COEP (web.dev)](https://web.dev/articles/coop-coep), [GitHub Pages headers discussion #13309](https://github.com/orgs/community/discussions/13309), [Zoom — SharedArrayBuffer](https://developers.zoom.us/docs/meeting-sdk/web/sharedarraybuffer/)

## 11. 아트실(C) — 다른 도구와 맞추기

- **Aseprite**: 프레임에 **태그**(걷기·뛰기 같은 동작 이름), 그림 위에 **조각(slice)** 표시, 내보내기는 **스프라이트 시트 PNG + JSON**(태그·조각 포함, 빽빽하게 채우기 선택).
- **2D 뼈대 (Spine, DragonBones)**: 둘 다 **IK와 메시 변형(FFD)**, 메시에 **무게**를 주면 뼈를 따라 꼭짓점이 움직여요. Spine은 유료이고 성숙, DragonBones는 무료. Spine은 공식 웹 실행기(spine-ts)가 있어요.
- **3D 압축**: glTF에 **KTX2(Basis) 그림 압축 + meshopt 모양 압축**이 흔한 조합(gltf-transform 도구). KTX2는 기기가 되는 GPU 형식으로 바꿔 읽고, 안 되면 보통 그림으로.
- **뼈대 자동**: Mixamo는 오래 개발이 멈췄고 사람형만 돼요. **Mesh2Motion**은 무료·공개 웹앱으로 **사람형·네발·새**에 뼈를 넣고 동작을 입혀요(GLB·glTF·FBX).

**그래서 이렇게 정해요**
- C2 스프라이트: 우리 저장 형식도 **시트 + JSON(태그·조각)** 으로, **Aseprite JSON을 그대로 가져와요**.
- C2.3·C6 2D 뼈대: 뼈 + 메시 + 무게 + IK를 1차 목표로. **Spine·DragonBones JSON 가져오기**는 C12에서(내보내기는 우리 형식). (C2 산의 정할 것에 대한 답: "가져오기는 맞추고, 원본은 우리 형식")
- C11 줄이기: 3D 내보낼 때 **KTX2 + meshopt를 자동으로**, 설정은 "작게/보통/선명" 셋.
- C6.1 뼈대 자동: 사람형·네발·새 세 바탕(탈것은 바퀴 뼈 바탕을 따로). Mesh2Motion처럼 **점 몇 개를 찍어 맞추는** 방식.

출처: [Aseprite CLI](https://github.com/eric-blue/docs/blob/main/cli.md), [Aseprite sprites in Phaser 3](https://saricden.github.io/aseprite-sprites-in-phaser3-5), [Unity Aseprite importer features](https://docs.unity3d.com/Packages/com.unity.2d.aseprite@1.0/manual/AsepriteFeatures),
[What is Spine?](https://es.esotericsoftware.com/spine-in-depth), [Spine demos](https://en.esotericsoftware.com/spine-demos), [Spine vs DragonBones (PlayCanvas forum)](https://forum.playcanvas.com/t/solved-spine-vs-dragonbone-integration-opinions-on-those-tools/27522),
[KTX2Loader (three.js)](https://threejs.org/docs/pages/KTX2Loader.html), [gltfpack](https://github.com/brisyramshere/meshoptimizer/blob/master/gltf), [Draco + KTX2 example](https://discourse.threejs.org/t/compression-draco-ktx2-example/31382),
[Mesh2Motion — open source Mixamo alternative](https://gamefromscratch.com/mesh2motion-open-source-mixamo-alternative/), [Auto-rigging — three.js forum](https://discourse.threejs.org/t/auto-rigging-still-something-only-mixamo-can-do/43709)

## 12. 사운드실(D) — 숫자와 낱말

- **sfxr(jsfxr)**: 버튼 하나로 시작하는 **기본 소리 11가지** — 동전, 레이저, 폭발, 힘 얻기, 맞음, 점프, 선택음, 신스, 톤, 클릭, 무작위. 소리 하나를 **짧은 글(JSON·Base58)** 로 저장해요.
- **BeepBox**: 채널 여러 개(멜로디·베이스·화음·드럼), 피아노 롤, 음계 도우미, **곡을 주소(링크) 안에 담아** 나눠요. WAV·MIDI(나중에 MP3)·JSON 내보내기. 쉬운 대신 음마다 세밀한 크기·미끄러짐은 없어요.
- **FMOD 낱말**: **이벤트**(게임이 부르는 소리 하나) · **파라미터**(게임이 넣는 값, 소리를 바꿈) · **버스**(묶어서 크기 조절) · **스냅숏**(믹스 장면, 여럿이 겹치면 합쳐짐) · **VCA** · **뱅크**(묶어 내보낸 파일).
- **크기 기준(라우드니스)**: 콘솔·TV는 **-24 LUFS ±2**, 최고 **-1 dBTP**(30분 이상 재기). 휴대 기기는 **-18**(소니·ITU) 또는 **-16**(GANG)으로 갈려요. 휴대폰 하나의 기준은 아직 없어요.
- **소리 늦음**: `AudioContext.outputLatency`로 기기의 소리 늦음을 알 수 있어요(크롬 102, 파이어폭스 70, **사파리 18.4부터**). 블루투스 이어폰이면 크게 늘어요.

**그래서 이렇게 정해요**
- D1 효과음: 첫 화면에 **11가지 바탕 버튼**, 소리 하나 = 짧은 글 하나(다른 사람에게 글로 보내기).
- D4 작곡실: 채널 + 패턴 + 피아노 롤(BeepBox 방식), WAV·MIDI 내보내기. 세밀한 음 조절은 2차.
- D5·D7 낱말: 이벤트·파라미터·버스·스냅숏을 그대로 써요(나중에 FMOD를 배운 사람도 익숙하게). 사용자 말로는 "소리 이름·조절 값·소리 묶음·믹스 장면".
- D7.4 크기 기준: 바탕값 **노트북·PC -16 LUFS**(헤드폰·작은 스피커가 많아서), 고르기로 콘솔 -24 / 휴대 -18. 최고 -1 dBTP는 항상.
- D8 박자: `outputLatency`가 있으면 자동으로 빼고, 없거나 블루투스면 **"박자에 맞춰 눌러 보세요" 맞추기**(리듬 틀 처음에).

출처: [jsfxr (GitHub)](https://github.com/chr15m/jsfxr), [jsfxr README](https://cdn.jsdelivr.net/npm/jsfxr@1.4.1/README.md),
[BeepBox](https://beepbox.co/), [BeepBox 4.0 release](https://github.com/johnnesky/beepbox/releases/tag/v4.0), [How to create 8-bit music online](https://music.loop.fans/learn/how-to-create-8-bit-music-online-for-free),
[FMOD Studio concepts](https://www.fmod.com/docs/studio/fmod-studio-concepts.html), [FMOD glossary](https://www.fmod.com/docs/studio/glossary.html), [FMOD parameters](https://www.fmod.com/docs/2.03/studio/parameters.html),
[IESD mix reference levels (GANG)](https://www.audiogang.org/wp-content/uploads/2015/04/IESD-Mix-Ref-Levels-v03.02.pdf), [Mastering a game with Wwise](https://audiokinetic.com/en/mastering-a-game-with-wwise-part1), [ITU-R BS.2434](https://www.itu.int/dms_pub/itu-r/opb/rep/R-REP-BS.2434-2018-PDF-E.pdf), [Different loudness ranges for console and mobile](https://designingsound.org/2013/02/different-loudness-ranges-for-console-and-mobile-games/),
[Audio output latency (web.dev)](https://web.dev/articles/audio-output-latency), [AudioWorklet latency: Firefox vs Chrome](https://jefftk.com/p/audioworklet-latency-firefox-vs-chrome)

## 13. 운영실(E) — 출시 규칙과 서버

### 가게마다 필요한 것
| 곳 | 꼭 지킬 것 |
|---|---|
| **itch.io 웹 게임** | 압축 푼 전체 **500MB 이하**, 파일 하나 **200MB 이하**, 파일 수 **1000개 이하**, 파일 이름 **대소문자 구별**·UTF-8 |
| **스팀** | 2024년부터 큰 그림만 받아요. 많이 쓰는 크기: 메인 1232×706, 작은 462×174, 라이브러리 600×900, 헤더 920×430, 라이브러리 배경 3840×1240(글자 없이), 로고 1280×720 (올리기 전에 스팀 공식 틀로 다시 확인) |
| **스팀 AI 표시** | 2026년 1월 바뀜: **플레이어가 보는 것**(그림·소리·글, 상점 페이지·홍보물 포함)에 생성 AI를 썼는지만 알려요. 만드는 동안 도우미로 쓴 AI는 안 알려도 돼요 |
| **구글 플레이** | IARC 질문지(무료, 자동). 안 하면 "등급 없음"으로 막힐 수 있어요 |

### 한국 규칙
- **등급분류**: 2025년 3월 게임산업법이 바뀌어 자체등급분류 사업자 조건이 쉬워지고, 작은 내용 고침은 다시 심의 안 받는 쪽으로 가고 있어요. **사업자 등록 없는 개인 개발자**도 심의받게 하는 것과 심의료 면제는 검토 중(정해지지 않음). 구글 플레이·스팀처럼 자체등급분류 사업자인 가게에 내면 그 가게의 질문지로 등급을 받아요.
- **확률형 아이템 표시**(2024년 3월 22일부터): 뽑기(캡슐형)·강화형·합성형, 컴플리트 가챠, **천장**까지 표시. 확률은 **백분율**, 바뀌면 **미리 알림**, 게임 안·홈페이지·광고에 찾기 쉽게. 어기면 시정 명령, 안 따르면 2년 이하 징역 또는 2천만 원 이하 벌금. **최근 3년 연평균 매출 1억 원 이하** 회사의 게임은 예외.
- **개인정보**: 만 14세 미만의 개인정보는 **법정대리인 동의**와 확인이 필요해요(개인정보 보호법 제22조의2). 인터넷 게임 회원 가입은 **16세 미만 친권자 동의** 규정도 있어요(청소년 보호법 — 현행 여부는 법령 원문으로 확인).

### 온라인 서버
- **Colyseus**: Node.js, **방(room) 중심**, 상태를 손님에게 자동으로 맞춰 줘요. 배우기 쉽지만 계정·순위표 같은 서비스는 없고 늘리기는 한 기계 위주.
- **Nakama**: Go, 계정·친구·길드·순위표·토너먼트·매치메이킹까지. 서버 코드는 Go·TypeScript·Lua.
- **롤백(GGPO)**: 상대 입력을 **"지난번과 같다"고 짐작**, 틀리면 되돌려 다시 계산. 입력 지연 몇 프레임을 더해 되돌리기를 줄이고, 앞서 가는 쪽을 1~2프레임 멈춰 맞춰요. 2019년 MIT 공개.
- **오버워치**: 처음 약 21Hz에서 고대역 업데이트로 **약 63Hz**, 보간 지연 약 60ms → 약 20ms. **쏘는 사람 편**(favor the shooter). GDC 2017 발표: 엄격한 ECS 덕에 네트워크 코드가 시스템 셋에 모였어요.
- **WebTransport**: 사파리 26.4로 모든 엔진(Baseline, 2026년 3월). 단 **OS 판**이 정해요(옛 iOS는 안 됨). 회사망은 QUIC를 막기도 해서 **WebSocket 대비**가 필요해요.

**그래서 이렇게 정해요**
- E4 내보내기: **itch 검사**(크기·파일 수·이름)를 빌드 전 검사에 넣어요.
- E7 출시 도우미: 가게별 그림 크기 목록(스팀·itch·구글 플레이), **AI 표시 체크**(플레이어가 보는 것만), 등급 질문지 도우미, 한국 등급 안내(바뀌는 중이라 "확인할 곳" 링크를 같이).
- A8.7·E7 확률 표시: 보상표(A8.2)에서 **확률 공개 페이지를 자동**으로 만들어요 — 유형(뽑기·강화·합성·천장), 백분율, 바뀐 날. 매출 예외는 안내만(판단은 만든 사람).
- 개인정보: 불씨 게임은 **기본으로 개인정보를 모으지 않아요**(계정 없이 놀기). 3차 온라인 계정을 켤 때 나이 묻기·보호자 동의 틀이 같이 켜져요.
- E5·E6 서버: 우리 서버는 **방 중심(Colyseus 방식)으로 시작**하고, 계정·친구·순위표·매치메이킹(Nakama 방식)을 3차에 붙여요. 영웅 슈팅 바탕 **60Hz**, 배틀로얄 **20~30Hz**, 쏘는 사람 편 + 되감기 판정.
- 연결: WebTransport 먼저, 안 되면 WebSocket(자동).

출처: [itch.io HTML5 limits (forum)](https://itch.io/t/144349/html5-files-limits-are-bugging-me), [itch.io file limits](https://itch.io/post/2824755),
[Steamworks store assets](https://partner.steamgames.com/doc/store/assets), [Steamworks library assets](https://partner.steamgames.com/doc/store/assets/libraryassets), [Steam increases store image requirements](https://gamedeveloper.com/business/steam-increases-store-image-requirements-details-phase-out-of-old-specs), [Steam capsule sizes](https://www.steampageanalyzer.com/blog/steam-capsule-sizes),
[Steam updates AI disclosure form (PC Gamer)](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/), [Valve rewrote AI disclosure rules (VGC)](https://www.videogameschronicle.com/news/valve-has-significantly-rewritten-steams-rules-for-how-developers-much-disclose-ai-use),
[Google Play content ratings](https://support.google.com/googleplay/android-developer/answer/9859655), [Google Play — IARC (2015)](https://android-developers.googleblog.com/2015/03/creating-better-user-experiences-on.html),
[게임산업법 개정 (신&김 뉴스레터)](https://www.shinkim.com/kor/media/newsletter/pdf/2774), [시행규칙 개정안 (한국경제)](https://www.hankyung.com/article/202508113299i), [개인 개발자 심의 검토 (게임메카)](https://www.gamemeca.com/view.php?gid=479749), [게임 등급분류 안내 (토스)](https://toss.im/apps-in-toss/blog/game_rating_classification),
[확률형 아이템 정보공개 (정책브리핑)](https://www.korea.kr/news/policyNewsView.do?newsId=148922651), [확률 공개 3월 22일 시행 (뉴시스)](https://www.newsis.com/view/NISX20240102_0002577849), [핵심은 유·무료 구분 (지디넷)](https://zdnet.co.kr/view/?no=20240222164405),
[만 14세 미만 법정대리인 동의 절차](https://www.nepla.ai/wiki/it-정보-방송통신/개인정보-위치정보-신용정보/개인정보의-처리에-대한-적법한-동의를-받는-방법/만-14세-미만-아동의-법정대리인-동의-절차-rv5n71yqnzm4), [청소년의 온라인 게임 이용 (찾기쉬운 생활법령)](https://www.easylaw.go.kr/CSA/template/hwp/csm/2858/2-1-3-1/parsed/content.view.html),
[Colyseus](https://colyseus.io/), [Nakama vs Colyseus (Heroic Labs forum)](https://forum.heroiclabs.com/t/nakama-vs-colyseus/1632), [Compare game backends](https://comparegamebackends.netlify.app/backends),
[GGPO — Wikipedia](https://en.wikipedia.org/wiki/GGPO), [Rollback netcode explained (Infil)](https://ki.infil.net/w02-netcode-p4.html),
[Overwatch high bandwidth update (PC Gamer)](https://pcgamer.com/overwatchs-high-bandwidth-update-is-live-heres-a-rundown-of-what-it-means), [Overwatch 2016 netcode architecture (Edgegap)](https://edgegap.com/blog/game-backend-deep-dive-overwatch-2016-netcode-architecture-rollback),
[WebTransport is now Baseline](https://webrtc.ventures/2026/04/webtransport-is-now-baseline-what-it-means-for-real-time-media/), [WebTransport — caniuse](https://caniuse.com/webtransport)

## 14. 모두가 할 수 있게 (접근성)

- **Game Accessibility Guidelines**는 **기본·중간·고급** 세 단계로 나눠요. 기본은 만들기 쉽고 가장 많은 사람에게 닿아요 — 중요한 말에 **자막**, 자막을 또렷하게, **조작 바꾸기**.
- 조작 바꾸기가 게임 조작에만 되고 **메뉴에는 안 되는** 게임이 많아요.
- Xbox 접근성 기준은 자막에 **말하는 사람 표시**를 더해요.

**그래서 이렇게 정해요**
- 모든 장르 틀에 **기본 단계가 처음부터 켜져** 있어요: 자막(말하는 사람 이름), 조작 바꾸기(메뉴 포함), 글자 크기, 색만으로 구별하지 않기.
- A9.8 접근성 검사는 **기본 → 중간 → 고급** 순서의 체크리스트로, 0-2.7 품질 목록의 "모두가 할 수 있나" 칸과 이어져요.

출처: [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/), [Why and how](https://gameaccessibilityguidelines.com/why-and-how/), [Xbox Accessibility Guidelines](https://learn.microsoft.com/en-us/gaming/accessibility/guidelines), [XAG 104 subtitles](https://devdocs.xbox.com/gaming/accessibility/xbox-accessibility-guidelines/104), [5 often overlooked accessibility features (PC Gamer)](https://www.pcgamer.com/5-often-overlooked-videogame-accessibility-features/)

## 15. 노트북 브라우저 다시 확인 (5절 보충)

- **OPFS**(브라우저 안 저장소): 사파리도 되지만 **개인정보 보호(비공개) 창에선 안 되고**, 사용자가 사이트 데이터를 지우면 **같이 지워져요**.
- **폴더 열기(showDirectoryPicker)**: 크롬·엣지만. 파이어폭스·사파리는 반대 입장이라 당분간 없어요. 대신 `<input webkitdirectory>`로 **폴더 읽기**만 돼요.
- **그래서**: 1차부터 **"내 컴퓨터에 백업"(zip `.bulssi` 내려받기)을 눈에 띄게**, 오래 안 했으면 알려 줘요(0-5). 노트북 폴더와 바로 잇기는 크롬·엣지에서만 켜고, 다른 브라우저는 "폴더에서 가져오기"만.

출처: [Origin private file system — caniuse](https://caniuse.com/wf-origin-private-file-system), [OPFS (WebKit)](https://webkit.org/?p=12257), [OPFS (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system),
[showDirectoryPicker — caniuse](https://caniuse.com/mdn-api_window_showdirectorypicker), [File system access — web features](https://web-platform-dx.github.io/web-features-explorer/features/file-system-access), [How to open a directory (web.dev)](https://web.dev/patterns/files/open-a-directory)

## 16. 만드는 사람들은 지금 (GDC 2026)

- 2026년 GDC 조사(2,300~2,600명, 발표마다 다름): 생성 AI를 일에 쓰는 사람 **36% → 40%**, 많이 쓰는 것은 ChatGPT(74%)·Gemini(37%). 인디에서 AI를 쓰라고 압박받는 비율은 9%(대형 27%).
- 오래된 인디 팀은 **Unity 54%**, 새 인디 개발자는 **Godot 11%**. 스팀 덱을 위해 만드는 사람 **28%**.
- **그래서**: AI 연결(0-7)은 **고르기**로 두고 끄고도 모든 기능이 돼요. "노트북·휴대 PC에서 잘 돌아가기"(스팀 덱 같은 기기)를 성능 기준에 넣어요(B8).

출처: [GDC 2026 State of the Game Industry](https://gdconf.com/article/gdc-2026-state-of-the-game-industry-reveals-impact-of-layoffs-generative-ai-and-more/), [GDC 26 report (GamingOnLinux)](https://www.gamingonlinux.com/2026/01/gdc-26-report-36-of-devs-use-generative-ai-while-28-target-steam-deck-and-8-linux), [GDC November 2026 survey](https://www.gamingonlinux.com/2026/11/gdc-november-2026-survey-shows-40-percent-of-developers-using-generative-ai/), [What 2,600 game professionals told GDC](https://www.gamedeveloper.com/business/layoffs-ai-and-next-gen-what-2-600-game-professionals-told-gdc-this-year)

## 17. 두 번째 조사로 바뀐 것 한눈에

| 어디 | 바뀐 것 |
|---|---|
| A2·A5·A6 | 표 = 칸 종류 + 참조 + JSON 하나 / 지도 = 숫자 칸 + 자동 타일 규칙 + 물체 / 대사 = 글 대본이 원본 |
| A3·B7 | 능력 낱말을 **속성·효과·태그·능력·큐**로 통일 |
| A8 | 경제 블록 다섯(샘·통·빠짐·바꿈·문), 확률 공개 페이지 자동 |
| B | 3D는 검증된 부품(Rapier·Recast) + 우리 ECS, 진짜 C++ 컴파일은 2차 추가 묶음, 파이썬 디버거 1차 |
| C | Aseprite·Spine JSON 가져오기, 3D 내보내기 KTX2+meshopt 자동, 뼈대 자동 바탕 셋(사람·네발·새) |
| D | 기본 소리 11가지, FMOD 낱말, 크기 기준 바탕 -16 LUFS, 박자 맞추기 화면 |
| E | itch 검사, 스팀 그림 크기·AI 표시, 한국 확률 표시·등급 안내, 방 중심 서버 → 계정 서비스, 60Hz/20~30Hz |
| 모두 | 접근성 기본 단계가 모든 틀에 처음부터, 백업 내려받기를 눈에 띄게, AI는 고르기 |

---

# 개발이란 무엇인가 (세 번째 조사)

사용자가 물었어요: "언리얼 엔진, 3D 물리 엔진 같은 게 다 되게 한 거지?" 용어를 몰라도 판단할 수 있게,
**게임·앱을 만든다는 게 무엇인지**부터 쉬운 말로 정리하고, 큰 엔진의 기능 목록을 **한 줄씩** 불씨 계획과 맞춰 봤어요.

## 18. 앱과 게임을 만든다는 것 — 쉬운 말로

**앱(어플)** 은 사람이 누르고 쓰면 반응하는 프로그램이에요. 앱을 만드는 일은 보통 이 차례로 가요(소프트웨어 개발 주기).
1. **기획** — 무엇을, 누구를 위해, 왜 만드나. (불씨의 산맥이 이 단계였어요.)
2. **설계** — 화면, 기능 목록, 데이터 모양. (산·나무·나뭇가지·잎.)
3. **만들기** — 코드를 쓰고 그림·소리를 넣어요. 큰 일은 부분으로 나눠 여러 사람이 동시에.
4. **시험** — 버그 찾기. 요즘은 만들면서 같이 시험해요(늦게 찾을수록 고치기 비싸서).
5. **내보내기(배포)** — 사람들이 받을 수 있게 가게·웹에 올려요.
6. **돌보기(유지 보수)** — 버그 고치기, 새 기능, 빠르게 하기. 끝나는 날이 없어요.

한 번에 끝까지 가는 방식(폭포수)보다, **짧게 만들고 시험하고 고치기를 되풀이**하는 방식(애자일)이 요즘 기본이에요.

**게임**은 앱의 한 종류인데, 다른 점이 셋 있어요.
- **1초에 60번 도는 반복(게임 루프)**: 입력 읽기 → 세상 바꾸기(움직임·부딪힘·AI) → 그리기를 1초에 60번. 보통 앱은 누를 때만 반응해요.
- **자산이 많아요**: 그림, 3D 모델, 애니메이션, 소리, 음악, 지도, 대사. 코드보다 자산이 훨씬 커요.
- **재미를 시험해야 해요**: 버그가 없어도 재미없으면 실패라서, 만들고 해 보고 숫자를 고치는 일을 끝없이 해요(불씨의 A7 밸런스 실험실, E3 봇 시험).

게임 회사의 차례는 이름이 조금 달라요.
- **프리프로덕션** — 기획, 원화, 빠른 시제품(재미 확인).
- **프로덕션** — 본격 제작. 대부분의 시간.
- **알파** — 기능이 거의 다 들어감(다듬기 전).
- **베타** — 내용이 다 들어감, 버그·빠르기·밸런스만 고침.
- **골드** — 출시판 확정.
- **라이브 운영** — 출시 뒤 패치·시즌·이벤트(오버워치처럼).

게임 회사의 일꾼은 **기획(게임 규칙·레벨) · 프로그래머 · 아티스트(원화·3D·텍스처) · 애니메이터 · 테크니컬 아티스트(그림과 코드 사이) · 사운드 · QA(시험) · 프로듀서(일정)** 로 나뉘어요.
작은 팀은 한 사람이 여러 모자를 써요. **불씨는 이 모자를 다섯 앱으로 나눠 한 사람이 다 쓸 수 있게** 하는 프로그램이에요:
기획 → A 기획실, 프로그래머 → B 개발실, 아티스트·애니메이터·테크니컬 아티스트 → C 아트실, 사운드 → D 사운드실, QA·출시·라이브 운영 → E 운영실, 프로듀서 → 0 시작 화면의 할 일 판(0-6).

**그래서 이렇게 정해요**: 위 차례가 불씨 계획에 다 있는지 맞춰 봤어요. 기획(A)·만들기(B·C·D)·시험(E2·E3)·내보내기(E4·E7)·돌보기(E8·E9)·일정(0-6)이 다 있어요.
빠진 것은 없어요. 회사의 차례도 0-6.3.1 이정표 차례(첫 플레이 → 세로 조각 → 알파 → 베타 → 출시 → 시즌)에 이미 들어 있어요.

출처: [TechTarget — The 7 stages of the SDLC](https://www.techtarget.com/searchSoftwareQuality/tip/The-stages-of-the-SDLC-explained),
[Coursera — What Is the Software Development Life Cycle?](https://www.coursera.org/articles/software-development-life-cycle),
[IBM — What is the SDLC?](https://www.ibm.com/think/topics/sdlc),
[Unity Learn — The games production cycle](https://learn.unity.com/tutorial/the-games-production-cycle.md?language=en),
[G2 — The 7 Stages of Game Development](https://www.g2.com/articles/stages-of-game-development),
[Pre-Production? Alpha? What?](https://dougpennant.substack.com/p/pre-production-alpha-what),
[Game Developer — Understanding the Roles of Game Dev Professionals](https://www.gamedeveloper.com/game-platforms/understanding-the-roles-of-game-dev-professionals),
[UMBC — Development Roles](https://userpages.cs.umbc.edu/olano/class/493-25-2/roles.md.html)

## 19. 엔진이란, 그리고 언리얼과 불씨의 관계

**게임 엔진**은 모든 게임이 똑같이 필요로 하는 어려운 부분을 미리 만들어 둔 바탕이에요:
그리기(렌더링), 물리, 소리, 애니메이션, 입력, AI(길 찾기), 네트워크, 그리고 이것들을 다루는 편집기.
게임을 만드는 사람은 이 위에 **자기 게임만의 규칙과 자산**을 얹어요. 언리얼·유니티·고도가 대표 엔진이에요.

**솔직한 답**: 불씨 안에 언리얼이 들어 있는 게 아니에요. 언리얼은 에픽게임즈가 만든 따로 된 큰 프로그램이고, 브라우저 앱 안에 넣을 수 없어요.
불씨는 **언리얼이 하는 일을 불씨 엔진(B4)이 직접 하도록** 계획했어요. 엔진의 각 부분 중 혼자 만들기 너무 어렵고 이미 검증된 것은 **공개된 부품을 가져다 써요**:
- **3D 물리 엔진 = Rapier**(무료 공개, 브라우저에서 돌아가는 WebAssembly판이 있음, 기기가 달라도 같은 결과).
- **길 찾기 = Recast/Detour**(언리얼·유니티도 쓰는 그 부품).
- 그림 압축(KTX2·Basis), 모델 압축(meshopt) 같은 것도 공개 부품.

그래서 질문의 답은 "**언리얼급 기능 목록을 목표로 하지만, 언리얼 자체를 쓰는 건 아니고, 3D 물리 엔진은 진짜 물리 엔진(Rapier)을 넣는다**"예요.
다만 아래 21~22절처럼 **브라우저라서 언리얼과 똑같이 못 하는 것**이 있고, 그건 숨기지 않고 적어요.

출처: [Wikipedia — Game engine](https://en.wikipedia.org/wiki/Game_engine),
[GDQuest — Game Engine Basics](https://www.gdquest.com/library/game_engine_basics),
[Cornell CS3152 — Game architecture slides](https://www.cs.cornell.edu/courses/cs3152/2026sp/lectures/lecture3/slides-3.pdf),
[Rapier README](https://github.com/dimforge/rapier)

## 20. 물리 엔진이 하는 일 — 하나씩 맞춰 보기

물리 엔진은 "물체가 떨어지고, 부딪히고, 튕기고, 매달리는 것"을 1초에 60번 계산해요. 진짜 물리가 아니라 **눈에 그럴듯한** 계산이에요(빠르기 위해).
아래는 물리 엔진의 일과 Rapier가 해 주는지, 불씨 계획에 적혀 있었는지예요.

| 물리 엔진의 일 | 쉬운 말 | Rapier | 불씨 계획(전) | 이제 |
|---|---|---|---|---|
| 강체 | 딱딱한 물체가 떨어지고 부딪힘 | 됨 | B4.5 있음 | 그대로 |
| 고정·움직이는 몸 | 벽(안 움직임), 문·엘리베이터(코드로 움직임) | 됨 | 적혀 있지 않음 | **B4.5에 적음** |
| 모양 | 상자·공·캡슐·원기둥·볼록 껍질·지형·모델 그대로 | 됨 | 적혀 있지 않음 | **B4.5에 적음** |
| 광선·모양 쏘기 | 총알이 어디 맞나, 저기가 보이나 | 됨 | B4.5 있음 | 그대로 |
| 감지 구역 | "이 상자 안에 들어오면" (함정·점령 지점·문 열림) | 됨(센서) | 적혀 있지 않음 | **B4.5에 적음** |
| 관절 | 경첩(문), 미닫이, 공 관절(어깨), 고정, 밧줄, 스프링 | 됨 | **없었음** | **B4.5에 적음** |
| 래그돌 | 쓰러질 때 흐느적 넘어지는 몸(관절 묶음) | 됨(다관절) | **없었음** | **B4.5 + C6.1(뼈대에서 자동)** |
| 빠른 물체 놓치지 않기(CCD) | 빠른 총알·공이 벽을 뚫고 지나가지 않게 | 됨 | 없었음 | **B4.5에 적음** |
| 재질 | 마찰(얼음·진흙), 튕김(공·고무) | 됨 | 없었음 | **B4.5에 적음** |
| 부딪힘 층 | 같은 팀 총알은 통과, 유령은 벽 통과 | 됨(충돌 그룹) | 없었음 | **B4.5에 적음** |
| 캐릭터 이동 | 계단·비탈 오르기, 미끄러지기 | 됨 | B4.5 있음 | 그대로 |
| 차량 | 바퀴·서스펜션·엔진 | 됨(광선 차량) | B4.5·T6 있음 | 그대로 |
| 부드러운 몸·천 | 망토·깃발·젤리 | 새 판에서 지원(C 묶음) | C6.8 "흔들림"만 | **B4.5에 적음(3차), 2차는 뼈 흔들림** |
| 물에 뜨기 | 배·떠다니는 상자 | 직접(힘 더하기) | 없었음 | **B4.5에 적음(4차 — C8.7 물과 함께, 2026-12-22 검토에서 옮김)** |
| 부수기 | 벽이 조각나기 | 조각을 강체로 | B4.5·C3.7 있음 | 그대로 |
| 결정론 | 같은 입력 = 같은 결과(온라인 롤백·리플레이) | 됨(기기 사이) | B4.2 있음 | 그대로 |
| 화면 부드럽게 | 물리는 60번, 화면은 144번일 때 사이 채우기 | 직접 | 없었음 | **B4.1에 적음** |

**그래서 이렇게 정해요**: 3D 물리는 **Rapier**로 확정(10절과 같음). 위 표의 "적음" 열을 B4.5 나무 후보 설명에 다 넣어요. 래그돌은 아트실 뼈대 자동(C6.1)에서 **몸 관절도 같이** 만들어요.

출처: [Wikipedia — Physics engine](https://en.wikipedia.org/wiki/Physics_engine),
[Wikipedia — Game physics](https://en.wikipedia.org/wiki/Game_physics),
[PlayCanvas — Physics](https://developer.playcanvas.com/user-manual/physics/),
[Autodesk Stingray — Basic physics concepts](https://help.autodesk.com/cloudhelp/ENU/Stingray-Help/stingray_help/creating_gameplay/physics/basic_physics_concepts.html),
[CRYENGINE — Physics System Programming](https://www.cryengine.com/docs/static/engines/cryengine-3/categories/1638401/pages/1605653),
[Jolt Physics](https://github.com/jrouwe/JoltPhysics),
[Rapier README (soft bodies in C bindings)](https://github.com/dimforge/rapier),
[Rapier user guide — Joints](https://github.com/dimforge/rapier.rs)

## 21. 큰 엔진의 기능 목록과 한 줄씩 맞추기

고도 엔진의 공식 "모든 기능 목록"(약 900줄)을 처음부터 끝까지, 그리고 언리얼 5.7·유니티 6의 대표 기능을 불씨 번호와 맞췄어요.
표시: ✔ 이미 있음 · **＋ 이번에 더함** · △ 낮춰서(만화풍 3D 수준으로) · ✕ 하지 않음(이유와 함께).

**편집기**
- ✔ 장면 나무·코드 편집기·디버거·이름 바꾸기·프로파일러(CPU·GPU)·핫 리로드·실행 중 살피기·여러 창 실행·게임을 편집기 안에서·시간 조절 — B1·B2·B3·B8.
- ✔ 내장 도움말·여러 언어 편집기 — B1.8·꽃.
- ✕ 편집기 플러그인(사용자가 불씨를 넓히는 코드) — 4차까지 안 해요. 사용자 코드가 불씨 안에서 돌면 열쇠 규칙(0-7.3)을 지키기 어려워서요. 대신 "내 틀·내 부품"(0-2.6, A9.3)으로 넓혀요.

**2D**
- ✔ 스프라이트·애니메이션·패럴랙스·2D 빛(노멀맵)·타일맵·2D 카메라·경로·2D 물리·2D 파티클 — B4.3, C2, A5.

**3D 그리기**
- ✔ 물리 기반 재질 + 만화(툰) 셰이딩, 노멀맵, 그림자, LOD, 많이 그리기, 후처리, 외곽선 — B4.4, C5.
- **＋** 빛 종류(해·점·스포트·면 빛), **빛 굽기 + 빛 탐침**(구운 빛을 움직이는 물체에도), **반사 탐침·화면 반사**, **화면 공간 그늘(SSAO)**, **안개(높이·부피 안개)**, **빛 번짐(블룸)·초점 흐림·노출·톤 매핑·색 보정표(LUT)**, **데칼**, **계단 현상 없애기(TAA·FXAA)와 낮은 해상도로 그려 키우기**, **가려진 것 안 그리기(컬링)**, **텍스처 나눠 받기**, **하늘(절차 하늘·HDRI)**, **2D HDR** — B4.4 설명에 다 적어요.
- △ 실시간 전역 조명(언리얼 루멘, 고도 SDFGI) — 노트북 브라우저에선 **구운 빛 + 빛 탐침 + SSAO**로 대신해요. 오버워치도 구운 빛을 써요. (차례: 구운 빛·빛 탐침은 3차 — 영웅 슈팅 틀과 C8.6 굽기 도구와 함께, 2026-12-22 검토에서 정함.)
- ✕ 나나이트(수십억 면), 하드웨어 레이 트레이싱, 메타휴먼(사진 같은 사람) — 22절: 브라우저가 아직 못 해요. 목표는 사진 같은 그래픽이 아니라 **스타일 있는 3D 60 FPS**.

**3D 모델·지도**
- ✔ 기본 모양, 3D 타일(그리드맵), 회색 상자(CSG — A5 블록아웃), 절차 생성, 경로, glTF 내보내기·실행 중 불러오기 — A5, C3, C12, T17.

**물리** — 20절 표.

**셰이더**
- ✔ 노드로 셰이더(C5.7), 코드 셰이더(B), 하늘·안개 셰이더 — **＋** 하늘·안개 셰이더를 C5.7 모음에 적어요.

**코드**
- ✔ 파이썬·C·C++, 신호(이벤트), 수학, 무작위, 정규식, 여러 스레드(B8.5) — B4.11.
- ✔ 간단한 식 계산 — A2 계산 칸.

**소리**
- ✔ 버스·효과·3D 소리·무작위 높이·순서/무작위 고르기·절차 소리(D1)·마이크(D3)·MIDI 입력(D4) — D 전부.
- **＋** 글을 읽어 주는 목소리(TTS) — 메뉴 읽어 주기(A9.8.4 고급 접근성)에 브라우저 말하기 기능으로.

**입력**
- ✔ 키 바꾸기·키보드·마우스·게임패드·터치·펜 압력(C1.1) — B4.8.
- **＋** **게임패드 진동**(맞을 때 떨림), 게임패드 자이로(조준 보조) — B4.8에 적어요. 브라우저 Gamepad 진동은 크롬·엣지에서 돼요.

**길 찾기** — ✔ A*·내비메시·움직이는 장애물 피하기·실행 중 만들기 — B7.1.

**네트워크** — ✔ 웹소켓·WebRTC·HTTP·고수준 멀티플레이 — B6. ✕ TCP·UDP 직접(브라우저는 못 함 → WebTransport가 대신, 10절).

**여러 나라 말** — ✔ 유니코드·복수형·가짜 긴 말 — A10. △ 오른쪽→왼쪽 글(4차, A10 제안).

**창과 OS** — ✔ 전체 화면·창 크기 — E1.2. △ 트레이 아이콘·알림 — 데스크톱 판(E4.6)에서만.

**폰** — ✔ 가상 조이스틱·터치 단추 — A9.5.4. ✕ 앱 안 결제·광고 — A8에서 정한 대로 진짜 돈은 다루지 않아요(가게 결제는 출시한 뒤 사용자가 직접).

**VR** — ✔ WebXR(4차) — B4.13.

**UI** — ✔ 단추·글·목록·탭·끌어 놓기·붙이기·줄 상자·여러 해상도·테마·단추 소리 — A9, C10.

**애니메이션**
- ✔ 뼈대·섞기·층·상태 그림·IK·키 애니메이션·곡선·애니메이션 이벤트(소리·코드 부르기) — B4.6, C6.
- **＋** **루트 모션**(동작이 캐릭터를 실제로 옮김), **발 IK**(비탈·계단에 발 맞추기), **아무 값이나 움직이기**(UI·빛·재질 값), **맞을 때 물리 섞기**(래그돌과 동작 섞어 휘청이기) — B4.6에 적어요.
- **＋** **모션 매칭**(언리얼 5.7: 동작 모음에서 지금 움직임에 맞는 순간을 골라 자연스럽게) — 3차, 고를 수 있게.

**파일과 기타**
- ✔ 게임 저장·JSON·묶음 파일·추가 묶음(나눠 받기 — E4.2) — B4.10.
- **＋** **영상 재생**(오프닝·컷신 영상) — B4에 새 나무 후보 `B4.14`.
- ✔ 게임 화면을 영상으로 찍기(무비 메이커) — E7.3 "리플레이로 영상".
- ✔ 명령줄로 자동 실행 — E3 봇 시험(화면 없이).

**언리얼 5.7에만 있는 큰 것**
- ✔ 월드 파티션(큰 세계 칸 불러오기) — B4.9. ✔ 시퀀서(컷신) — C9. ✔ 나이아가라(이펙트) — C7. ✔ 메타사운드(절차 소리) — D1·D2.6.
- ✔ PCG(절차 생성 도구, 5.7에서 정식) — T17, C8.2 흩뿌리기. ✔ Mass(수천 AI) — B7.6. ✔ 카오스 부수기 — B4.5·C3.7.
- ✔ 게임플레이 능력 시스템(GAS) — A4(다섯 낱말). ✔ 강화 입력 — B4.8. ✔ 서브스트레이트(층 재질) — C5.2.
- **＋** **스마트 오브젝트**(NPC가 쓸 수 있는 자리: 의자·자판기·엄폐물) + 플레이어 **상호작용**("E 줍기·열기·말 걸기") — B5에 새 나무 후보 `B5.12`.

**유니티 6에만 있는 큰 것**
- ✔ 셰이더 그래프(C5.7) · VFX 그래프(C7) · 타임라인(C9) · ECS(B4.1) · 렌더 그래프(B4.4 안쪽 구조).
- ✔ 어드레서블(필요할 때 받는 자산) — E4.2 나눠 받기.

**그래서 이렇게 정해요**: 빠진 것은 "**＋**" 표시한 것들이고, 모두 B4·B5·C 산 설명에 넣었어요(아래 24절 표). 나무 후보가 새로 넷 생겨요: `B4.14` 영상 재생, `B5.12` 상호작용과 스마트 오브젝트, `E4.10` 네이티브·콘솔, `E8.7` 플레이어 창작.

출처: [Godot — List of features (공식 문서 원본)](https://github.com/godotengine/godot-docs/blob/master/about/list_of_features.rst),
[Unreal Engine 5.7 is now available](https://www.unrealengine.com/news/unreal-engine-5-7-is-now-available),
[Unreal Engine 5.7 release notes](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-7-release-notes?lang=ko),
[CG Channel — Unreal Engine 5.7: five key features](https://www.cgchannel.com/2025/11/unreal-engine-5-7-five-key-features-for-cg-artists/),
[Unreal Engine 5 — Wikipedia](https://en.wikipedia.org/wiki/Unreal_Engine_5),
[Unreal Engine 5 is now available](https://www.unrealengine.com/blog/unreal-engine-5-is-now-available),
[Lyra sample game](https://dev.epicgames.com/documentation/en-us/unreal-engine/lyra-sample-game-in-unreal-engine),
[New in Unity 6.0 LTS](https://docs.unity3d.com/Manual/WhatsNewUnity6.html),
[Unity — Graphics (SRP)](https://unity.com/en/srp)

## 22. 브라우저라서 못 하는 것 (정직하게)

| 언리얼이 하는 것 | 브라우저에서 | 불씨는 |
|---|---|---|
| 하드웨어 레이 트레이싱(진짜 빛 반사) | WebGPU에 **아직 없음**(2026년 표준 제안 단계) | 화면 반사 + 반사 탐침. 표준이 나오면 4차에 |
| 나나이트(아주 많은 면) | WebGPU에 메시 셰이더·바인드리스가 **아직 없음**(바인드리스는 표준 만드는 중) | LOD 자동(C11.3) + 묶음 LOD |
| 루멘(실시간 전역 조명) | 노트북 GPU로는 무거움 | 구운 빛 + 빛 탐침 + SSAO |
| 아주 큰 메모리 | WebAssembly 64비트 메모리는 크롬·파이어폭스만(사파리는 아직) | 기본은 4GB 안에서 돌게 짜기, 큰 세계는 칸 불러오기 |
| 콘솔(플스·엑박·스위치) | 웹 게임은 콘솔에 못 올림 | 23절 |
| 빠르기 | WebGPU는 아직 브라우저마다 버그·차이가 있음(엄격한 비교 자료는 적음) | B4.12 품질 단계 자동, E3.5 빠르기 시험 |

**그래서 이렇게 정해요**: "오버워치 수준"은 **게임의 크기와 구조**(영웅·능력·온라인 판정·지도·운영)는 그대로, **그래픽은 오버워치처럼 만화풍 3D**로 잡아요. 사진 같은 그래픽은 목표가 아니에요(산맥과 같음).
브라우저가 새 기능을 갖추면(레이 트레이싱·바인드리스) 4차에 더하는 자리를 B4.4에 남겨요.

출처: [Chrome — What's next for WebGPU](https://developer.chrome.com/blog/next-for-webgpu),
[W3C GPU for the Web WG — Activity in 2026](https://www.w3.org/groups/wg/gpu/activity/2026/),
[Khronos — WebGL and WebGPU (SIGGRAPH 2026)](https://www.khronos.org/developers/linkto/webgl-and-webgpu-sigg26),
[Chrome — New in WebGPU 145](https://developer.chrome.com/blog/new-in-webgpu-145),
[Can I use — WebAssembly Memory64](https://caniuse.com/wf-wasm-memory64),
[SpiderMonkey — Is Memory64 actually worth using?](https://spidermonkey.dev/blog/2025/01/15/is-memory64-actually-worth-using.html),
[WebKit bug 300538 (Memory64)](https://bugs.webkit.org/show_bug.cgi?id=300538),
[arXiv — WebGPU dispatch overhead](https://arxiv.org/abs/2604.02344),
[GameGPU — WebGPU ships everywhere, the browser still is not a rendering target](https://en.gamegpu.com/news/soft/webgpu-ships-everywhere-now-the-browser-still-is-not-a-rendering-target)

## 23. 콘솔과 네이티브

- 콘솔에 게임을 내려면 **각 회사의 개발자 프로그램 승인**(엑스박스 ID@Xbox, 닌텐도 개발자 포털, 플레이스테이션 파트너스), **개발 키트(전용 기계)**, **인증 검사**(기술·내용·빠르기 체크리스트)가 필요해요.
  엑스박스가 개인 개발자에게 가장 열려 있고(GDK 무료, 승인되면 개발 키트), 닌텐도·소니는 더 까다로워요.
- 유니티는 콘솔 라이선스가 있어야 콘솔로 내보내고, 고도는 **외부 이식 회사**를 통해요. 웹 게임을 그대로 콘솔에 올리는 길은 없어요.
- 불씨에는 기회가 하나 있어요: 불씨 게임은 **C++(`game.h`)로도 돌고, 파이썬 → C++ 변환기(B8.4)도 있어요**. 그래서 **브라우저 없이 도는 진짜 실행 파일(네이티브)** 로 내보내는 길을 열어 둘 수 있어요.

**그래서 이렇게 정해요**: 운영실에 새 나무 후보 `E4.10` **네이티브·콘솔 (4차, 조건부)** — ① C++ 엔진판으로 윈도우·맥·리눅스 실행 파일, ② 콘솔은 사용자가 그 회사의 승인·개발 키트를 받았을 때 그 회사 도구로 빌드하는 **이식 안내 + 내보낸 C++ 프로젝트**까지. 콘솔 회사의 비밀 도구를 불씨에 넣지는 않아요(계약상 못 넣어요).

출처: [Xbox — Publish your game](https://developer.microsoft.com/games/publish),
[Xbox developer docs](https://devdocs.xbox.com/index.md),
[Xsolla — Score dev kits for Xbox, PlayStation and Nintendo](https://xsolla.com/blog/score-dev-kits-for-xbox-playstation-and-nintendo),
[Game Developer — How to get on consoles as an indie](https://gamedeveloper.com/business/how-to-get-on-consoles-as-an-indie),
[Unity — Console and PC games](https://unity.com/solutions/console-and-pc-games),
[Godot — Console support](https://docs.godotengine.org/en/3.3/tutorials/platform/consoles.html),
[Wikipedia — Game development kit](https://en.wikipedia.org/wiki/Game_development_kit)

## 24. 오버워치에서 하나 더: 플레이어가 만드는 모드(워크숍)

- 오버워치에는 **워크숍**이 있어요. 플레이어가 **규칙 = 사건 + 조건 + 행동**을 쌓아 자기만의 모드를 만들고, **코드로 나눠요**. 조건 여럿은 "모두 맞으면"이고, 플레이어마다 따로 도는 규칙도 있어요. 지도 모양은 못 바꿔요.
- 이건 불씨 A3 블록(사건 시트: 조건 → 행동)과 **같은 모양**이에요. 불씨 계획이 맞는 방향이라는 확인이에요.
- 빠져 있던 것: 불씨로 만든 게임의 **플레이어가** 모드·지도를 만들어 나누는 기능(오버워치급 게임의 라이브 운영에 흔함).

**그래서 이렇게 정해요**: 새 나무 후보 `E8.7` **플레이어 창작 (3차 모드 → 4차 지도)** — 게임 만든 사람이 "플레이어에게 열 블록·값·지도 부품"을 고르면, 게임 안에 작은 A3 블록 편집기·A5 지도 편집기가 들어가고, 만든 것은 코드·파일로 나눠요. 플레이어 창작물은 **블록만**(코드 없음 — 안전), 서버에서 검사(E10).

출처: [Introducing the Overwatch Workshop](https://overwatch.blizzard.com/en-us/news/22938941/introducing-the-overwatch-workshop/),
[Engadget — Overwatch Workshop adds custom options](https://www.engadget.com/2019-04-24-overwatch-custom-games-workshop-scripting-mode.html),
[GameSpot — Overwatch introduces Workshop](https://gamespot.com/articles/overwatch-introduces-workshop-for-custom-game-mode/1100-6466451/),
[Blizzard forums — Workshop syntax wiki](https://us.forums.blizzard.com/en/overwatch/t/wiki-workshop-syntax-script-database/335011)

## 25. 세 번째 조사로 바뀐 것 한눈에

| 어디 | 바뀐 것 |
|---|---|
| B4.1 | 물리 60번·화면 144번 사이 부드럽게 채우기 |
| B4.4 | 빛 종류, 빛 굽기·빛 탐침, 반사 탐침·화면 반사, SSAO, 높이·부피 안개, 블룸·초점 흐림·노출·톤 매핑·LUT, 데칼, TAA·FXAA, 낮은 해상도로 그려 키우기, 컬링, 텍스처 나눠 받기, 하늘. 레이 트레이싱 자리(4차) |
| B4.5 | 몸 종류, 모양, 감지 구역, 관절(경첩·미닫이·공·고정·밧줄·스프링), 래그돌, CCD, 재질(마찰·튕김), 부딪힘 층, 물에 뜨기(4차), 천·부드러운 몸(3차). 물리 = Rapier 확정 |
| B4.6 | 루트 모션, 발 IK, 아무 값이나 움직이기, 맞을 때 물리 섞기, 모션 매칭(3차) |
| B4.8 | 게임패드 진동·자이로 |
| B4.14 (새) | 영상 재생 |
| B5.12 (새) | 상호작용과 스마트 오브젝트 |
| C5.7 | 하늘·안개 셰이더 |
| C6.1 | 뼈대 자동에서 래그돌 몸 관절도 |
| E4.10 (새) | 네이티브·콘솔 (4차, 조건부) |
| E8.7 (새) | 플레이어 창작 (3차 모드 → 4차 지도) |
| A9.8.4 | 메뉴 읽어 주기에 브라우저 말하기(TTS) |
| (그대로) | 개발 차례(0-6.3.1)·일꾼 나눔(다섯 앱)은 이미 맞음 |
