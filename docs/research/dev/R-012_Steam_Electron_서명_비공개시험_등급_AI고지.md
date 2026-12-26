# R-012 Steam의 Electron/Tauri 3D 게임 사례, 윈도우 코드 서명(개인), 비공개 시험 호스팅, 스토어 연령 등급·AI 고지

> 작성 2026-12-26 · 개발 조사 세션 · 상태: **1차(공개 자료 기준, 직접 시험 없음)**. R-006의 후속(총괄 승인 12-23).
> 연결: 출시 채널 결정 R-9.1·R-9.6, 체크리스트 R-2.6(외부 시험 플레이어)·R-6.8(등급 심의)·R-7.11(AI 고지)·T-13.5~T-13.10, T-11.11(실시간 AI 대답 사용 여부, 결정 대기).
> **이 문서는 법률 자문이 아니다.** 등급·세금·AI 고지는 출시 전 공식 안내와 전문가 확인이 필요하다. 어디에도 가입·게시·결제하지 않았다.

## 0. 한 줄 결론
- **Steam + 웹 게임은 Electron + `steamworks.js`가 정석 경로**로 보인다. Tauri는 시스템 웹뷰 때문에 WebGL 확인 대상이 늘고, `steamworks.js`는 **Electron 전용**이라는 이슈 보고와 "Tauri는 스팀웍스 수동 연동 필요"라는 답변이 있다. 단, **Electron으로 출시된 3D 웹 게임의 검증된 사례 목록은 못 찾았다**(CrossCode는 NW.js 기반 HTML5, 나머지는 미검증 일화).
- **Steam AI 고지는 우리에게 "사전 생성(pre-generated)" 항목이 해당될 가능성이 크고, "실시간 생성(live-generated)"은 우리가 실시간 AI 대답을 쓰기로 결정하면 추가된다**(T-11.11 결정 대기). 2026년 1월 개정으로 **플레이어가 소비하는 콘텐츠 중심**이며 개발 편의 도구는 대상에서 빠졌다. 실시간 생성은 **안전장치 설명·게임 안 신고 기능**이 요구된다. → "실시간 AI 대답은 쓰지 않고 시작"(07문서 추천)이면 의무가 가볍다.
- **한국 등급분류**: 2025-11-01부터 PC·콘솔 등급분류 업무가 **민간기관 GCRB**로 이양되었고, **전체~15세는 설문+서약 방식의 간소화 심의(약 이틀)**가 가능해진다고 보도됐다. 우리 게임은 **15~18세 수위(CLAUDE.md 7장)**라서 **18세(청소년이용불가) 해당 시 정식 심의 대상**일 수 있고, 이전 보도의 심의 수수료는 **PC·콘솔 1건 324만 원(부가세 별도)**이었다(현행 금액 **미확인**). **스팀은 해외 사업자라 의무가 없다는 설명**도 있으나, 한국 사업자 등록 여부·한국 판매 방식에 따라 달라진다 → **법적 확인 필수**.
- **윈도우 코드 서명(개인)**: 한국 거주 개인이 쓸 수 있는 경로는 **개인 검증(IV) 인증서(SSL.com 등, 사업자등록 불필요, 신분증 확인, 키는 하드웨어 토큰 또는 클라우드 서명)**가 유력하다. Azure Artifact Signing은 개인은 **미국·캐나다만**(R-006). 서명 직후에도 **SmartScreen 평판은 시간이 지나야** 쌓인다. 인증서 기본 연간 가격은 이번에 **못 찾았다**(토큰 포함 $379부터 표시).
- **비공개 시험 호스팅**: **itch.io의 "제한(Restricted) + 비밀번호"**(주소에 `?password=`를 붙여 전달 가능), **초안(Draft) 비밀 링크**가 비용 0원 경로다. Cloudflare Access는 무료로 **50명까지** 접근 제어가 가능하나, Pages 미리보기를 보호하는 구성은 **미확인**.

