# %% [markdown]
# # 📚 수행평가 마감 폭탄 해결기
# 수행평가마다 **마감일 · 걸리는 시간 · 배점**을 입력하면, 어떤 순서로 해야 점수를 가장 많이 지킬 수 있는지 계산해 주는 프로그램입니다.
#
# **사용법**: 위에서부터 셀을 하나씩 실행하세요 (`Shift + Enter`). 내 수행평가로 바꾸려면 **[2. 입력]** 셀의 `tasks`를 고치거나 `USE_INPUT = True`로 바꾸세요.

# %% 1. 준비: 라이브러리와 한글 글꼴
import os, subprocess, random, time, itertools
from datetime import date, timedelta
import matplotlib.pyplot as plt
import matplotlib.font_manager as fm
import logging
logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)

FONT = "/usr/share/fonts/truetype/nanum/NanumGothic.ttf"
if not os.path.exists(FONT):
    subprocess.run("apt-get -qq install fonts-nanum > /dev/null", shell=True)
fm.fontManager.addfont(FONT)
fm.fontManager.addfont(FONT.replace("Gothic.ttf", "GothicBold.ttf"))
plt.rc("font", family="NanumGothic")
plt.rc("axes", unicode_minus=False)
print("준비 완료")

# %% 2. 입력: 내 수행평가 목록
START = date(2026, 12, 4)      # 계획을 시작하는 날 (오늘 기준으로 쓰려면 date.today())
WEEKDAY_HOURS = 3              # 평일에 수행평가에 쓸 수 있는 시간
WEEKEND_HOURS = 6              # 주말에 쓸 수 있는 시간

# (과목, 과제 이름, 마감 D-며칠, 걸리는 시간, 배점)
# 마감 D-1 = 내일 제출 → 오늘 하루만 쓸 수 있음
tasks = [
    ("국어", "독서 감상문",      3, 3, 10),
    ("수학", "탐구 보고서",      6, 7, 20),
    ("영어", "에세이",           2, 6, 15),
    ("정보", "프로그래밍 프로젝트", 4, 8, 30),
    ("과학", "실험 보고서",      5, 4, 15),
    ("사회", "모둠 발표 PPT",    7, 5, 20),
    ("한국사", "역사 신문",      9, 4, 10),
    ("음악", "감상문",           2, 2, 5),
    ("체육", "운동 일지",        8, 1, 5),
]

USE_INPUT = False              # True로 바꾸면 직접 입력


def input_tasks():
    print("한 줄에 과제 하나씩 입력하세요. 빈 줄을 입력하면 끝납니다.")
    print("형식: 과목 과제이름 마감(D-) 시간 배점    예) 국어 감상문 3 2 10")
    result = []
    while True:
        line = input("> ").strip()
        if line == "":
            break
        parts = line.split()
        if len(parts) != 5 or not all(p.isdigit() and int(p) > 0 for p in parts[2:]):
            print("  ⚠ 형식이 맞지 않아요. 마감·시간·배점은 1 이상의 숫자로 입력하세요.")
            continue
        result.append((parts[0], parts[1], int(parts[2]), int(parts[3]), int(parts[4])))
    return result


if USE_INPUT:
    tasks = input_tasks()

DAYS = "월화수목금토일"


def day_label(day):
    d = START + timedelta(days=day)
    return f"{d.month}/{d.day}({DAYS[d.weekday()]})"


def hours_on(day):
    d = START + timedelta(days=day)
    return WEEKEND_HOURS if d.weekday() >= 5 else WEEKDAY_HOURS


def capacity(deadline):
    """마감 D-k까지 쓸 수 있는 총 시간 (오늘 ~ 마감 전날)"""
    return sum(hours_on(day) for day in range(deadline))


def name(t):
    return f"{t[0]} {t[1]}"


def pad(text, width):
    """한글은 두 칸을 차지하므로 화면 폭에 맞춰 공백을 채운다"""
    w = sum(2 if ord(c) > 0x1100 else 1 for c in str(text))
    return str(text) + " " * max(0, width - w)


