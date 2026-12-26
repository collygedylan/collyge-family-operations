// QR Model 2, version 5-L. One 108-byte data block and 26 parity bytes.
const size = 37;
const dataLength = 108;
const parityLength = 26;
const site = 'https://collygedylan.github.io/collyge-family-operations/#manual/';

export function manualUrl(sku) {
  if (!/^[A-Z0-9-]+$/.test(sku)) throw Error('Invalid product code.');
  return site + sku;
}

function multiply(a, b) {
  let product = 0;
  for (let mask = 1; mask < 256; mask <<= 1) {
    if (b & mask) product ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
  }
  return product;
}

function generator() {
  let terms = [1];
  let root = 1;
  for (let i = 0; i < parityLength; i++) {
    terms = [...terms, 0].map((term, k) => term ^ multiply(terms[k - 1] ?? 0, root));
    root = multiply(root, 2);
  }
  return terms.slice(1);
}

function parity(data) {
  const polynomial = generator();
  const remainder = Array(parityLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift();
    remainder.push(0);
    for (let i = 0; i < parityLength; i++) remainder[i] ^= multiply(polynomial[i], factor);
  }
  return remainder;
}

function codewords(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > dataLength - 2) throw Error('Manual link exceeds QR capacity.');
  // Byte mode (0100), 8-bit length, payload and a four-bit terminator.
  const data = [0x40 | (bytes.length >> 4)];
  let carry = bytes.length & 15;
  for (const byte of bytes) {
    data.push((carry << 4) | (byte >> 4));
    carry = byte & 15;
  }
  data.push(carry << 4);
  let pad = 0xec;
  while (data.length < dataLength) {
    data.push(pad);
    pad ^= 0xec ^ 0x11;
  }
  return data.concat(parity(data));
}

function target(matrix, cx, cy, radius) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      matrix[y][x] = radius === 4 ? distance !== 2 && distance !== 4 : distance !== 1;
    }
  }
}

function format(matrix) {
  // Format word for correction level L, mask 0, with BCH and format mask applied.
  const bit = i => Boolean(0x77c4 & (1 << i));
  for (let i = 0; i < 6; i++) matrix[i][8] = bit(i);
  matrix[7][8] = bit(6);
  matrix[8][8] = bit(7);
  matrix[8][7] = bit(8);
  for (let i = 9; i < 15; i++) matrix[8][14 - i] = bit(i);
  for (let i = 0; i < 8; i++) matrix[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) matrix[size - 15 + i][8] = bit(i);
  matrix[size - 8][8] = true;
}

function patterns() {
  const matrix = Array.from({ length: size }, () => Array(size).fill(null));
  for (let i = 0; i < size; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }
  target(matrix, 3, 3, 4);
  target(matrix, size - 4, 3, 4);
  target(matrix, 3, size - 4, 4);
  target(matrix, 30, 30, 2);
  format(matrix);
  return matrix;
}

function stripe(matrix, bytes, right, upwards, offset) {
  for (let i = 0; i < size; i++) {
    const y = upwards ? size - 1 - i : i;
    for (const x of [right, right - 1]) {
      if (matrix[y][x] !== null) continue;
      const byte = bytes[offset >> 3] ?? 0;
      const dark = Boolean(byte & (128 >> (offset % 8)));
      matrix[y][x] = dark !== ((x + y) % 2 === 0);
      offset++;
    }
  }
  return offset;
}

export function manualMatrix(sku) {
  const matrix = patterns();
  const bytes = codewords(manualUrl(sku));
  let offset = 0;
  let upwards = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    offset = stripe(matrix, bytes, right, upwards, offset);
    upwards = !upwards;
  }
  if (offset !== bytes.length * 8 + 7) throw Error('Invalid QR module count.');
  return matrix;
}

export function qrSvg(sku) {
  const path = manualMatrix(sku).map((row, y) => row.map((dark, x) =>
    dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '').join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="225" height="225"
    shape-rendering="crispEdges" role="img" aria-label="Scan for ${sku} assembly guide">
    <rect width="45" height="45" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
}

export function boxInsert(sku, kit) {
  const url = manualUrl(sku);
  return `<div class="kit-insert">
    <small>COLLYGE · ASSEMBLY GUIDE</small>
    <h2>${kit.name}</h2><b>${sku}</b>
    <a class="kit-code" href="${url}" target="_blank" rel="noopener">${qrSvg(sku)}</a>
    <strong>Scan for assembly steps &amp; PDF</strong>
    <p class="kit-url">${url}</p>
    <h3>Tools required</h3><p>${kit.tools.join(' · ')}</p>
    <h3>Hardware checklist</h3>
    <ul>${kit.hardware.map(text => `<li>□ ${text}</li>`).join('')}</ul>
  </div>`;
}