## 1. 조사 범위와 방법
- 범위: ① Steam에 Electron/Tauri 웹 게임을 내는 방법과 사례 ② 윈도우 코드 서명 개인 경로 ③ 무료 비공개 시험 호스팅 ④ 스토어별 연령 등급·AI 고지(Steam·한국 등급·Google Play·Apple).
- 방법: 공개 웹 검색 요약. 공식 문서를 직접 열람하지 못한 것은 "미확인"으로 표시(보도·블로그는 2차 자료).
- 한계: 한국 등급 제도는 최근 개편 중이라 기사 시점이 섞여 있다. 개인 개발자 적용 조건·현행 수수료는 확정하지 못했다.

## 2. 발견

### 2-1. 사례·수치 모음
| # | 사례 | 사실·수치 | 출처 | 우리에게 의미 |
|---|---|---|---|---|
| 1 | three.js 게임을 Steam에 내는 방법 안내: **Electron이 가장 안전한 시작**(모든 플레이어가 같은 Chromium), 단점은 **가장 큰 다운로드**. **Tauri는 WebGL이 3개 엔진(플랫폼별 웹뷰)을 시험**해야 함 | 정성 | Summer Engine 안내 | R-006 결론과 일치 |
| 2 | **`steamworks.js`**: HTML/JS·Node 앱용 Steamworks 구현, 데스크톱은 **Electron에서만** 동작한다는 이슈 보고. 오래된 대안 **Greenworks는 최선 수준 유지보수** | 도구 상태 | npm, GitHub 이슈 | 업적·클라우드·오버레이 연동은 Electron 쪽에서 |
| 3 | Tauri는 스팀웍스를 **수동 연동**해야 한다(내장 지원 없음) | 보고 | GDevelop 포럼 | Tauri 선택 시 추가 개발 |
| 4 | 스팀 **오버레이**: `steamworks.js` README는 `electronEnableSteamOverlay`를 main.js 끝에서 호출하라고 안내, 다른 개발자는 "Electron 게임에서 오버레이가 기본으로 안 된다"고 보고(오래된 글일 수 있음) | 보고 상충 | README, 포럼 | 실기 시험 항목 |
| 5 | **CrossCode**(HTML5 게임)는 NW.js로 Steam 출시, Reddit에서 "Slapshot은 three.js로 만들었다"는 일화(미검증). **SteamDB가 Electron 컨테이너 게임 목록을 유지** | 사례(일화) | 포럼, SteamDB | 구체 3D 사례는 SteamDB 목록에서 확인 가능(이번에 열람 못 함) |
| 6 | **Steam AI 고지(2026-01 개정)**: **사전 생성**(개발 중 AI 도구로 만든 미술·코드·소리 등)과 **실시간 생성**(게임 중 생성)을 구분, **플레이어가 소비하는 콘텐츠 중심**(백엔드 효율 도구는 제외). 사전 생성은 출시 전 심사에서 비-AI와 같게 평가하고 **불법·침해 콘텐츠 없음·마케팅 자료와 일치**를 서약. 실시간 생성은 **안전장치 설명** + **게임 안 신고 오버레이** | 정책 | PC Gamer, GamingOnLinux, GosuGamers, VGC | 우리 에셋의 AI 사용 이력을 기록해야 서약 가능 |
| 7 | 실시간 생성 **성인용 성적 콘텐츠는 불가**(Valve가 현재 출시 불가) | 제한 | 위 보도 | 우리는 15~18세 수위라 직접 해당 낮으나, 실시간 AI를 쓰면 안전장치 설계 필요 |
| 8 | **Steam 콘텐츠 설문(Steam 자체 설문)**: 인도네시아 판매에는 설문 제출 필수, **독일은 2024-11-15부터 유효한 연령 등급이 없으면 상점에 안 보임**. IARC 경유 USK 등급은 Steam에 제출하지 말 것 | 정책 | Steamworks 문서 | 해외 판매 지역별 요건 확인 필요 |
| 9 | **한국 등급분류**: **2025-11-01부터 PC·콘솔은 민간기관 GCRB**가 담당(성인게임·아케이드는 게임위), 모바일까지 확대 보도(2026-11). **간소화 심의**: 설문+서약, **약 2일**, 전체~15세 | 제도 개편 | 디지털데일리, 비즈워치, 게임메카 | 15세 이하면 간단, 18세는 정식 심의 |
| 10 | **게임위 심사 수수료(2025-10 보도)**: PC·콘솔 1건 **324만 원(부가세 별도, 포함 356.4만 원)**. 개편으로 인상 가능성 보도(시점 불명) | 금액 | 디지털데일리, 게임메카 | **현행 금액은 공고로 재확인**. 한국 출시를 고려하면 예산 항목 |
| 11 | **스팀 등 해외 사업자**는 국내 사업 목적 사업자등록이 없어 등급 의무가 없다는 설명, 다만 한글화 게임 138종 중 등급 받은 것 60개(43.5%)라는 지적(과거 보도) | 과거 보도 | 뉴스핌·게임메카 | 제도 해석이 바뀔 수 있음 → 법적 확인 |
| 12 | **Google Play AI 생성 콘텐츠 정책**: 텍스트·음성·이미지 프롬프트로 콘텐츠를 만드는 앱 대상, **게임 안 신고 기능** 필요, 테스트 문서화 | 정책 | Google Play 도움말 | 실시간 AI를 쓰면 해당, 사전 생성 에셋은 별도 설명 필요 여부 **미확인** |
| 13 | **Apple 앱 심사 지침 개정(2025-11)**: 개인 데이터를 **제3자 AI에 공유**할 때 고지·동의 필요. 온디바이스 AI는 별도 고지 대상이 아니라는 해석과 불명확하다는 평이 공존 | 정책 | TechCrunch, TechRepublic 등 | 우리의 기기 안 매칭(R-001)은 데이터를 보내지 않음 → 가장 유리한 구조 |
| 14 | **코드 서명 개인 경로**: SSL.com **IV**는 사업자등록 불필요, **정부 발급 신분증 확인**, 키는 **FIPS 인증 하드웨어 토큰 또는 클라우드 서명**(토큰 포함 $379부터·자체 HSM $500부터 표시), SmartScreen 평판은 서명 후 시간이 걸림. 인증서 자체의 기본 연간 가격은 **못 찾음** | 가격 일부 | SSL.com 안내 | 서명은 "첫해 $수백" 수준일 수 있음(어림, 확인 필요) |
| 15 | **itch.io 비공개 시험**: **초안(Draft)=편집자와 비밀 링크 소지자만**, **제한(Restricted)+비밀번호**는 검색·목록·외부 색인에 노출 안 됨, **주소에 `?password=`**로 전달 가능, 초안은 HTML5에서 되지만 다운로드형은 안 됨(커뮤니티 설명) | 기능 | itch.io 공식 문서 | 비용 0원 비공개 시험의 현실적 경로 |
| 16 | **Cloudflare Access 무료 플랜 50명까지**(0달러, 포럼·이메일 로그인류 지원) — Pages 미리보기 보호 구성은 **미확인** | 한도 | Cloudflare 요금 | 대안. 공개 주소 문제를 푸는 후보 |
| 17 | R-006: Steam 게임당 $100(매출 $1,000 후 정산), 수수료 기본 30%, Apple 연 $99, Google Play 1회 $25 | 비용 | 공식 | 합계표 유지 |