print(f"시작일: {day_label(0)}   평일 {WEEKDAY_HOURS}시간 · 주말 {WEEKEND_HOURS}시간\n")
print(pad("번호", 6) + pad("과제", 26) + pad("마감", 16) + pad("시간", 6) + "배점")
for i, t in enumerate(tasks):
    print(pad(i + 1, 6) + pad(name(t), 26) + pad(f"D-{t[2]} {day_label(t[2])}", 16)
          + pad(f"{t[3]}h", 6) + f"{t[4]}점")
need = sum(t[3] for t in tasks)
have = capacity(max(t[2] for t in tasks))
print(f"\n필요한 시간 {need}시간  vs  마지막 마감까지 쓸 수 있는 시간 {have}시간")
if need > have:
    print(f"→ {need - have}시간이 모자라요. 전부 다 하는 건 불가능합니다!")

# %% 3. 시뮬레이션: 전략대로 한 시간씩 일해 보기


def simulate(tasks, priority, allowed=None):
    """한 시간마다 '우선순위가 가장 높은 과제'를 1시간 한다.
    마감이 지난 과제는 더 이상 할 수 없다 (0점)."""
    n = len(tasks)
    left = [t[3] for t in tasks]
    done = [False] * n
    timeline = []                      # (시간 칸 번호, 과제 번호)
    slot = 0
    last_day = max(t[2] for t in tasks)
    for day in range(last_day):
        for h in range(hours_on(day)):
            can_do = [i for i in range(n)
                      if left[i] > 0 and day < tasks[i][2]
                      and (allowed is None or i in allowed)]
            if can_do:
                i = min(can_do, key=lambda i: priority(tasks[i], i))
                left[i] -= 1
                timeline.append((slot, i))
                if left[i] == 0:
                    done[i] = True
            slot += 1
    score = sum(t[4] for t, ok in zip(tasks, done) if ok)
    wasted = sum(1 for _, i in timeline if not done[i])
    return {"done": done, "score": score, "timeline": timeline, "wasted": wasted}


STRATEGIES = {
    "생각나는 순서대로": lambda t, i: i,
    "짧은 것부터":       lambda t, i: t[3],
    "배점 큰 것부터":    lambda t, i: -t[4],
    "마감 급한 것부터":  lambda t, i: t[2],
}

# %% 4. 핵심 알고리즘: 스마트 플랜 (마감 순서 + 가성비 낮은 과제 포기)


def feasible(tasks, chosen):
    """고른 과제들을 마감 순서로 할 때 모두 마감을 지킬 수 있는가?"""
    used = 0
    for i in sorted(chosen, key=lambda i: tasks[i][2]):
        used += tasks[i][3]
        if used > capacity(tasks[i][2]):
            return False
    return True


def smart_plan(tasks):
    chosen = []
    for i in sorted(range(len(tasks)), key=lambda i: tasks[i][2]):
        chosen.append(i)
        if not feasible(tasks, chosen):
            # 시간이 모자라면 '1시간당 점수'가 가장 낮은 과제를 포기
            worst = min(chosen, key=lambda j: tasks[j][4] / tasks[j][3])
            chosen.remove(worst)
    # 포기한 과제 중 남는 시간에 다시 넣을 수 있는 것은 되살리기
    for i in sorted(range(len(tasks)), key=lambda i: -tasks[i][4]):
        if i not in chosen and feasible(tasks, chosen + [i]):
            chosen.append(i)
    return chosen


def brute_force(tasks):
    """검증용: 모든 조합(2^n가지)을 다 해 보고 가장 높은 점수 찾기"""
    best, best_set = 0, []
    n = len(tasks)
    for r in range(n + 1):
        for comb in itertools.combinations(range(n), r):
            s = sum(tasks[i][4] for i in comb)
            if s > best and feasible(tasks, comb):
                best, best_set = s, list(comb)
    return best, best_set


