// 会員証の DIAMOND 冠は中心 x=22 で左右対称、月桂樹の葉先は viewBox 内に収まること。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const web = readFileSync(resolve('app/RankCrest.tsx'), 'utf8');
const mobile = readFileSync(resolve('mobile/src/components/cards.tsx'), 'utf8');
const diamond = 'M13 30h18l2-12.5-5.5 4.5L22 8l-5.5 14-5.5-4.5z';
const oldDiamond = 'M13 30h18l2.5-13-7 4.5L22 8l-6.5 13.5-7-4.5z';

assert.match(web, new RegExp(diamond.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
assert.match(mobile, new RegExp(diamond.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
assert.doesNotMatch(web, new RegExp(oldDiamond.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
assert.doesNotMatch(mobile, new RegExp(oldDiamond.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
assert.match(web, /viewBox="-3 -1 40 48"/);
assert.match(mobile, /viewBox="-3 -1 40 48"/);
assert.doesNotMatch(web, /rank-laurel" viewBox="0 0 34 46"/);
assert.doesNotMatch(mobile, /viewBox="0 0 34 46"/);

const leaves = [[25, 39, -152], [21, 31.5, -157], [17.5, 24, -161], [14, 16.5, -165], [11, 9.5, -169]];
const rx = 6.4;
const ry = 2.7;
const view = { minX: -3, minY: -1, maxX: 37, maxY: 47 };

function leafBounds([x, y, deg]) {
  const th = (deg * Math.PI) / 180;
  const c = Math.cos(th);
  const s = Math.sin(th);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 360; i += 1) {
    const t = (i * Math.PI) / 180;
    const lx = 6 + rx * Math.cos(t);
    const ly = ry * Math.sin(t);
    const px = x + lx * c - ly * s;
    const py = y + lx * s + ly * c;
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }
  return { minX, maxX, minY, maxY };
}

for (const leaf of leaves) {
  const box = leafBounds(leaf);
  assert.ok(box.minX >= view.minX, `leaf ${leaf} clips left: ${box.minX}`);
  assert.ok(box.maxX <= view.maxX, `leaf ${leaf} clips right: ${box.maxX}`);
  assert.ok(box.minY >= view.minY, `leaf ${leaf} clips top: ${box.minY}`);
  assert.ok(box.maxY <= view.maxY, `leaf ${leaf} clips bottom: ${box.maxY}`);
}

function diamondPoints(path) {
  const tokens = path.match(/[MmHhLlZz]|-?\d*\.?\d+/g) ?? [];
  let i = 0;
  let x = 0;
  let y = 0;
  const points = [];
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === 'M' || cmd === 'L') {
      x = Number(tokens[i++]);
      y = Number(tokens[i++]);
      points.push([x, y]);
    } else if (cmd === 'h') {
      x += Number(tokens[i++]);
      points.push([x, y]);
    } else if (cmd === 'l') {
      while (i < tokens.length && /^-?\d/.test(tokens[i])) {
        x += Number(tokens[i++]);
        y += Number(tokens[i++]);
        points.push([x, y]);
      }
    }
  }
  return points;
}

const points = diamondPoints(diamond);
const xs = points.map(([px]) => px);
assert.equal(Math.min(...xs) + Math.max(...xs), 44);
for (const [px, py] of points) {
  const mirror = points.find(([mx, my]) => Math.abs(mx - (44 - px)) < 1e-9 && Math.abs(my - py) < 1e-9);
  assert.ok(mirror, `diamond point ${px},${py} has no mirror around x=22`);
}