### 2-2. 우리 프로젝트에 대입
- **AI 사용 이력**: CLAUDE.md상 에셋은 CC0·상업 이용 가능, 코드·문장·동작·질감은 팀(에이전트)이 직접 제작 → 대부분 **사전 생성(AI 도구로 만든 것)**으로 분류될 가능성이 크다. 스토어 서약 시 **"불법·침해 없음, 마케팅과 일치"**를 확인할 근거(에셋 출처 기록, 라이선스 장부)가 필요 → `assets/LICENSES.md`(아직 없음, R-006)와 **AI 사용 기록**을 함께 두는 것이 안전.
- **실시간 AI 대답(T-11.11)**: 쓰지 않으면 "실시간 생성" 항목이 없다. 쓰면 Steam은 안전장치 설명·신고 기능, Google Play도 신고 기능, Apple은 제3자 AI로 개인 데이터를 보내면 고지·동의가 필요하다. → **결정 전에 이 비용을 디렉터에게 함께 알릴 가치가 있다.**
- **연령 등급**: 15~18세 수위 설계(CLAUDE.md 7장), 잔혹도 8~10단계는 "진짜 잔혹·절망". **한국 등급분류에서 18세(청소년이용불가) 판정 가능성**이 있고, 이 경우 간소화가 아닌 정식 심의 경로다(보도 기준, 확인 필요).