chosen = smart_plan(tasks)
results = {k: simulate(tasks, p) for k, p in STRATEGIES.items()}
results["스마트 플랜"] = simulate(tasks, lambda t, i: t[2], allowed=set(chosen))
best, _ = brute_force(tasks)
total = sum(t[4] for t in tasks)

print(pad("전략", 20) + pad("점수", 12) + pad("지킨 과제", 12) + "헛수고")
for k, r in results.items():
    print(pad(k, 20) + pad(f"{r['score']} / {total}", 12) + pad(f"{sum(r['done'])}개", 12) + f"{r['wasted']}시간")
print(f"\n완전 탐색으로 찾은 최고 점수: {best}점 → 스마트 플랜 {'✅ 최적!' if results['스마트 플랜']['score'] == best else '❌ 최적 아님'}")

# %% 5. 출력: 하루하루 할 일


def print_daily(tasks, result):
    by_day = {}
    slot = 0
    starts = []
    for day in range(max(t[2] for t in tasks)):
        starts.append(slot)
        slot += hours_on(day)
    for s, i in result["timeline"]:
        day = max(d for d, st in enumerate(starts) if st <= s)
        by_day.setdefault(day, {})
        by_day[day][i] = by_day[day].get(i, 0) + 1
    for day in sorted(by_day):
        print(f"📅 {day_label(day)}  ({hours_on(day)}시간)")
        for i, h in by_day[day].items():
            mark = " ← 오늘 끝내기!" if tasks[i][2] == day + 1 else ""
            print(f"    · {name(tasks[i])} {h}시간{mark}")
    given_up = [name(tasks[i]) for i in range(len(tasks)) if not result["done"][i]]
    if given_up:
        print("\n🏳 포기 추천 (시간 대비 점수가 낮음):", ", ".join(given_up))


print_daily(tasks, results["스마트 플랜"])

# %% 6. 그래프: 전략별 시간표 비교
COLORS = plt.cm.tab10.colors


def draw_timelines(tasks, results):
    fig, ax = plt.subplots(figsize=(13, 4.8))
    names = list(results)
    for row, k in enumerate(names):
        r = results[k]
        for s, i in r["timeline"]:
            ok = r["done"][i]
            ax.barh(row, 1, left=s, color=COLORS[i % 10] if ok else "#dddddd",
                    edgecolor="white", hatch=None if ok else "xx")
    x = 0
    for day in range(max(t[2] for t in tasks)):
        ax.axvline(x, color="#999", lw=0.6)
        ax.text(x + hours_on(day) / 2, -0.75, day_label(day), ha="center", fontsize=8)
        x += hours_on(day)
    ax.set_yticks(range(len(names)), [f"{k}  {results[k]['score']}점" for k in names])
    ax.set_ylim(len(names) - 0.5, -1.1)
    ax.set_xlabel("시간 (1칸 = 1시간)   회색 빗금 = 끝내지 못해 헛수고한 시간")
    ax.set_title("전략별 시간표 비교", fontsize=14, weight="bold")
    handles = [plt.Rectangle((0, 0), 1, 1, color=COLORS[i % 10]) for i in range(len(tasks))]
    ax.legend(handles, [t[0] for t in tasks], loc="upper center", bbox_to_anchor=(0.5, -0.18), ncol=len(tasks), fontsize=9)
    ax.set_xlim(0, x)
    plt.tight_layout()
    plt.show()


draw_timelines(tasks, results)

# %% 7. 그래프: 스마트 플랜 상세 (과제별 진행과 마감선)


