# %% [markdown]
# # 🔧 공구 추천기
# 집에서 가구를 조립하거나 물건을 고칠 때, **작업과 재료**를 고르면 알맞은 공구와 크기, 안전 수칙을 추천해 줍니다.
#
# **사용법**: 셀을 위에서부터 차례대로 실행하고 (`Shift + Enter`), 마지막 셀에서 번호를 입력하세요.

# %% 1. 공구 데이터
TASKS = ["나사", "못", "볼트", "구멍", "자르기", "다듬기"]
MATERIALS = ["나무", "금속", "플라스틱", "벽"]

TOOLS = [
    {"이름": "십자 드라이버",      "작업": "나사",   "재료": "나무 금속 플라스틱", "전동": False, "위험": 1, "머리": "+"},
    {"이름": "일자 드라이버",      "작업": "나사",   "재료": "나무 금속 플라스틱", "전동": False, "위험": 1, "머리": "-"},
    {"이름": "육각 렌치",          "작업": "나사",   "재료": "나무 금속 플라스틱", "전동": False, "위험": 1, "머리": "육각"},
    {"이름": "전동 드릴 드라이버", "작업": "나사",   "재료": "나무 금속 플라스틱", "전동": True,  "위험": 2},
    {"이름": "장도리",             "작업": "못",     "재료": "나무",               "전동": False, "위험": 2},
    {"이름": "펜치",               "작업": "못",     "재료": "나무",               "전동": False, "위험": 1},
    {"이름": "스패너",             "작업": "볼트",   "재료": "나무 금속 플라스틱 벽", "전동": False, "위험": 1},
    {"이름": "몽키 스패너",        "작업": "볼트",   "재료": "나무 금속 플라스틱 벽", "전동": False, "위험": 1},
    {"이름": "송곳",               "작업": "구멍",   "재료": "나무 플라스틱",      "전동": False, "위험": 2},
    {"이름": "드릴 + 목재용 비트", "작업": "구멍",   "재료": "나무",               "전동": True,  "위험": 2},
    {"이름": "드릴 + 철공용 비트", "작업": "구멍",   "재료": "금속 플라스틱",      "전동": True,  "위험": 2},
    {"이름": "해머 드릴",          "작업": "구멍",   "재료": "벽",                 "전동": True,  "위험": 3},
    {"이름": "목공용 톱",          "작업": "자르기", "재료": "나무 플라스틱",      "전동": False, "위험": 2},
    {"이름": "쇠톱",               "작업": "자르기", "재료": "금속 플라스틱",      "전동": False, "위험": 2},
    {"이름": "커터칼",             "작업": "자르기", "재료": "플라스틱",           "전동": False, "위험": 2},
    {"이름": "직소",               "작업": "자르기", "재료": "나무 금속 플라스틱", "전동": True,  "위험": 3},
    {"이름": "사포",               "작업": "다듬기", "재료": "나무 금속 플라스틱", "전동": False, "위험": 1},
    {"이름": "줄",                 "작업": "다듬기", "재료": "금속 플라스틱",      "전동": False, "위험": 1},
    {"이름": "전동 샌더",          "작업": "다듬기", "재료": "나무 플라스틱",      "전동": True,  "위험": 2},
]

SAFETY = {
    "십자 드라이버": "나사에 수직으로 대고 꾹 누르면서 돌리기",
    "일자 드라이버": "날이 미끄러지기 쉬우니 반대 손을 앞에 두지 않기",
    "육각 렌치": "구멍 끝까지 깊이 꽂고 돌리기",
    "전동 드릴 드라이버": "느린 속도로 시작, 다 조여지면 바로 멈추기",
    "장도리": "살살 쳐서 못을 세운 뒤 손을 떼고 세게 치기",
    "펜치": "작은 못만 뽑기, 큰 못은 장도리로",
    "스패너": "볼트에 딱 맞는 치수 쓰기",
    "몽키 스패너": "입을 볼트에 꽉 맞게 조절하기",
    "송곳": "재료를 바닥에 놓고 위에서 누르기",
    "드릴 + 목재용 비트": "보안경 쓰기, 뒤에 버림목 대기",
    "드릴 + 철공용 비트": "보안경·장갑 필수, 천천히 뚫기",
    "해머 드릴": "벽 속 전선 확인, 보안경·마스크 (어른과 함께)",
    "목공용 톱": "재료를 고정하고 톱날 앞에 손 두지 않기",
    "쇠톱": "밀 때만 힘주기, 자른 면은 날카로움",
    "커터칼": "얇은 것만, 몸 바깥쪽으로 여러 번 긋기",
    "직소": "보안경 쓰기, 날이 멈춘 뒤 내려놓기 (어른과 함께)",
    "사포": "거친 80방 → 고운 220방 순서로",
    "줄": "앞으로 밀 때만 갈기",
    "전동 샌더": "마스크 쓰기, 한곳에 오래 대지 않기",
}

# 바로 할 수 없는 조합 → 조언
NOTES = {
    ("나사", "벽"): "벽에는 나사가 바로 안 들어가요. [구멍]으로 구멍을 뚫고 앵커를 끼운 뒤 조이세요.",
    ("못", "벽"): "일반 못은 콘크리트에 안 들어가요. 콘크리트 못이나 앵커를 쓰세요.",
    ("못", "금속"): "금속에는 못을 박을 수 없어요. 볼트·너트를 쓰세요.",
    ("못", "플라스틱"): "플라스틱은 못을 박으면 깨져요. 구멍을 뚫고 나사를 쓰세요.",
    ("자르기", "벽"): "콘크리트 자르기는 전문가에게 맡기세요.",
    ("다듬기", "벽"): "벽은 퍼티를 바르고 사포로 다듬어요. 어른과 함께 하세요.",
}

