import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const outIco = path.join(repoRoot, 'resources', 'icons', 'brexcode.ico');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function renderPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      const nx = x / size;
      const ny = y / size;
      let r = 8;
      let g = 11;
      let b = 18;
      const border = nx < 0.06 || nx > 0.94 || ny < 0.06 || ny > 0.94;
      if (border) {
        r = 30;
        g = 41;
        b = 59;
      }
      // Stylized geometric 'B' + accent dot
      const inSpine = nx >= 0.25 && nx <= 0.38 && ny >= 0.2 && ny <= 0.8;
      const inTopBar = nx >= 0.25 && nx <= 0.68 && ((ny >= 0.2 && ny <= 0.31) || (ny >= 0.45 && ny <= 0.56));
      const inBottomBar = nx >= 0.25 && nx <= 0.72 && ny >= 0.69 && ny <= 0.8;
      const inTopEdge = nx >= 0.57 && nx <= 0.69 && ny >= 0.2 && ny <= 0.56;
      const inBottomEdge = nx >= 0.6 && nx <= 0.72 && ny >= 0.46 && ny <= 0.8;
      const dx = nx - 0.78;
      const dy = ny - 0.22;
      const inDot = dx * dx + dy * dy <= 0.07 * 0.07;

      if (inDot) {
        r = 34;
        g = 197;
        b = 94;
      } else if (inSpine || inTopBar || inTopEdge) {
        r = 56;
        g = 189;
        b = 248;
      } else if (inBottomBar || inBottomEdge) {
        r = 37;
        g = 99;
        b = 235;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const sizes = [256, 64, 32, 16];
const images = sizes.map(renderPng);
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);

const dirEntries = [];
let offset = 6 + images.length * 16;
for (let i = 0; i < sizes.length; i += 1) {
  const s = sizes[i];
  const img = images[i];
  const entry = Buffer.alloc(16);
  entry[0] = s === 256 ? 0 : s;
  entry[1] = s === 256 ? 0 : s;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(img.length, 8);
  entry.writeUInt32LE(offset, 12);
  dirEntries.push(entry);
  offset += img.length;
}

fs.mkdirSync(path.dirname(outIco), { recursive: true });
fs.writeFileSync(outIco, Buffer.concat([header, ...dirEntries, ...images]));
console.log(`[desktop] generated ${outIco}`);