def draw_plan(tasks, result):
    fig, ax = plt.subplots(figsize=(13, 5))
    for s, i in result["timeline"]:
        ax.barh(i, 1, left=s, color=COLORS[i % 10], edgecolor="white")
    for i, t in enumerate(tasks):
        dl = capacity(t[2])
        ax.plot([dl, dl], [i - 0.4, i + 0.4], color="red", lw=2.5)
        if not result["done"][i]:
            ax.text(1, i, "포기", va="center", color="#888", fontsize=10)
    x = 0
    for day in range(max(t[2] for t in tasks)):
        ax.axvline(x, color="#ccc", lw=0.6, zorder=0)
        ax.text(x + hours_on(day) / 2, -0.9, day_label(day), ha="center", fontsize=8)
        x += hours_on(day)
    ax.set_yticks(range(len(tasks)), [f"{name(t)} ({t[4]}점)" for t in tasks])
    ax.set_ylim(len(tasks) - 0.5, -1.3)
    ax.set_xlabel("시간 (1칸 = 1시간)   빨간 선 = 마감")
    ax.set_title(f"스마트 플랜: {result['score']}점 / {sum(t[4] for t in tasks)}점", fontsize=14, weight="bold")
    plt.tight_layout()
    plt.show()


draw_plan(tasks, results["스마트 플랜"])

# %% 8. 실험 ①: 무작위 학생 1000명에게 적용해 보기


def random_tasks(n):
    return [("과목", f"과제{i + 1}", random.randint(1, 10), random.randint(1, 7),
             random.choice([5, 10, 15, 20, 30])) for i in range(n)]


random.seed(1)
TRIALS = 1000
ratio = {k: 0 for k in list(STRATEGIES) + ["스마트 플랜"]}
smart_best = 0
for _ in range(TRIALS):
    ts = random_tasks(8)
    best, _ = brute_force(ts)
    for k, p in STRATEGIES.items():
        ratio[k] += simulate(ts, p)["score"] / best
    s = simulate(ts, lambda t, i: t[2], allowed=set(smart_plan(ts)))["score"]
    ratio["스마트 플랜"] += s / best
    smart_best += (s == best)

avg = {k: v / TRIALS * 100 for k, v in ratio.items()}
for k, v in avg.items():
    print(pad(k, 20) + f"최고 점수의 평균 {v:5.1f}%")
print(f"\n스마트 플랜이 완전 탐색과 똑같은 최고 점수를 낸 경우: {smart_best}/{TRIALS}번")

fig, ax = plt.subplots(figsize=(9, 4))
bars = ax.bar(list(avg), list(avg.values()), color=["#bbb"] * 4 + ["#2b7bba"])
ax.bar_label(bars, fmt="%.1f%%")
ax.set_ylim(0, 110)
ax.set_ylabel("최고 점수 대비 (%)")
ax.set_title(f"무작위 상황 {TRIALS}개에서 전략별 평균 성적", fontsize=13, weight="bold")
plt.tight_layout()
plt.show()

# %% 9. 실험 ②: 과제 수가 늘어날 때 걸리는 시간 (완전 탐색 vs 스마트 플랜)
sizes = [4, 6, 8, 10, 12, 14, 16, 18, 20]
t_brute, t_smart = [], []
for n in sizes:
    ts = random_tasks(n)
    a = time.perf_counter(); brute_force(ts); t_brute.append(time.perf_counter() - a)
    a = time.perf_counter(); smart_plan(ts); t_smart.append(time.perf_counter() - a)
    print(f"과제 {n:2}개   완전 탐색 {t_brute[-1]:9.4f}초   스마트 플랜 {t_smart[-1]:.6f}초")

fig, ax = plt.subplots(figsize=(9, 4))
ax.plot(sizes, t_brute, "o-", color="#d9534f", label="완전 탐색 (2^n가지 조합)")
ax.plot(sizes, t_smart, "o-", color="#2b7bba", label="스마트 플랜")
ax.set_yscale("log")
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:g}"))
ax.set_xlabel("과제 수")
ax.set_ylabel("계산 시간 (초, 로그 눈금)")
ax.set_title("과제 수에 따른 계산 시간", fontsize=13, weight="bold")
ax.legend()
plt.tight_layout()
plt.show()