## 3. 우리 게임에 쓰는 법 (선택지, 코드 구조 수준)
> R-006의 `desktop/`(Electron) 구조 위에 얹는다. 외부 의존 추가와 계정 가입은 **디렉터 승인 뒤**.

**공통 구조(제안)**
| 파일 | 역할 |
|---|---|
| `desktop/steam.cjs` (신규) | `steamworks.js` 초기화(없거나 Steam이 꺼져 있어도 게임은 돌아가게), 업적·클라우드 저장 연결, 오버레이 활성(`electronEnableSteamOverlay`). Steam이 없는 환경(itch·웹)에서는 아무 일도 하지 않는 빈 구현 |
| `game/src/engine/platform.ts` (R-006 신규) | `Platform.achievements.unlock(id)`·`Platform.cloud` 같은 **추상 인터페이스**. 웹은 무시, 데스크톱은 `desktopApi`로 |
| `game/src/sim/achievements.ts` (신규, 순수) | 업적 조건을 **데이터 파일**(`game/data/achievements.json`)로 선언·판정(엔딩 도감과 같은 방식). 스토어와 무관하게 게임 안에서 동작 |
| `desktop/electron-builder.yml` (R-006) | `win.sign` 항목은 **환경 변수로 인증서 정보를 받게**(저장소에 비밀 없음). 서명 없는 내부 빌드와 서명 빌드를 구분 |
| `desktop/steam/` (신규, **형식 미확인**) | Steam 업로드용 빌드 스크립트(steamcmd 입력 파일). 공식 문서 확인 후 작성 |
| `docs/legal/AI_사용_기록.md` (신규 제안, 총괄 허락 필요) | 에셋·문장·코드별 **출처·AI 사용 여부·라이선스** 표. `game/scripts/provenance.mjs`가 `assets/LICENSES.md`와 합쳐 스토어 설문용 요약을 출력 |
| `docs/legal/등급_자료.md` (신규 제안, 검증·출시 담당과 협의) | 등급 설문 답변 근거: 폭력·잔혹 단계표(1~10), 성적 내용, 도박, 약물, 언어, 실시간 생성 여부. 모든 스토어 설문이 같은 근거를 쓰게 |
| `game/scripts/deploy-itch.mjs` (신규, **승인 후**) | itch.io 업로드 도구(butler) 호출 래퍼. 키는 환경 변수, 저장소에 넣지 않음. 승인 전에는 만들지 않음 |

**안 A (추천): 서명·스토어 없이 "시험 단계 비공개 배포" 먼저**
- 채팅 링크(단일 HTML) 유지 → 외부 시험이 필요해지면 **itch.io 제한+비밀번호**(비용 0원, 승인 후). 서명·Steam·앱스토어는 출시 방향 결정 뒤.
- 시험: itch 제한 페이지에서 모바일 포함 접속, `?password=` 링크 동작(커뮤니티 보고 확인 필요).

**안 B: PC 출시 준비 — Electron + steamworks.js**
- 안 A의 `desktop/` + `steam.cjs`. **먼저 Steam 없이 실행되는 껍데기**(R-006 측정용)를 만들고, 업적 연동은 Steam 파트너 계정(게임당 $100) 개설 후. 서명은 IV 인증서(약 $수백/년, 확인 필요) 또는 서명 없이 시험.
- 장점: 검증된 경로. 단점: 용량(약 200MB+), 서명·업데이트·오버레이 시험 부담.

