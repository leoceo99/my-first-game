# AI 연결 (A1)

사용자가 고른 AI 를 **자기 열쇠(API 키)** 로 연결해서, 파이썬 코드 안에서 `import ai` 로 쓰는 기능이에요.
게임 속 인물의 대화, 퀴즈 만들기, 코드 도우미처럼 어떤 프로그램에도 쓸 수 있게 일반적으로 만들었어요.

## 쓰는 법

1. 서랍(☰) → **AI 연결** → 회사 고르기 → 열쇠 넣기 → **연결 확인** → **저장**.
2. 코드에서:

```python
import ai

print(ai.ask("고양이에 대한 짧은 시를 써 줘"))

npc = ai.chat("너는 숲 속 마을의 친절한 할머니야. 두 문장 안으로 대답해.", effort="low")
print(npc.ask("안녕하세요!"))
print(npc.ask("버섯은 어디 있어요?"))   # 앞의 대화를 기억해요
```

게임(`import game`) 안에서는 답을 기다리는 동안 화면이 멈추면 안 되니까 `ask_later` 를 써요.

```python
import ai, game

job = ai.ask_later("상인이 할 인사말 하나")
def update(dt):
    global job
    if job and job.done:
        game.say(job.text if job.ok else job.error, name="상인")
        job = None
```

## 명령

| 명령 | 하는 일 |
|---|---|
| `ai.ready()` | 연결돼 있으면 `True` |
| `ai.ask(prompt, system=None, max_tokens=None, effort=None, model=None)` | 한 번 묻고 답(글자)을 돌려줘요. 기다려요 |
| `ai.ask_later(...)` | 같은 인자. 기다리지 않고 `Job` 을 돌려줘요 (게임용) |
| `Job.done` / `.ok` / `.text` / `.error` | 답이 왔는지, 성공했는지, 답, 문제 |
| `ai.chat(system=None, max_tokens=None, effort=None, model=None)` | 앞의 대화를 기억하는 상대. `.ask()`, `.ask_later()`, `.history`, `.waiting`, `.clear()` |
| `ai.AIError` | 열쇠 없음·인터넷·사용량 같은 문제. `try/except ai.AIError` 로 잡아요 |

- `system`: AI 의 역할과 말투.
- `effort`: Claude 에서 얼마나 깊이 생각할지 `low`/`medium`/`high`/`xhigh`/`max`. 빠른 대화는 `"low"`. 다른 회사에서는 무시해요.
- `max_tokens`: 답의 최대 길이. 기본 16000.
- `model`: 설정과 다른 모델을 이번만 쓸 때.

## 회사

| 회사 | 기본 모델 | 주소 |
|---|---|---|
| Claude (Anthropic) | `claude-opus-5-5` (설정에서 `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-2` 고르기) | `api.anthropic.com/v1/messages` |
| OpenAI | `gpt-5-mini` | `api.openai.com/v1/chat/completions` |
| Google Gemini | `gemini-2.5-flash` | `generativelanguage.googleapis.com/v1beta/models/…:generateContent` |
| OpenAI 호환 주소 | 직접 입력 | 직접 입력 (`…/v1` 까지, 예: 내 컴퓨터의 Ollama) |

모델 이름은 설정 창에서 바꿀 수 있어요. OpenAI·Gemini 의 기본 모델 이름은 자주 바뀌니까 안 되면 그 회사의 최신 이름으로 고쳐 써요.

Claude 요청에는:
- `anthropic-version: 2026-10-21`, 브라우저에서 바로 부르기(`anthropic-dangerous-direct-browser-access: true`).
- 생각 깊이는 `output_config.effort`.
- 답에서는 `text` 조각만 모아요 (생각 조각은 버려요). `stop_reason: "refusal"` 이면 한국어로 알려 줘요.
- 받는 모델(`claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5-5`, `claude-fable-5-1`, `claude-fable-5-2`)에는
  **서버 쪽 대신 답하기**를 켜요: `anthropic-beta: server-side-fallback-2026-07-01` + `fallbacks: "default"`.
  안전 장치가 답을 거절하면 서버가 알맞은 다른 모델로 다시 답해요.

