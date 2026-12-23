// A2 데이터 표 시험에서 함께 쓰는 표 만들기 도우미.
import * as T from "../../../docs/apps/design/tables.js";
import * as F from "../../../docs/apps/design/formula.js";

export const col = (name, type = "text", extra = {}) => ({ name, type, ...extra });

/** 표를 하나 더해요. formula 칸의 식은 이름으로 적으면 돼요. rows = [{ 칸: 값 }] */
export function addTable(project, name, columns, rows = [], options = {}) {
  let { project: p, table } = T.createTable(project, name, { columns: [], ...options });
  const formulas = [];
  for (const def of columns) {
    const r = T.addColumn(table, def.type === "formula" ? { ...def, formula: "" } : def, { project: p });
    if (!r.ok) throw new Error(r.message);
    table = r.table;
    if (def.type === "formula") formulas.push(def);
  }
  table = T.appendRows(table, rows.map((values) => ({ values }))).table;
  p = T.putTable(p, table);
  for (const def of formulas) p = setFormula(p, name, def.name, def.formula);
  return p;
}

export function setFormula(project, tableName, column, text) {
  const table = T.getTable(project, tableName);
  const c = F.compileFormula(project, table.id, text);
  if (!c.ok) throw new Error(c.message);
  const columns = table.columns.map((x) => (x.name === column ? { ...x, formula: c.stored } : x));
  return T.putTable(project, { ...table, columns });
}

export const tableOf = (p, name) => T.getTable(p, name);
export const idOf = (p, name, column) => T.getCol(T.getTable(p, name), column).id;
export const rowId = (p, name, rowName) => T.findRowsByName(T.getTable(p, name), rowName)[0].id;
export const valueOf = (p, name, row, column) => T.getRow(T.getTable(p, name), row).values[column] ?? null;

export function weapons(extraColumns = [], project = T.newProject()) {
  return addTable(project, "무기", [
    col("이름"), col("피해", "int"), col("연사", "number"), ...extraColumns,
  ], [{ "이름": "펄스총", "피해": 19, "연사": 10 }, { "이름": "산탄", "피해": 6, "연사": 1.2 }], { prefix: "w" });
}