**안 C: Tauri로 Steam** — `steamworks.js` 미지원이라 비추천(수동 연동).

**안 D: 한국 출시 시 등급분류** — `docs/legal/등급_자료.md`를 근거로 GCRB 설문 경로 확인. 수수료·범위는 공고 확인 후 디렉터 승인(비용 발생).

**안 E: AI 고지 대응** — 안 A의 `AI_사용_기록.md`를 만들어 두고, 실시간 AI(T-11.11)는 **쓰지 않는 것을 기본**으로 하되 쓰게 되면 안전장치·신고 기능·고지 계획을 별도 설계.

**권장 실행 순서(제안, 결정 아님)**: ① `AI_사용_기록`·`LICENSES` 장부(총괄 허락) → ② 안 A의 시험 단계 비공개 배포 방식 확정(승인) → ③ 출시 채널 결정(R-9.1) 후 안 B → ④ 한국 출시 여부 결정 후 안 D.

## 4. 주의
- **법률 자문 아님.** 한국 등급 제도(GCRB 이양·간소화 심의 범위·수수료)와 해외 판매 지역별 요건은 시기·사업자 형태에 따라 달라진다.
- **디렉터에게 확인이 필요한 사실**(추천 질문): ① 사업자 등록 여부(개인 개발자 vs 개인사업자·법인) ② 한국에서 판매할 계획 ③ 코드 서명 예산 ④ 실시간 AI 대답 사용 여부(T-11.11).
- **외부 게시·가입·결제 금지 원칙**: 이번에는 어떤 서비스에도 가입하지 않았고 결제하지 않았다.
- **라이선스**: `steamworks.js`·Greenworks·butler·electron-builder 등의 라이선스는 **원본 확인 전 미확인**. 코드를 가져오지 않았다.
- **개인정보**: 서명 인증서 신청은 신분증 제출이 필요하다 — 실행은 디렉터가 직접 해야 한다.

## 5. 자기 비판 검토 — 이 조사의 약점 3개와 보강한 것
1. **약점: 한국 등급분류 정보가 뉴스(시점 혼재)에 의존하고 개인 개발자 적용 조건·현행 수수료가 불확실하다.** → 보강: 확인된 것(민간 이양 시행일, 간소화 심의 대상 범위)과 **확인 못 한 것(현행 수수료, 개인 적용, 해외 사업자 해석)**을 표와 4절에서 분리하고 "법적 확인 필수"로 못박았다. 디렉터에게 물어야 할 사실 4가지를 정리했다.
2. **약점: Steam에서 실제로 성공한 Electron 3D 웹 게임의 검증된 사례와 오버레이·업적 연동 경험담이 부족하다.** → 보강: 확인된 사실(steamworks.js의 Electron 전용성, Tauri 수동 연동)과 일화(Slapshot 등)를 구분하고, 가장 확실한 해결책으로 **Steam 없이 도는 껍데기를 먼저 만들어 측정**하는 순서를 제안했다(설치·계정 개설이 필요한 시험은 승인 후). SteamDB의 Electron 목록 열람은 후속.
3. **약점: 코드 서명 개인 가격과 한국 거주자의 실제 경로가 확정되지 않았다(인증서 기본 연간 가격 미확인).** → 보강: 확인된 조건(사업자 불필요, 신분증 확인, 키 보관 방식, SmartScreen 평판 시간)을 적고 R-006의 비용 합계표에 "서명 첫해 수백 달러 가능성(어림, 확인 필요)"으로만 반영했다. 서명 없는 내부 시험을 먼저 하도록 순서를 두어 **결정 지연의 비용을 줄였다.**
- **아직 못 푼 것**: Steam 빌드 업로드 형식, Google Play·Apple의 사전 생성 AI 에셋 고지 의무의 정확한 범위, Cloudflare Access로 Pages 보호 가능 여부, 일본·유럽 등급(PEGI·CERO) 경로.

