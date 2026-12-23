// 写真拡大の計算。画面の中央を原点にし、移動量は画面上のピクセルで扱う。
// UIスレッドのジェスチャーから呼ぶので、各関数を worklet にする。
export const PHOTO_ZOOM_MIN = 1;
export const PHOTO_ZOOM_MAX = 4;
export const PHOTO_ZOOM_DOUBLE = 2.5;
export const PHOTO_ZOOM_STEP = 0.5;
export const PHOTO_ZOOM_EPSILON = 0.02;

export type PhotoZoomTransform = { scale: number; x: number; y: number };
export type PhotoZoomBox = {
  fittedWidth: number;
  fittedHeight: number;
  viewportWidth: number;
  viewportHeight: number;
};

export function clampPhotoScale(scale: number) {
  'worklet';
  if (!Number.isFinite(scale)) return PHOTO_ZOOM_MIN;
  return Math.min(PHOTO_ZOOM_MAX, Math.max(PHOTO_ZOOM_MIN, scale));
}

export function isPhotoZoomed(scale: number) {
  'worklet';
  return scale > PHOTO_ZOOM_MIN + PHOTO_ZOOM_EPSILON;
}

export function containFitSize(naturalWidth: number, naturalHeight: number, viewportWidth: number, viewportHeight: number) {
  'worklet';
  if (naturalWidth <= 0 || naturalHeight <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return { width: Math.max(0, viewportWidth), height: Math.max(0, viewportHeight) };
  }
  const fit = Math.min(viewportWidth / naturalWidth, viewportHeight / naturalHeight);
  return { width: naturalWidth * fit, height: naturalHeight * fit };
}

export function photoPanLimit(scale: number, fitted: number, viewport: number) {
  'worklet';
  return Math.max(0, (fitted * scale - viewport) / 2);
}

export function clampPhotoPan(x: number, y: number, scale: number, box: PhotoZoomBox) {
  'worklet';
  const maxX = photoPanLimit(scale, box.fittedWidth, box.viewportWidth);
  const maxY = photoPanLimit(scale, box.fittedHeight, box.viewportHeight);
  return {
    x: Math.min(maxX, Math.max(-maxX, Number.isFinite(x) ? x : 0)),
    y: Math.min(maxY, Math.max(-maxY, Number.isFinite(y) ? y : 0)),
  };
}

export function resetPhotoZoom(): PhotoZoomTransform {
  'worklet';
  return { scale: PHOTO_ZOOM_MIN, x: 0, y: 0 };
}

export function zoomPhotoAroundPoint(
  current: PhotoZoomTransform,
  nextScale: number,
  focalX: number,
  focalY: number,
  box: PhotoZoomBox,
): PhotoZoomTransform {
  'worklet';
  const scale = clampPhotoScale(nextScale);
  const from = current.scale > 0 ? current.scale : PHOTO_ZOOM_MIN;
  const ratio = scale / from;
  const pan = clampPhotoPan(focalX - (focalX - current.x) * ratio, focalY - (focalY - current.y) * ratio, scale, box);
  return { scale, x: pan.x, y: pan.y };
}

export function panPhoto(current: PhotoZoomTransform, dx: number, dy: number, box: PhotoZoomBox): PhotoZoomTransform {
  'worklet';
  const pan = clampPhotoPan(current.x + dx, current.y + dy, current.scale, box);
  return { scale: current.scale, x: pan.x, y: pan.y };
}

export function togglePhotoDoubleTap(
  current: PhotoZoomTransform,
  focalX: number,
  focalY: number,
  box: PhotoZoomBox,
): PhotoZoomTransform {
  'worklet';
  if (isPhotoZoomed(current.scale)) return resetPhotoZoom();
  return zoomPhotoAroundPoint(current, PHOTO_ZOOM_DOUBLE, focalX, focalY, box);
}

export function stepPhotoZoom(current: PhotoZoomTransform, direction: 1 | -1, box: PhotoZoomBox): PhotoZoomTransform {
  'worklet';
  return zoomPhotoAroundPoint(current, current.scale + direction * PHOTO_ZOOM_STEP, 0, 0, box);
}

export function wheelPhotoZoom(
  current: PhotoZoomTransform,
  deltaY: number,
  focalX: number,
  focalY: number,
  box: PhotoZoomBox,
): PhotoZoomTransform {
  'worklet';
  const next = current.scale * Math.exp(-deltaY * 0.002);
  return zoomPhotoAroundPoint(current, next, focalX, focalY, box);
}

export function pinchPhotoZoom(
  start: PhotoZoomTransform,
  pinchScale: number,
  startFocalX: number,
  startFocalY: number,
  currentFocalX: number,
  currentFocalY: number,
  box: PhotoZoomBox,
): PhotoZoomTransform {
  'worklet';
  const zoomed = zoomPhotoAroundPoint(start, start.scale * pinchScale, startFocalX, startFocalY, box);
  return panPhoto(zoomed, currentFocalX - startFocalX, currentFocalY - startFocalY, box);
}
