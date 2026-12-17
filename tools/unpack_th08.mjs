import fs from 'fs';
import path from 'path';

const TH08_CRYPT_PARAMS = {
  [0x4d]: [0x1b, 0x37, 0x40, 0x2000],   // 'M'
  [0x54]: [0x51, 0xe9, 0x40, 0x3000],   // 'T'
  [0x41]: [0xc1, 0x51, 0x1400, 0x2000], // 'A'
  [0x4a]: [0x03, 0x19, 0x1400, 0x7800], // 'J'
  [0x45]: [0xab, 0xcd, 0x200, 0x1000],  // 'E'
  [0x57]: [0x12, 0x34, 0x400, 0x2800],  // 'W'
  [0x2d]: [0x35, 0x97, 0x80, 0x2800],   // '-'
  [0x2a]: [0x99, 0x37, 0x400, 0x1000],  // '*'
};

function thDecrypt(data, key, step, block, limit) {
  let size = data.length;
  let curBlock = block;
  let increment = (curBlock >> 1) + (curBlock & 1);
  if (size < (curBlock >> 2)) {
    size = 0;
  } else {
    const rem = size % curBlock;
    size -= (rem < (curBlock >> 2) ? rem : 0) + (size & 1);
  }
  if (limit % curBlock !== 0) {
    limit = limit + (curBlock - (limit % curBlock));
  }
  const end = Math.min(size, limit);
  let pos = 0;
  const temp = new Uint8Array(curBlock);

  while (pos < end) {
    if (end - pos < curBlock) {
      curBlock = end - pos;
      increment = (curBlock >> 1) + (curBlock & 1);
    }
    let inIdx = pos;
    let outIdx = curBlock - 1;
    while (outIdx > 0) {
      temp[outIdx--] = data[inIdx] ^ (key & 0xff);
      temp[outIdx--] = data[inIdx + increment] ^ ((key + step * increment) & 0xff);
      inIdx++;
      key = (key + step) & 0xff;
    }
    if (curBlock & 1) {
      temp[0] = data[inIdx] ^ (key & 0xff);
      key = (key + step) & 0xff;
    }
    key = (key + step * increment) & 0xff;
    data.set(temp.subarray(0, curBlock), pos);
    pos += curBlock;
  }
}

function thUnlzss(src, outputSize) {
  const dict = new Uint8Array(0x2000);
  let dictHead = 1;
  const out = new Uint8Array(outputSize);
  let outPos = 0;
  let srcPos = 0;
  const srcLen = src.length;
  let bitBuf = 0;
  let bitCnt = 0;

  function readBits(n) {
    while (bitCnt < n) {
      bitBuf = (bitBuf << 8) | (srcPos < srcLen ? src[srcPos++] : 0);
      bitCnt += 8;
    }
    bitCnt -= n;
    return (bitBuf >>> bitCnt) & ((1 << n) - 1);
  }

  while (outPos < outputSize) {
    if (readBits(1)) {
      const c = readBits(8);
      out[outPos++] = c;
      dict[dictHead] = c;
      dictHead = (dictHead + 1) & 0x1fff;
    } else {
      const matchOffset = readBits(13);
      if (matchOffset === 0) break;
      const matchLen = readBits(4) + 3;
      for (let i = 0; i < matchLen && outPos < outputSize; i++) {
        const c = dict[(matchOffset + i) & 0x1fff];
        out[outPos++] = c;
        dict[dictHead] = c;
        dictHead = (dictHead + 1) & 0x1fff;
      }
    }
  }
  return out.subarray(0, outPos);
}

const datPath = process.argv[2] || 'D:\\fold\\[th08] 东方永夜抄 (日文版)\\th08.dat';
const outDir = process.argv[3] || 'C:\\Users\\Administrator\\.gemini\\antigravity\\scratch\\th08-web\\raw';
fs.mkdirSync(outDir, { recursive: true });

const buf = fs.readFileSync(datPath);
const magic = buf.subarray(0, 4).toString('ascii');
if (magic !== 'PBGZ') throw new Error('Invalid magic: ' + magic);

const encHdr = new Uint8Array(buf.subarray(4, 16));
thDecrypt(encHdr, 0x1b, 0x37, 12, 0x400);
const dv = new DataView(encHdr.buffer);
const count = dv.getUint32(0, true) - 123456;
const offset = dv.getUint32(4, true) - 345678;
const listSize = dv.getUint32(8, true) - 567891;
console.log(`Entries: ${count}, table offset: ${offset}, table size: ${listSize}`);

const zdata = new Uint8Array(buf.subarray(offset));
thDecrypt(zdata, 0x3e, 0x9b, 0x80, 0x400);
const table = thUnlzss(zdata, listSize);
const tdv = new DataView(table.buffer, table.byteOffset, table.byteLength);

const entries = [];
let pos = 0;
for (let i = 0; i < count; i++) {
  let nul = pos;
  while (table[nul] !== 0) nul++;
  const name = Buffer.from(table.subarray(pos, nul)).toString('ascii');
  pos = nul + 1;
  const eOff = tdv.getUint32(pos, true);
  const eSize = tdv.getUint32(pos + 4, true);
  pos += 12;
  entries.push({ name, offset: eOff, size: eSize, zsize: 0 });
}
for (let i = 0; i < entries.length; i++) {
  entries[i].zsize = (i + 1 < entries.length ? entries[i + 1].offset : offset) - entries[i].offset;
}

const t0 = Date.now();
for (const e of entries) {
  const rawZ = buf.subarray(e.offset, e.offset + e.zsize);
  const raw = thUnlzss(rawZ, e.size);
  let outData = raw;
  if (raw[0] === 0x65 && raw[1] === 0x64 && raw[2] === 0x7a) { // 'edz'
    const params = TH08_CRYPT_PARAMS[raw[3]];
    if (!params) throw new Error('Unknown crypt type ' + raw[3] + ' for ' + e.name);
    outData = new Uint8Array(raw.subarray(4));
    thDecrypt(outData, params[0], params[1], params[2], params[3]);
  }
  const dst = path.join(outDir, e.name);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, outData);
}
console.log(`Extracted ${entries.length} files in ${Date.now() - t0}ms`);
const byExt = {};
for (const e of entries) {
  const ext = path.extname(e.name).toLowerCase() || '(none)';
  (byExt[ext] ||= []).push(e.name);
}
for (const [ext, list] of Object.entries(byExt).sort()) {
  console.log(`[${ext}] (${list.length}): ${list.join(', ')}`);
}
