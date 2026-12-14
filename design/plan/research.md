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
