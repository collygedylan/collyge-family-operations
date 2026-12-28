// @ts-check
const encode = new TextEncoder();

/** @param {string|number} input */
function cell(input) {
  const raw = String(input);
  const safe = /^\s*[=+@-]/.test(raw) && !/^-\d+(\.\d+)?$/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

/** @param {(string|number)[][]} rows */
export function csv(rows) {
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Standard ZIP CRC-32. @param {Uint8Array} bytes */
function checksum(bytes) {
  let value = -1;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) * 0xedb88320);
  }
  return ~value >>> 0;
}

/** @param {number[]} fields @param {number[]} longs */
function header(fields, longs) {
  const wide = new Set(longs);
  const bytes = new Uint8Array(2 * (fields.length + longs.length));
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const [i, value] of fields.entries()) {
    if (wide.has(i)) view.setUint32(offset, value, true);
    else view.setUint16(offset, value, true);
    offset += wide.has(i) ? 4 : 2;
  }
  return bytes;
}

/** Store UTF-8 CSVs without compression. @param {[string,(string|number)[][]][]} sections */
export function zip(sections) {
  const files = [];
  const directory = [];
  let offset = 0;
  for (const [title, rows] of sections) {
    const name = encode.encode(title + '.csv');
    const body = encode.encode(csv(rows));
    const fields = [20, 2048, 0, 0, 33, checksum(body), body.length, body.length, name.length, 0];
    const local = header([0x04034b50, ...fields], [0, 6, 7, 8]);
    const index = header([0x02014b50, 20, ...fields, 0, 0, 0, 0, offset], [0, 7, 8, 9, 15, 16]);
    files.push(local, name, body);
    directory.push(index, name);
    offset += local.length + name.length + body.length;
  }
  const size = directory.reduce((total, part) => total + part.length, 0);
  const end = header([0x06054b50, 0, 0, sections.length, sections.length, size, offset, 0], [0, 5, 6]);
  return new Blob([...files, ...directory, end], { type: 'application/zip' });
}
