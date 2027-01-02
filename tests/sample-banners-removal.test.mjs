import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const source = readFileSync(new URL('../app/BoardClient.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(source, /topBanners|top-ad\.webp|この枠に広告を出稿できます/);
assert.ok(existsSync(new URL('../public/banners/top-ad.webp', import.meta.url)), 'Original asset retained');
for (const name of ['cleaning', 'moving', 'catering']) {
  assert.ok(!source.includes(`/banners/sample-${name}.webp`), `${name} sample must not be rendered`);
  assert.ok(existsSync(new URL(`../public/banners/sample-${name}.webp`, import.meta.url)), 'Original asset retained for recovery');
}
assert.match(source, /return ordered\.map\(\(ad\) => \(\{ alt:/);
assert.match(source, /\{slide && <section className="hero-carousel"/);
assert.doesNotMatch(source, /home-ad-campaign/);assert.match(source,/nav-ads/);
console.log('PASS: samples and promo guidance omitted from carousel; actual advertisements preserved; original assets retained');
