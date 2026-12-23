"""불씨 AI 연결 (import ai).

    import ai
    print(ai.ask("고양이에 대한 짧은 시를 써 줘"))

    chat = ai.chat("너는 숲 속 마을의 친절한 할머니야. 두 문장 안으로 대답해.")
    print(chat.ask("안녕하세요!"))
    print(chat.ask("버섯은 어디 있어요?"))      # 앞의 대화를 기억해요

열쇠(API 키)는 앱의 서랍 → **AI 연결** 에서 넣어요. 열쇠는 이 기기에만 저장돼요. (아직은 코드에서 열쇠를 읽을 수 있으니 남이 준 코드는 돌리지 마세요.)
실제 요청은 화면 뒤의 JS(js/ai.js)가 보내요. 이 모듈은 질문을 정리해서 넘기고 답을 받아 오기만 해요.

게임(import game) 안에서는 답을 기다리는 동안 화면이 멈추면 안 돼서 ai.ask_later() 를 써요:

    job = ai.ask_later("상인이 할 인사말 하나")
    def update(dt):
        if job.done:
            game.say(job.text, name="상인")
"""
import json as _json

DEFAULT_MAX_TOKENS = 16000
_EFFORTS = ("low", "medium", "high", "xhigh", "max")


class AIError(Exception):
    """AI 에게 묻다가 생긴 문제 (열쇠 없음, 인터넷, 사용량 …)."""


class _State:
    def __init__(self):
        self.backend = None      # JS 쪽: request(json) → json, start(json) → 번호, configured() → bool
        self.in_frame = False    # 게임 프레임 안인지 (runner.py 가 켜고 꺼요)
        self.cache = {}          # input() 다시 실행 때 같은 질문을 또 보내지 않게 (순서, 요청) → 답
        self.calls = 0
        self.jobs = {}           # 번호 → Job (게임 중 ask_later)


_s = _State()


def _backend():
    if _s.backend is None:
        try:
            import _bulssi_ai  # 워커가 등록한 JS 모듈
            _s.backend = _bulssi_ai
        except ImportError:
            raise AIError("이 실행 환경에서는 AI 를 쓸 수 없어요 (불씨 앱 안에서 실행해 주세요).") from None
    return _s.backend


def ready():
    """AI 가 연결돼 있으면 True (설정에 열쇠가 있는지)."""
    try:
        return bool(_backend().configured())
    except AIError:
        return False


def _check_connected():
    if not ready():
        raise AIError("AI 가 연결되지 않았어요. 서랍(☰) → 'AI 연결' 에서 쓸 AI 를 고르고 열쇠를 넣어 주세요.")


def _request(messages, system=None, max_tokens=None, effort=None, model=None):
    if max_tokens is not None and (isinstance(max_tokens, bool) or not isinstance(max_tokens, int) or max_tokens < 1):
        raise ValueError("max_tokens 는 1 이상의 정수예요")
    if effort is not None and effort not in _EFFORTS:
        raise ValueError(f"effort 는 {', '.join(_EFFORTS)} 중 하나예요 (Claude 에서만 써요)")
    req = {"messages": messages, "max_tokens": max_tokens or DEFAULT_MAX_TOKENS}
    if system is not None:
        req["system"] = str(system)
    if effort is not None:
        req["effort"] = effort
    if model is not None:
        req["model"] = str(model)
    return req


def _send_sync(req):
    """멈춰서 답을 기다려요. 같은 실행 안에서 input() 때문에 다시 실행되면 저장해 둔 답을 써요."""
    if _s.in_frame:
        raise AIError("게임이 돌아가는 동안에는 ai.ask() 로 기다릴 수 없어요 (화면이 멈춰요). "
                      "job = ai.ask_later(...) 로 묻고, update() 에서 job.done 이 True 가 되면 job.text 를 쓰세요.")
    _check_connected()
    raw = _json.dumps(req, ensure_ascii=False, sort_keys=True)
    key = (_s.calls, raw)
    _s.calls += 1
    if key in _s.cache:
        out = _s.cache[key]
    else:
        out = _json.loads(str(_backend().request(raw)))
        if "error" not in out:
            _s.cache[key] = out
    if "error" in out:
        raise AIError(out["error"])
    return out.get("text", "")


def _text(prompt):
    if not isinstance(prompt, str):
        prompt = str(prompt)
    if not prompt.strip():
        raise ValueError("빈 질문은 보낼 수 없어요")
    return prompt