## 짜임새

```
화면 (app.js)                       워커 (worker.js)                         파이썬 (py/ai.py)
 서랍 → AI 연결 창 (ai-settings.js)
 localStorage "bulssi.ai" 에 저장
 [실행] → run 메시지에 연결 정보 ──▶ aiConn (이번 실행만)
                                    _bulssi_ai 모듈 (JS)  ◀── request(json) ── ai.ask / chat.ask   (동기 XHR)
                                                          ◀── start(json)   ── ai.ask_later       (fetch, 번호)
                                    게임 프레임마다 data.ai ──────────────────▶ _deliver → Job 완료
```

- **열쇠는 이 기기에만**: 화면의 localStorage 에 저장하고, 실행할 때 워커에게 넘겨요. 워커 JS 가 요청을 보낼 때만 붙이고,
  파이썬에는 질문과 답만 오가요. 워커는 모듈 워커라서 `import js` 로도 `aiConn` 을 볼 수 없어요.
- **회사마다 다른 모양은 `js/ai.js` 한 곳에서**: 파이썬은 `{system, messages, max_tokens, effort, model}` 만 넘기고,
  `buildRequest` 가 회사별 주소·머리말·본문으로, `parseResponse` 가 `{text}` / `{error}` 로 바꿔요.
  HTTP 오류는 `explainHttp` 가 한국어로 풀어요 (401 열쇠, 404 모델 이름, 429 사용량, 5xx 서버).
- **기다리는 질문(`ask`)은 동기 XHR**: 파이썬은 한 줄씩 기다리는 코드라서, 워커 안에서 멈춰서 기다려요 (화면은 안 멈춰요).
  SDK 대신 HTTP 를 직접 쓰는 까닭도 이거예요 (동기 호출이 필요하고, 빌드 단계가 없어요).
- **게임 중 질문(`ask_later`)은 fetch**: 번호를 돌려주고, 답이 오면 다음 프레임의 입력과 함께 파이썬에 넘겨요.
  게임 프레임 안에서 `ai.ask()` 를 부르면 화면이 멈추니까 `ask_later` 를 쓰라는 오류를 내요.
  게임 밖(코드 맨 위)에서 부른 `ask_later` 는 그냥 기다려서 받아요.
- **`input()` 다시 실행과 함께**: `input()` 은 답을 넣고 처음부터 다시 실행해요. 그때 같은 질문을 또 보내면 돈이 들고 답도 바뀌니까,
  (몇 번째 질문, 질문 내용) → 답 을 기억해 두었다가 다시 실행 때는 그 답을 써요. 새로 [실행]하면 지워요.

## 확인한 것 / 아직 모르는 것

- 테스트: `tests/test_ai.py` (가짜 백엔드 11개), `tests/ai.test.mjs` (요청·답 7개),
  브라우저 e2e 1개 (가짜 Claude 주소로 설정 창 → `ask`·`chat`·`input` 다시 실행·게임 중 `ask_later`).
- 진짜 회사 서버에는 아직 보내 보지 않았어요 (열쇠가 필요해요). 처음 연결할 때 **연결 확인** 단추로 확인해요.
- iOS 앱 껍데기(WKWebView) 안에서 회사 서버가 브라우저 요청(CORS)을 받아 주는지는 아직 확인하지 못했어요.
  안 되면 껍데기(Swift/Kotlin)가 대신 요청을 보내 주는 길을 열어요.

## 다음에

- 답을 한 글자씩 흘려 보여 주기(스트리밍) — 대화 상자의 한 자씩 보여 주기와 잘 어울려요.
- 열쇠를 기기 열쇠고리(Keychain/Keystore)에 보관하기 (앱 껍데기).
- 그림 넣어 묻기, 정해진 모양(JSON)으로 답 받기, AI 가 게임 명령을 부르게 하기(도구).
- C/C++ 에서도 같은 `ai` 명령.
