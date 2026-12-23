// 기획실 A2.8 표 틀 — 공통 틀, 1차 장르 틀, 틀 넣기, 내 틀. 예시 이름은 모두 지어낸 것이에요.
// 나뭇가지: design/plan/branches/A-design/A2.8.md
import {
  createTable, addColumn, appendRows, getTable, getRow, putTable, parseValue, freeName, newId,
} from "./tables.js";
import { formulaUses } from "./formula.js";
import { newCurve } from "./curve.js";
import { commit } from "./rules.js";

export const MAX_MY_TEMPLATES = 50;
export const MAX_TEMPLATE_ROWS = 500;

// 칸: c(이름, 종류, 설명, 더 적을 것)
const c = (name, type, desc, extra = {}) => ({ name, type, desc, ...extra });
const need = { required: {} };
const atLeast = (min, max) => ({ required: {}, range: { min, ...(max !== undefined && { max }) } });
const title = c("이름", "text", "코드에서 이 이름으로 읽어요", { rules: { required: {}, unique: {} } });
const num = (name, desc, min = 0, extra = {}) => c(name, "int", desc, { default: min, rules: atLeast(min), ...extra });
const dec = (name, desc, min = 0, extra = {}) => c(name, "number", desc, { default: min, rules: atLeast(min), ...extra });
const pick = (name, desc, options) => c(name, "select", desc, { options, default: options[0], rules: need });
const link = (name, desc, refKey) => c(name, "ref", desc, { refKey });

// 틀: { name, columns, rows(칸 차례대로의 값) }
const T = (name, columns, rows) => ({ name, columns, rows });