## 6. 출처 목록
- Steam·Electron: [three.js 게임을 Steam에 내는 방법(Summer Engine)](https://www.summerengine.com/make-great-games/threejs-game-on-steam) · [steamworks.js(npm)](https://www.npmjs.com/package/steamworks.js) · [steamworks.js 이슈 #71](https://www.github.com/ceifa/steamworks.js/issues/71) · [GDevelop 포럼: Tauri 스팀 업적](https://forum.gdevelop.io/t/implementing-steam-achievements-with-tauri/73202) · [SteamDB: Electron 컨테이너](https://steamdb.info/tech/_/Electron) · [Electron으로 웹 게임 Steam 출시(DEV)](https://dev.to/jacklehamster/publish-your-web-game-to-steam-using-electron-670) · [Babylon 포럼: 데스크톱 런타임 경험](https://forum.babylonjs.com/t/your-experience-with-desktop-runtimes/63031) · [Electron Steam 노트](https://github.com/JamesMoulang/electron-steam-notes)
- AI 고지: [PC Gamer: Steam AI 고지 양식 개정](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/) · [GamingOnLinux](https://gamingonlinux.com/2026/01/valve-tweak-steam-ai-disclosure-form-for-developers-to-clarify-its-for-content-consumed-by-players) · [GosuGamers](https://www.gosugamers.net/entertainment/news/77861-steam-revises-ai-policy-while-keeping-generative-content-disclosure-intact) · [VGC](https://www.videogameschronicle.com/news/steam-pages-will-now-disclose-which-games-use-ai-generated-content/) · [Google Play: AI 생성 콘텐츠 정책](https://support.google.com/googleplay/android-developer/answer/14094294) · [Apple 앱 심사 지침](https://developer.apple.com/app-store/review/guidelines/) · [TechCrunch: Apple 개정(2025-11)](https://techcrunch.com/2025/11/13/apples-new-app-review-guidelines-clamp-down-on-apps-sharing-personal-data-with-third-party-ai)
- 등급: [Steamworks 콘텐츠 설문(독일)](https://partner.steamgames.com/doc/gettingstarted/contentsurvey/germany) · [Steamworks 콘텐츠 설문(인도네시아)](https://partner.steamgames.com/doc/gettingstarted/contentsurvey/indonesia) · [게임위 청불 등급분류 민간 이양(디지털데일리)](https://www.ddaily.co.kr/page/view/2025103115000279592) · [비즈워치(2026-11)](https://news.bizwatch.co.kr/article/mobile/2026/11/03/0019) · [게임메카: 등급 기사](https://www.gamemeca.com/view.php?gid=524845) · [IARC(위키)](https://en.Wikipedia.com/wiki/International_Age_Rating_Coalition)
- 서명·비공개 호스팅: [SSL.com IV 코드 서명(한국어)](https://www.ssl.com/ko/%EC%A0%9C%ED%92%88/%EC%86%8C%ED%94%84%ED%8A%B8%EC%9B%A8%EC%96%B4-%EB%AC%B4%EA%B2%B0%EC%84%B1/%EC%BD%94%EB%93%9C-%EC%84%9C%EB%AA%85/iv/) · [SSL.com IV](https://ssl.com/products/software-integrity/code-signing/iv/) · [itch.io 접근 제어 문서](https://www.itch.io/docs/creators/access-control) · [itch.io 포럼: 가시성 설정](https://itch.io/t/56244/visibility-options-publishing) · [Cloudflare 요금(Access 50명)](https://blog.cloudflare.com/teams-plans)
- 우리 쪽(읽기만): `docs/research/dev/R-006_웹_무료_배포와_PC앱_포장_비교.md`, `CLAUDE.md`(수위·에셋 원칙), `docs/P0_작업전수조사/08_검증_현지화_출시.md`(R-6.8·R-7.11·R-9.x)
