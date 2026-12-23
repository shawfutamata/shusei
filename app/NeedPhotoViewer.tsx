'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  PHOTO_ZOOM_MAX,
  PHOTO_ZOOM_MIN,
  containFitSize,
  isPhotoZoomed,
  panPhoto,
  pinchPhotoZoom,
  resetPhotoZoom,
  stepPhotoZoom,
  togglePhotoDoubleTap,
  wheelPhotoZoom,
  type PhotoZoomBox,
  type PhotoZoomTransform,
} from './photo-zoom';

type Point = { x: number; y: number };

export default function NeedPhotoViewer({ src, onClose }: { src: string; onClose: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<PhotoZoomTransform>(resetPhotoZoom());
  const boxRef = useRef<PhotoZoomBox>({ fittedWidth: 1, fittedHeight: 1, viewportWidth: 1, viewportHeight: 1 });
  const pointersRef = useRef(new Map<number, Point>());
  const panStartRef = useRef<{ transform: PhotoZoomTransform; point: Point } | null>(null);
  const pinchStartRef = useRef<{ transform: PhotoZoomTransform; distance: number; focal: Point } | null>(null);
  const movedRef = useRef(false);
  const lastTapRef = useRef<{ time: number; point: Point } | null>(null);
  const closeTimerRef = useRef<number>(0);
  const [transform, setTransform] = useState<PhotoZoomTransform>(resetPhotoZoom);
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const zoomed = isPhotoZoomed(transform.scale);

  const commit = useCallback((next: PhotoZoomTransform) => {
    transformRef.current = next;
    setTransform(next);
  }, []);

  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const viewportWidth = stage.clientWidth;
    const viewportHeight = stage.clientHeight;
    const fitted = containFitSize(natural.width, natural.height, viewportWidth, viewportHeight);
    boxRef.current = {
      fittedWidth: fitted.width || viewportWidth || 1,
      fittedHeight: fitted.height || viewportHeight || 1,
      viewportWidth: viewportWidth || 1,
      viewportHeight: viewportHeight || 1,
    };
    commit(panPhoto(transformRef.current, 0, 0, boxRef.current));
  }, [commit, natural.height, natural.width]);

  useEffect(() => {
    measure();
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(stage);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
      if (event.key === '+' || event.key === '=') commit(stepPhotoZoom(transformRef.current, 1, boxRef.current));
      if (event.key === '-' || event.key === '_') commit(stepPhotoZoom(transformRef.current, -1, boxRef.current));
      if (event.key === '0') commit(resetPhotoZoom());
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(closeTimerRef.current);
    };
  }, [commit, onClose]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const rect = stage!.getBoundingClientRect();
      commit(wheelPhotoZoom(
        transformRef.current,
        event.deltaY,
        event.clientX - rect.left - rect.width / 2,
        event.clientY - rect.top - rect.height / 2,
        boxRef.current,
      ));
    }
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [commit]);

  function localPoint(event: { clientX: number; clientY: number }): Point {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function centerFocal(point: Point): Point {
    const box = boxRef.current;
    return { x: point.x - box.viewportWidth / 2, y: point.y - box.viewportHeight / 2 };
  }

  function pointerList() {
    return [...pointersRef.current.values()];
  }

  function distance(a: Point, b: Point) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function midpoint(a: Point, b: Point): Point {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    window.clearTimeout(closeTimerRef.current);
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = localPoint(event);
    pointersRef.current.set(event.pointerId, point);
    movedRef.current = false;
    const points = pointerList();
    if (points.length >= 2) {
      panStartRef.current = null;
      const [a, b] = points;
      pinchStartRef.current = {
        transform: transformRef.current,
        distance: Math.max(1, distance(a, b)),
        focal: midpoint(a, b),
      };
      return;
    }
    pinchStartRef.current = null;
    panStartRef.current = { transform: transformRef.current, point };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(event.pointerId)) return;
    const point = localPoint(event);
    pointersRef.current.set(event.pointerId, point);
    const points = pointerList();
    if (points.length >= 2 && pinchStartRef.current) {
      const [a, b] = points;
      const currentFocal = midpoint(a, b);
      const start = pinchStartRef.current;
      const startFocal = centerFocal(start.focal);
      const nowFocal = centerFocal(currentFocal);
      commit(pinchPhotoZoom(
        start.transform,
        distance(a, b) / start.distance,
        startFocal.x,
        startFocal.y,
        nowFocal.x,
        nowFocal.y,
        boxRef.current,
      ));
      movedRef.current = true;
      return;
    }
    const panStart = panStartRef.current;
    if (!panStart || points.length !== 1) return;
    const dx = point.x - panStart.point.x;
    const dy = point.y - panStart.point.y;
    if (Math.hypot(dx, dy) > 4) movedRef.current = true;
    if (!movedRef.current && !isPhotoZoomed(panStart.transform.scale)) return;
    commit(panPhoto(panStart.transform, dx, dy, boxRef.current));
  }

  function finishPointer(event: ReactPointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(event.pointerId);
    const points = pointerList();
    if (points.length >= 2) return;
    if (points.length === 1) {
      pinchStartRef.current = null;
      panStartRef.current = { transform: transformRef.current, point: points[0] };
      return;
    }
    pinchStartRef.current = null;
    panStartRef.current = null;
    if (!isPhotoZoomed(transformRef.current.scale) && (transformRef.current.x !== 0 || transformRef.current.y !== 0 || transformRef.current.scale !== 1)) {
      commit(resetPhotoZoom());
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const point = localPoint(event);
    const wasPinch = !!pinchStartRef.current || pointersRef.current.size > 1;
    const moved = movedRef.current;
    finishPointer(event);
    if (wasPinch || moved) return;
    const now = event.timeStamp;
    const last = lastTapRef.current;
    if (last && now - last.time < 320 && Math.hypot(point.x - last.point.x, point.y - last.point.y) < 36) {
      lastTapRef.current = null;
      window.clearTimeout(closeTimerRef.current);
      const focal = centerFocal(point);
      commit(togglePhotoDoubleTap(transformRef.current, focal.x, focal.y, boxRef.current));
      return;
    }
    lastTapRef.current = { time: now, point };
    // 1回目のタップでは閉じない。ダブルタップの拡大と取り違えないよう、少し待ってから背景だけ閉じる。
    if (!isPhotoZoomed(transformRef.current.scale) && !tapHitsPhoto(point)) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        if (!isPhotoZoomed(transformRef.current.scale)) onClose();
      }, 280);
    }
  }

  function tapHitsPhoto(point: Point) {
    const box = boxRef.current;
    const current = transformRef.current;
    const width = box.fittedWidth * current.scale;
    const height = box.fittedHeight * current.scale;
    const left = box.viewportWidth / 2 + current.x - width / 2;
    const top = box.viewportHeight / 2 + current.y - height / 2;
    return point.x >= left && point.x <= left + width && point.y >= top && point.y <= top + height;
  }

  return (
    <div className="need-photo-viewer" role="dialog" aria-modal="true" aria-label="拡大した写真">
      <button type="button" className="need-photo-viewer-close" onClick={onClose}>× 閉じる</button>
      <div
        ref={stageRef}
        className={`need-photo-viewer-stage${zoomed ? ' is-zoomed' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={finishPointer}
      >
        {/* 操作は枠側で受ける。写真自体のドラッグ保存が拡大操作を奪わないようにする。 */}
        <img
          src={src}
          alt="拡大した写真"
          draggable={false}
          onLoad={(event) => {
            setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
          }}
          style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}
        />
      </div>
      <div className="need-photo-viewer-tools">
        <button type="button" onClick={() => commit(stepPhotoZoom(transformRef.current, -1, boxRef.current))} disabled={transform.scale <= PHOTO_ZOOM_MIN}>− 縮小</button>
        <button type="button" onClick={() => commit(stepPhotoZoom(transformRef.current, 1, boxRef.current))} disabled={transform.scale >= PHOTO_ZOOM_MAX}>＋ 拡大</button>
        <button type="button" onClick={() => commit(resetPhotoZoom())} disabled={!zoomed && transform.x === 0 && transform.y === 0}>元に戻す</button>
      </div>
    </div>
  );
}