export const TEMPLATES = {
  character: T("캐릭터", [title, num("체력", "맞으면 줄어요", 1), dec("빠르기", "1초에 가는 칸"), dec("점프_높이", "뛰어오르는 높이")],
    [["달토끼", 100, 5, 7], ["바위곰", 180, 3, 4], ["바람새", 70, 8, 9]]),
  item: T("아이템", [title, pick("종류", "어떤 물건인지", ["회복", "장비", "열쇠"]), num("값", "살 때의 값"), c("설명", "longtext", "가방에서 보이는 글")],
    [["달빛 물약", "회복", 30, "체력을 채워요"], ["낡은 방패", "장비", 120, "한 번 막아 줘요"], ["구리 열쇠", "열쇠", 0, "문을 열어요"]]),
  enemy: T("적", [title, num("체력", "맞으면 줄어요", 1), num("피해", "부딪히면 주는 피해"), dec("빠르기", "1초에 가는 칸")],
    [["먼지 뭉치", 20, 5, 2], ["가시 버섯", 35, 8, 0], ["깡통 로봇", 80, 12, 1.5]]),
  level: T("레벨_경험치", [title, c("경험치", "curve", "레벨마다 필요한 경험치", {
    curve: newCurve({ min: 1, max: 50, ymin: 0, ymax: 5000, points: [{ x: 1, y: 0 }, { x: 20, y: 900 }, { x: 50, y: 5000 }] }),
  })], [["기본"], ["빠른 성장"], ["느린 성장"]]),
  drop: T("드롭", [title, link("아이템", "떨어지는 물건", "item"), dec("확률", "떨어질 확률", 0, { unit: "%", rules: atLeast(0, 100) })],
    [["흔한 상자", "달빛 물약", 60], ["드문 상자", "낡은 방패", 15], ["열쇠 상자", "구리 열쇠", 5]]),
  shop: T("상점", [title, link("아이템", "파는 물건", "item"), num("값", "파는 값"), num("재고", "남은 수")],
    [["물약 칸", "달빛 물약", 35, 10], ["방패 칸", "낡은 방패", 150, 1], ["열쇠 칸", "구리 열쇠", 50, 3]]),

  stage: T("단계", [title, num("시간", "제한 시간(초)"), num("별", "모을 별의 수")],
    [["풀밭 길", 90, 3], ["구름 다리", 120, 4], ["동굴 끝", 150, 5]]),
  door: T("문과_열쇠", [title, link("열쇠", "이 문을 여는 물건", "item"), c("잠김", "bool", "처음에 잠겨 있는지", { default: true })],
    [["서재 문", "구리 열쇠", true], ["정원 문", "구리 열쇠", false], ["지하 문", "구리 열쇠", true]]),
  weapon: T("무기", [title, num("피해", "한 발의 피해", 1), dec("연사", "1초에 쏘는 수", 0.1, { unit: "/초" }), num("탄창", "한 번에 담는 수", 1)],
    [["물방울 총", 19, 10, 25], ["콩알 대포", 60, 1.2, 6], ["번개 활", 40, 2, 12]]),
  wave: T("물결", [title, link("적", "나오는 적", "enemy"), num("수", "나오는 수", 1), dec("간격", "나오는 간격(초)")],
    [["첫 물결", "먼지 뭉치", 5, 1], ["둘째 물결", "가시 버섯", 8, 0.8], ["큰 물결", "깡통 로봇", 3, 2]]),
  moveframe: T("기술_프레임", [title, num("시작", "맞기 전 프레임", 1, { rules: atLeast(1, 120) }),
    num("지속", "맞는 프레임", 1, { rules: atLeast(1, 120) }), num("회복", "돌아오는 프레임", 0, { rules: atLeast(0, 120) }),
    num("피해", "맞으면 주는 피해")],
    [["짧은 손", 4, 3, 8, 8], ["긴 발", 9, 4, 16, 14], ["올려치기", 6, 5, 22, 18]]),
  room: T("방", [title, pick("종류", "방의 종류", ["싸움", "보물", "쉼터"]), num("적_수", "나오는 적의 수")],
    [["거미줄 방", "싸움", 4], ["반짝 창고", "보물", 0], ["모닥불 자리", "쉼터", 0]]),
  puzzleStage: T("퍼즐_단계", [title, num("가로", "판의 가로 칸", 1), num("세로", "판의 세로 칸", 1), num("이동_수", "쓸 수 있는 이동", 1)],
    [["첫걸음", 5, 5, 20], ["꼬인 길", 6, 6, 18], ["마지막 매듭", 8, 8, 25]]),
  piece: T("조각", [title, c("색", "color", "조각의 색", { default: "#ffffff" }), num("점수", "없애면 얻는 점수")],
    [["빨강 구슬", "#e05050", 10], ["파랑 구슬", "#5070e0", 10], ["무지개 구슬", "#f0d040", 50]]),
  card: T("카드", [title, num("비용", "내는 데 드는 힘"), pick("종류", "카드 종류", ["공격", "수비", "기술"]),
    c("효과", "group", "카드를 내면 일어나는 일", {
      columns: [c("종류", "select", "", { options: ["피해", "방어", "화상"] }), c("값", "int", "")],
    })],
    [["불화살", 3, "공격", [{ "종류": "피해", "값": 4 }, { "종류": "화상", "값": 2 }]],
      ["나무 방패", 1, "수비", [{ "종류": "방어", "값": 5 }]], ["작은 불씨", 0, "기술", [{ "종류": "화상", "값": 1 }]]]),
  song: T("곡", [title, num("빠르기", "1분에 박 수", 1), num("길이", "초", 1)],
    [["반딧불 행진", 100, 90], ["비 오는 창가", 76, 120], ["별똥 달리기", 140, 75]]),
  note: T("노트", [title, link("곡", "어느 곡의 노트인지", "song"), dec("박", "몇 번째 박", 0), num("줄", "몇 번째 줄", 1)],
    [["시작 노트", "반딧불 행진", 1, 1], ["둘째 노트", "반딧불 행진", 2, 2], ["셋째 노트", "반딧불 행진", 2.5, 3]]),
  person: T("인물", [title, c("이름_색", "color", "대사의 이름 색", { default: "#ffffff" }), c("소개", "longtext", "인물 소개")],
    [["하늘", "#60a0f0", "편지를 나르는 아이"], ["솔", "#60c080", "숲을 지키는 이"], ["모루", "#c09060", "대장간 주인"]]),
  face: T("표정", [title, link("인물", "누구의 표정인지", "person"), c("그림", "asset", "표정 그림", { assetKind: "그림" })],
    [["하늘 웃음", "하늘", null], ["솔 놀람", "솔", null], ["모루 찌푸림", "모루", null]]),
  goods: T("물건", [title, num("원가", "들여오는 값"), num("파는_값", "파는 값")],
    [["사과 빵", 3, 6], ["꿀 차", 2, 5], ["호두 과자", 4, 9]]),
  customer: T("손님", [title, link("좋아하는_물건", "자주 사는 물건", "goods"), num("기다림", "기다리는 시간(초)", 1)],
    [["느긋한 할머니", "꿀 차", 60], ["바쁜 배달부", "사과 빵", 20], ["동네 아이", "호두 과자", 40]]),
  price: T("값", [title, num("처음_값", "게임을 시작할 때의 값"), dec("오름_비율", "살 때마다 오르는 비율", 1)],
    [["가게 넓히기", 100, 1.5], ["오븐 늘리기", 60, 1.3], ["점원 뽑기", 200, 2]]),
};

