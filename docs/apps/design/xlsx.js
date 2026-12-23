// 기획실 A2.7 엑셀(.xlsx) 읽기·쓰기 — 값만 주고받아요(꼴·식은 가져오지 않아요).
// 쓰기는 압축 없는 zip, 읽기는 브라우저의 DecompressionStream을 써요.

const enc = new TextEncoder();
const dec = new TextDecoder();

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bytesOf(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const le = (size, value) => Uint8Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 0xff);
const u16 = (v) => le(2, v);
const u32 = (v) => le(4, v);

function zip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const common = [u16(20), u16(0x800), u16(0), u32(0), u32(crc), u32(data.length), u32(data.length), u16(n.length), u16(0)];
    const head = bytesOf([u32(0x04034b50), ...common, n]);
    local.push(head, data);
    central.push(bytesOf([u32(0x02014b50), u16(20), ...common, u16(0), u16(0), u16(0), u32(0), u32(offset), n]));
    offset += head.length + data.length;
  }
  const dir = bytesOf(central);
  return bytesOf([...local, dir, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(dir.length), u32(offset), u16(0)]);
}

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("이 파일은 읽을 수 없어요");
  const files = {};
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const n = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + n));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    files[name] = dec.decode(method === 8 ? await inflate(data) : data);
    at += 46 + n + extra + comment;
  }
  return files;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/\r/g, "&#13;");
const unesc = (s) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e) => {
  if (e[0] === "#") return String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()];
});

const colName = (i) => (i < 26 ? "" : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
const colIndex = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

const NS = "http://schemas.openxmlformats.org";
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** sheets = [{ name, rows: [[값]] }] → .xlsx 바이트. 숫자는 숫자 칸으로. */
export function writeXlsx(sheets) {
  const cell = (v, ref) => {
    if (v === "" || v === null || v === undefined) return "";
    if (typeof v === "number") return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const sheet = (rows) => `${XML}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${rows.map((r, y) =>
    `<row r="${y + 1}">${r.map((v, x) => cell(v, `${colName(x)}${y + 1}`)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip([
    ["[Content_Types].xml", `${XML}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${XML}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${XML}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${NS}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s.rows)]),
  ]);
}

const textOf = (xml) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
  .map((m) => unesc(m[1])).join("");
const attr = (attrs, name) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

/** → { sheets: [{ name, rows }], notices }. 식 칸은 계산된 값만 가져와요. */
export async function readXlsx(bytes) {
  const files = await unzip(bytes);
  const workbook = files["xl/workbook.xml"];
  if (!workbook) throw new Error("이 파일은 읽을 수 없어요");
  const rels = Object.fromEntries([...files["xl/_rels/workbook.xml.rels"].matchAll(/<Relationship\s([^>]*?)\/?>/g)]
    .map((m) => [attr(m[1], "Id"), attr(m[1], "Target")]));
  const shared = [...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  let formulas = false;
  const sheets = [...workbook.matchAll(/<sheet\s([^>]*?)\/?>/g)].map((m) => {
    const target = rels[attr(m[1], "r:id")].replace(/^\//, "").replace(/^(?!xl\/)/, "xl/");
    const rows = [];
    let y = -1;
    for (const row of (files[target] ?? "").matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      y = attr(row[1] ?? "", "r") ? Number(attr(row[1], "r")) - 1 : y + 1;
      const out = [];
      let x = -1;
      for (const c of (row[2] ?? "").matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1] ?? "", body = c[2] ?? "";
        x = attr(attrs, "r") ? colIndex(attr(attrs, "r")) : x + 1;
        if (/<f[\s>/]/.test(body)) formulas = true;
        const t = attr(attrs, "t"), v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (t === "inlineStr") out[x] = textOf(body);
        else if (v === undefined) continue;
        else if (t === "s") out[x] = shared[Number(v)];
        else if (t === "b") out[x] = v === "1" ? "TRUE" : "FALSE";
        else out[x] = t === "str" || t === "e" ? unesc(v) : Number(v);
      }
      rows[y] = Array.from(out, (v) => v ?? "");
    }
    const width = Math.max(0, ...rows.map((r) => r?.length ?? 0));
    return { name: unesc(attr(m[1], "name")), rows: Array.from(rows, (r) => Array.from({ length: width }, (_, i) => r?.[i] ?? "")) };
  });
  return { sheets, notices: formulas ? ["식 칸은 계산된 값만 가져왔어요"] : [] };
}