def ask(prompt, system=None, max_tokens=None, effort=None, model=None):
    """AI 에게 한 번 묻고 답(글자)을 돌려줘요. 답이 올 때까지 기다려요.
    system: AI 의 역할·말투 (예: "너는 해적이야. 짧게 대답해")
    effort: Claude 에서 얼마나 깊이 생각할지 low/medium/high/xhigh/max (빠른 대화는 "low")
    model: 설정과 다른 모델을 이번만 쓸 때"""
    return _send_sync(_request([{"role": "user", "content": _text(prompt)}], system, max_tokens, effort, model))


class Job:
    """나중에 오는 답 (ai.ask_later). done 이 True 가 되면 text 나 error 를 봐요."""

    def __init__(self, on_done=None):
        self.done = False
        self.text = None
        self.error = None
        self._on_done = on_done

    @property
    def ok(self):
        return self.done and self.error is None

    def _finish(self, out):
        self.done = True
        if "error" in out:
            self.error = out["error"]
        else:
            self.text = out.get("text", "")
        if self._on_done is not None:
            self._on_done(self)

    def __repr__(self):
        if not self.done:
            return "<ai.Job 기다리는 중>"
        return f"<ai.Job 실패: {self.error}>" if self.error else f"<ai.Job 답: {self.text[:30]!r}>"


def _start(req, on_done=None):
    job = Job(on_done)
    if not _s.in_frame:          # 게임 밖(또는 게임 시작 전)이면 그냥 기다려서 받아요
        try:
            job._finish({"text": _send_sync(req)})
        except AIError as exc:
            job._finish({"error": str(exc)})
        return job
    if not ready():
        job._finish({"error": "AI 가 연결되지 않았어요. 서랍(☰) → 'AI 연결' 에서 열쇠를 넣어 주세요."})
        return job
    job_id = int(_backend().start(_json.dumps(req, ensure_ascii=False)))
    _s.jobs[job_id] = job
    return job


def ask_later(prompt, system=None, max_tokens=None, effort=None, model=None):
    """기다리지 않고 묻기 (게임용). 돌려받은 job 의 job.done 이 True 가 되면 job.text 를 써요."""
    return _start(_request([{"role": "user", "content": _text(prompt)}], system, max_tokens, effort, model))


class chat:
    """앞의 대화를 기억하는 대화 상대.

    npc = ai.chat("너는 대장장이야. 무뚝뚝하지만 친절해. 한두 문장으로 말해.")
    print(npc.ask("칼을 고쳐 줄 수 있나요?"))
    """

    def __init__(self, system=None, max_tokens=None, effort=None, model=None):
        self.system = system
        self.max_tokens = max_tokens
        self.effort = effort
        self.model = model
        self.history = []        # [{"role": "user"|"assistant", "content": 글}]
        self.waiting = False

    def _req(self, prompt):
        return _request(self.history + [{"role": "user", "content": _text(prompt)}],
                        self.system, self.max_tokens, self.effort, self.model)

    def ask(self, prompt):
        """말을 걸고 답을 받아요 (기다려요)."""
        answer = _send_sync(self._req(prompt))
        self.history += [{"role": "user", "content": prompt}, {"role": "assistant", "content": answer}]
        return answer

    def ask_later(self, prompt):
        """기다리지 않고 말 걸기 (게임용). 답이 오면 대화 기록에 저절로 들어가요."""
        if self.waiting:
            raise AIError("앞의 답을 아직 기다리고 있어요. job.done 이 된 뒤에 다시 말을 걸어요.")
        req = self._req(prompt)
        self.waiting = True

        def remember(job):
            self.waiting = False
            if job.error is None:
                self.history += [{"role": "user", "content": prompt}, {"role": "assistant", "content": job.text}]

        return _start(req, remember)

    def clear(self):
        """대화 기록 지우기."""
        self.history = []

    def __repr__(self):
        return f"<ai.chat 대화 {len(self.history) // 2}번>"


# ---------- 엔진 안쪽 (runner.py 가 불러요) ----------

def _begin_run(replay):
    """실행할 때마다. input() 다시 실행이면 앞에서 받은 답을 그대로 써요 (같은 질문에 돈을 또 쓰지 않게)."""
    if not replay:
        _s.cache = {}
    _s.calls = 0
    _s.jobs = {}
    _s.in_frame = False


def _deliver(results):
    """게임 프레임마다: 다 온 답들 {번호: {text}|{error}} 을 job 에 넣어요."""
    for job_id, out in (results or {}).items():
        job = _s.jobs.pop(int(job_id), None)
        if job is not None:
            job._finish(out)