export const COMMON_TEMPLATES = ["character", "item", "enemy", "level", "drop", "shop"];

export const GENRE_TEMPLATES = {
  "2D 플랫폼": ["character", "enemy", "stage"],
  "모험": ["item", "enemy", "door"],
  "2D 슈팅": ["weapon", "enemy", "wave"],
  "2D 격투": ["moveframe"],
  "로그라이크": ["item", "enemy", "drop", "room"],
  "퍼즐": ["puzzleStage", "piece"],
  "카드 대전": ["card"],
  "리듬": ["song", "note"],
  "비주얼노벨": ["person", "face"],
  "작은 경영": ["goods", "customer", "price"],
};

/** 새 표 창의 목록. 장르 없는 게임은 "이 장르"를 숨겨요. */
export function templateMenu(genre, myTemplates = []) {
  const list = (keys) => keys.map((key) => ({ key, name: TEMPLATES[key].name }));
  return {
    common: list(COMMON_TEMPLATES),
    genre: genre in GENRE_TEMPLATES ? list(GENRE_TEMPLATES[genre]) : null,
    mine: myTemplates.map((t) => t.name),
  };
}

/** 이 틀을 만들 때 같이 만들 표(참조하는 틀 가운데 아직 없는 것). */
export function neededTemplates(project, key) {
  return TEMPLATES[key].columns.filter((col) => col.refKey && !getTable(project, TEMPLATES[col.refKey].name))
    .map((col) => col.refKey);
}

/** 표 하나를 틀에서. 참조하는 표가 없으면 같이 만들어요. */
function makeFromTemplate(project, key, made) {
  const tpl = TEMPLATES[key];
  let next = project;
  const refs = {};
  for (const col of tpl.columns.filter((col) => col.refKey)) {
    let target = getTable(next, TEMPLATES[col.refKey].name);
    if (!target) {
      next = makeFromTemplate(next, col.refKey, made);
      target = made.at(-1);
    }
    refs[col.name] = target.id;
  }
  const created = createTable(next, tpl.name, { columns: [] });
  next = created.project;
  let table = created.table;
  for (const { refKey, ...def } of tpl.columns) {
    const r = addColumn(table, refKey ? { ...def, refTable: refs[def.name] } : def, { project: next });
    if (!r.ok) throw new Error(`${tpl.name}: ${r.message}`);
    table = r.table;
  }
  const records = tpl.rows.map((row) => ({
    values: Object.fromEntries(row.map((v, i) => {
      const column = table.columns[i];
      const parsed = parseValue(column, v, { project: next });
      return [column.name, parsed.ok ? parsed.value : null];
    })),
  }));
  table = appendRows(table, records).table;
  made.push(table);
  return putTable(next, table);
}

const codeName = (name) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) ? `.${name}` : `[${JSON.stringify(name)}]`);

/** 표를 읽는 예시 파이썬·블록. 지금 있는 파일 이름은 덮어쓰지 않아요. */
export function exampleFor(table, files = []) {
  const second = table.columns[1];
  const fileName = freeName(files, `${table.name} 예시`);
  const text = [
    `# '${table.name}' 표의 줄을 하나씩 읽어요.`,
    `for 줄 in data${codeName(table.name)}:`,
    `    print(줄.이름)  # 줄의 이름`,
    ...(second ? [`    print(줄.${second.name})  # ${second.desc || second.name}`] : []),
    "",
  ].join("\n");
  return {
    file: { kind: "code", file: `${fileName}.py`, name: fileName, text },
    board: { kind: "block", name: `${table.name} 읽기`, reads: [{ table: table.name, row: null, col: table.columns[0].name }] },
  };
}

/** [이 틀로 만들기]. { project, tables, files, boards, message } */
export function insertTemplate(project, key, { withExample = false, files = [] } = {}) {
  const made = [];
  const next = makeFromTemplate(project, key, made);
  const main = made.at(-1);
  const example = withExample ? exampleFor(main, files) : null;
  return {
    project: next, tables: made,
    files: example ? [example.file] : [], boards: example ? [example.board] : [],
    message: example ? `'${main.name}' 표와 예시를 넣었어요` : "예시 줄은 지우고 써도 돼요",
  };
}