# 표준 규격표: 지름(mm) → 공구 치수(mm)
HEX_KEY = {3: 2.5, 4: 3, 5: 4, 6: 5, 8: 6, 10: 8}
SPANNER = {4: 7, 5: 8, 6: 10, 8: 13, 10: 17, 12: 19}

# 내 공구함 (우리 집에 맞게 고치기)
MY_TOOLS = ["십자 드라이버", "일자 드라이버", "장도리", "커터칼", "몽키 스패너", "사포"]

print(f"✅ 공구 {len(TOOLS)}개, 내 공구 {len(MY_TOOLS)}개 준비 완료 → 다음 셀을 실행하세요")

# %% 2. 함수


def choose(title, options):
    """한 줄 메뉴를 보여 주고 올바른 번호를 받을 때까지 묻는다"""
    print(f"\n{title}   " + "   ".join(f"{i}) {o}" for i, o in enumerate(options, 1)))
    while True:
        a = input("  > ").strip()
        if a.isdigit() and 1 <= int(a) <= len(options):
            return options[int(a) - 1]
        print(f"  ⚠ 1 ~ {len(options)} 중에서 고르세요.")


def ask_size(title, sizes):
    print(f"\n{title}   " + "  ".join(str(s) for s in sizes))
    while True:
        a = input("  > ").strip()
        if a.isdigit() and int(a) in sizes:
            return int(a)
        print("  ⚠ 위의 숫자 중에서 고르세요.")


def score(tool):
    s = 10
    if tool["이름"] in MY_TOOLS:
        s += 5                 # 이미 있는 공구
    if tool["전동"]:
        s += 3                 # 빠름
    s -= tool["위험"] * 2      # 위험할수록 감점
    return s


def recommend(task, material, power_ok, head):
    found = []
    for t in TOOLS:
        if t["작업"] != task or material not in t["재료"].split():
            continue
        if t["전동"] and not power_ok:
            continue
        if head and t.get("머리", head) != head:
            continue
        found.append(t)
    found.sort(key=score, reverse=True)
    return found[:3]


def size_of(tool, task, material, d):
    name = tool["이름"]
    if task == "나사":
        if name == "육각 렌치":
            return f"{HEX_KEY[d]}mm"
        if name == "일자 드라이버":
            return f"날 폭 {d * 2}mm"
        return "PH1" if d <= 3 else "PH2" if d <= 5 else "PH3"
    if task == "볼트":
        return f"{SPANNER[d]}mm"
    if task == "구멍":
        if material == "나무":
            hole = round(d * 0.7 * 2) / 2      # 나사 지름의 70%
        elif material == "벽":
            hole = d + 2                       # 앵커 자리
        else:
            hole = d + 0.5                     # 볼트가 지나갈 틈
        return f"비트 {hole:g}mm"
    return ""


def pad(text, width):
    """한글은 두 칸을 차지하므로 폭에 맞춰 공백 채우기"""
    w = sum(2 if ord(c) > 0x1100 else 1 for c in text)
    return text + " " * (width - w)


def show(best, task, material, d):
    title = f"{material} · {task}" + (f" {d}mm" if d else "")
    print("\n" + "━" * 52)
    print(f" 🔧 {title}")
    print("━" * 52)
    for rank, t in enumerate(best, 1):
        mark = "⭐" if rank == 1 else "  "
        tool = (t["이름"] + " " + size_of(t, task, material, d)).strip()
        have = "✅ 있음" if t["이름"] in MY_TOOLS else "🛒 없음"
        print(f" {rank}위 {mark} {pad(tool, 30)}{score(t):>2}점  {have}")
        print(f"        {'●' * t['위험']}{'○' * (3 - t['위험'])}  {SAFETY[t['이름']]}")
    print("━" * 52)


print("✅ 함수 준비 완료 → 다음 셀을 실행하고 번호를 입력하세요")

# %% 3. 실행


cart = []
while True:
    task = choose("[작업]", TASKS + ["끝내기"])
    if task == "끝내기":
        break
    material = choose("[재료]", MATERIALS)
    if (task, material) in NOTES:
        print("\n💡", NOTES[(task, material)])
        continue

    head, d = None, None
    if task == "나사":
        head = choose("[나사 머리]", ["+", "-", "육각"])
        d = ask_size("[나사 지름 mm]", list(HEX_KEY))
    elif task == "볼트":
        d = ask_size("[볼트 지름 mm]", list(SPANNER))
    elif task == "구멍":
        d = ask_size("[넣을 나사 지름 mm]", [3, 4, 5, 6, 8, 10])
    power_ok = choose("[전동 공구]", ["사용 가능", "사용 안 함"]) == "사용 가능"

    best = recommend(task, material, power_ok, head)
    if not best:
        print("\n💡 맞는 수동 공구가 없어요. 전동 공구가 필요하니 어른과 함께 하세요.")
        continue
    show(best, task, material, d)
    top = best[0]["이름"]
    if top not in MY_TOOLS and top not in cart:
        cart.append(top)
        print(f" 🛒 '{top}'을(를) 장바구니에 담았어요.")

print("\n🛒 장바구니:", ", ".join(cart) if cart else "비어 있음 – 가진 공구로 충분해요!")
print("⚠ 작업 전 보안경·장갑 챙기기, ●●● 공구는 어른과 함께")
