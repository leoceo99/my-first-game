// 아트실 C2 내보내기 — RGBA 바이트 → PNG 바이트(압축 없이, 의존성 없음). 화면 없이 돌아요.

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function chunk(type, body) {
  const out = new Uint8Array(12 + body.length);
  out.set(u32(body.length), 0);
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  out.set(body, 8);
  out.set(u32(crc32(out.subarray(4, 8 + body.length))), 8 + body.length);
  return out;
}

/** zlib 저장 블록(압축 안 함). */
function zlibStore(raw) {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out.set([0x78, 0x01], 0);
  let p = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, (i + 1) * 65535);
    const n = part.length;
    out.set([i === blocks - 1 ? 1 : 0, n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255], p);
    out.set(part, p + 5);
    p += 5 + n;
  }
  let a = 1;
  let b = 0;
  for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521; }
  out.set(u32(((b << 16) | a) >>> 0), p);
  return out;
}

/** img = { width, height, data(RGBA) } → PNG 파일 바이트. */
export function encodePNG({ width, height, data }) {
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk("IHDR", Uint8Array.of(...u32(width), ...u32(height), 8, 6, 0, 0, 0)),
    chunk("IDAT", zlibStore(raw)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