// ── A2.8.4 내 틀 ─────────────────────────────────────────────

/** 이 표가 참조·식으로 쓰는 다른 표들. */
function linkedTables(project, table, found = new Set([table.id])) {
  const exprs = [...table.columns.filter((col) => col.type === "formula").map((col) => col.formula), ...table.rowRules.map((r) => r.expr)];
  const ids = [
    ...table.columns.map((col) => col.refTable),
    ...exprs.flatMap((e) => formulaUses(project, table.id, e).map((u) => u.tableId)),
  ];
  for (const id of ids) {
    const other = id && getTable(project, id);
    if (!other || found.has(other.id)) continue;
    found.add(other.id);
    linkedTables(project, other, found);
  }
  return [...found].map((id) => getTable(project, id));
}

/**
 * 지금 표를 내 틀로. 기본은 값 빼기. includeLinked=false면 참조 칸은 글 칸이 돼요.
 * { ok, list } — 같은 이름이면 ask=true(overwrite로 다시).
 */
export function saveMyTemplate(list, project, tableKey, name, { withRows = false, includeLinked, overwrite = false } = {}) {
  const table = getTable(project, tableKey);
  const exists = list.some((t) => t.name === name);
  if (exists && !overwrite) return { ok: false, list, ask: true, message: "같은 이름의 틀이 있어요. 덮어쓸까요?" };
  if (!exists && list.length >= MAX_MY_TEMPLATES) return { ok: false, list, message: `내 틀은 ${MAX_MY_TEMPLATES}개까지예요` };
  const linked = linkedTables(project, table).slice(1);
  if (linked.length && includeLinked === undefined) {
    return { ok: false, list, ask: true, linked: linked.map((t) => t.name), message: `'${linked[0].name}'도 같이 저장할까요?` };
  }
  if (withRows && table.rows.length > MAX_TEMPLATE_ROWS) {
    return { ok: false, list, message: `값은 ${MAX_TEMPLATE_ROWS}줄까지 넣을 수 있어요` };
  }
  const tables = (includeLinked ? [table, ...linked] : [table]).map((t) => structuredClone({
    ...t, rows: withRows ? t.rows : [], good: {}, deleted: [], importMaps: {},
  }));
  if (!includeLinked) {
    const main = tables[0];
    for (const col of main.columns.filter((x) => x.refTable && x.refTable !== main.id)) {
      // 값을 넣을 때는 가리키던 줄의 이름을 글로 남겨요.
      const target = getTable(project, col.refTable);
      const label = (id) => getRow(target, id)?.values["이름"] ?? id;
      for (const row of main.rows) {
        const v = row.values[col.name];
        if (v) row.values[col.name] = [v].flat().map(label).join(";");
      }
      col.type = "text";
      col.default = null;
      delete col.refTable;
    }
  }
  const saved = { name, tables };
  return { ok: true, list: exists ? list.map((t) => (t.name === name ? saved : t)) : [...list, saved] };
}

/** 내 틀 넣기. 이 게임에 없는 자산을 가리키는 값은 빈칸. */
export function insertMyTemplate(project, list, name) {
  const template = list.find((t) => t.name === name);
  const ids = new Map(template.tables.map((t) => [t.id, newId("t")]));
  const remap = (expr) => expr.replace(/#([\p{L}\p{N}_]+)/gu, (all, id) => (ids.has(id) ? `#${ids.get(id)}` : all));
  const assets = new Set(project.assets.map((a) => a.id));
  const names = project.tables.map((t) => t.name);
  const tables = template.tables.map((source) => {
    const table = structuredClone(source);
    table.id = ids.get(source.id);
    table.name = freeName(names, source.name);
    names.push(table.name);
    for (const col of table.columns) {
      if (col.refTable) col.refTable = ids.get(col.refTable) ?? col.refTable;
      if (col.type === "formula") col.formula = remap(col.formula);
      if (col.type === "asset") {
        for (const row of table.rows) if (!assets.has(row.values[col.name])) row.values[col.name] = null;
      }
    }
    table.rowRules = table.rowRules.map((r) => ({ ...r, expr: remap(r.expr) }));
    return table;
  });
  const next = { ...project, tables: [...project.tables, ...tables] };
  return { project: commit(project, next), tables };
}

