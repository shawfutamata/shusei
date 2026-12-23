// 拡大率・焦点・移動範囲の計算を、画面なしで確かめる。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PHOTO_ZOOM_DOUBLE,
  PHOTO_ZOOM_MAX,
  PHOTO_ZOOM_MIN,
  clampPhotoScale,
  containFitSize,
  isPhotoZoomed,
  panPhoto,
  pinchPhotoZoom,
  resetPhotoZoom,
  stepPhotoZoom,
  togglePhotoDoubleTap,
  wheelPhotoZoom,
  zoomPhotoAroundPoint,
} from '../app/photo-zoom.ts';
import * as mobileZoom from '../mobile/src/lib/photo-zoom.ts';

const box = { fittedWidth: 300, fittedHeight: 200, viewportWidth: 300, viewportHeight: 400 };

test('拡大率は等倍から4倍までに収める', () => {
  assert.equal(clampPhotoScale(0.2), PHOTO_ZOOM_MIN);
  assert.equal(clampPhotoScale(9), PHOTO_ZOOM_MAX);
  assert.equal(clampPhotoScale(2.5), 2.5);
  assert.equal(clampPhotoScale(Number.NaN), PHOTO_ZOOM_MIN);
});

test('contain では縦横のうち厳しいほうに合わせて全体を収める', () => {
  assert.deepEqual(containFitSize(1200, 800, 300, 400), { width: 300, height: 200 });
  const portrait = containFitSize(800, 1200, 300, 400);
  assert.equal(portrait.height, 400);
  assert.ok(Math.abs(portrait.width - 800 / 3) < 1e-9);
});

test('等倍では動かせず、拡大後は画像の端まで動かせる', () => {
  assert.deepEqual(panPhoto(resetPhotoZoom(), 80, 40, box), { scale: 1, x: 0, y: 0 });
  const zoomed = { scale: 2, x: 0, y: 0 };
  // 2倍の横幅は600、枠は300なので、左右に150まで動ける。
  assert.deepEqual(panPhoto(zoomed, 999, 0, box), { scale: 2, x: 150, y: 0 });
  assert.deepEqual(panPhoto(zoomed, -999, 0, box), { scale: 2, x: -150, y: 0 });
  // 2倍の縦は400で枠と同じなので、縦には動かない。
  assert.deepEqual(panPhoto(zoomed, 0, 80, box), { scale: 2, x: 0, y: 0 });
});

test('指の位置を保ったまま拡大する', () => {
  const next = zoomPhotoAroundPoint(resetPhotoZoom(), 2, 50, 0, box);
  assert.equal(next.scale, 2);
  assert.equal(next.x, -50);
  assert.equal(next.y, 0);
});

test('ダブルタップは 2.5倍と等倍を切り替える', () => {
  const zoomed = togglePhotoDoubleTap(resetPhotoZoom(), 0, 0, box);
  assert.equal(zoomed.scale, PHOTO_ZOOM_DOUBLE);
  assert.equal(isPhotoZoomed(zoomed.scale), true);
  assert.deepEqual(togglePhotoDoubleTap(zoomed, 10, 10, box), resetPhotoZoom());
});

test('ボタン操作は中央を基準に 0.5 ずつ変え、ホイールでも範囲内に収める', () => {
  const bigger = stepPhotoZoom(resetPhotoZoom(), 1, box);
  assert.equal(bigger.scale, 1.5);
  assert.equal(stepPhotoZoom(bigger, -1, box).scale, 1);
  assert.equal(stepPhotoZoom({ scale: 4, x: 0, y: 0 }, 1, box).scale, 4);
  const wheeled = wheelPhotoZoom(resetPhotoZoom(), -400, 0, 0, box);
  assert.ok(wheeled.scale > 1);
  assert.ok(wheeled.scale <= PHOTO_ZOOM_MAX);
  assert.equal(wheelPhotoZoom({ scale: 4, x: 0, y: 0 }, -800, 0, 0, box).scale, 4);
});

test('ピンチは開始時の倍率に指の開きを掛け、焦点の移動にも追従する', () => {
  const pinched = pinchPhotoZoom(resetPhotoZoom(), 2, 0, 0, 20, 0, box);
  assert.equal(pinched.scale, 2);
  assert.equal(pinched.x, 20);
  const shrunk = pinchPhotoZoom({ scale: 2, x: 0, y: 0 }, 0.1, 0, 0, 0, 0, box);
  assert.equal(shrunk.scale, 1);
  assert.equal(shrunk.x, 0);
});

test('アプリ側の計算も同じ結果になる', () => {
  assert.equal(mobileZoom.PHOTO_ZOOM_MAX, PHOTO_ZOOM_MAX);
  assert.deepEqual(mobileZoom.togglePhotoDoubleTap(resetPhotoZoom(), 40, -10, box), togglePhotoDoubleTap(resetPhotoZoom(), 40, -10, box));
  assert.deepEqual(mobileZoom.panPhoto({ scale: 3, x: 0, y: 0 }, 400, 400, box), panPhoto({ scale: 3, x: 0, y: 0 }, 400, 400, box));
});
