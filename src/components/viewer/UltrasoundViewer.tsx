import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import { ExamMeasurement } from '../../types/ultrasound';
import { cameraService } from '../../services/cameraService';
import {
  ZoomIn,
  ZoomOut,
  Sun,
  Contrast,
  RotateCcw,
  RotateCw,
  Crop,
  Check,
  Ruler,
  Eye,
  Plus,
  X,
  Pin,
} from 'lucide-react';

interface UltrasoundViewerProps {
  imageUrl: string;
  originalImageUrl?: string | null;
  examTitle?: string;
  measurements?: ExamMeasurement[];
  onMeasurementsChange?: (measurements: ExamMeasurement[]) => void;
  onActiveCaliperChange?: (caliperValue: string | null) => void;
  onRotateImage?: () => void;
  onCropImage?: (croppedDataUrl: string) => void;
  isRotating?: boolean;
}

interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type CropHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

const DEFAULT_CROP_RECT: NormalizedRect = { x: 0.06, y: 0.06, width: 0.88, height: 0.88 };
const MIN_CROP_SIZE = 0.12;

export const UltrasoundViewer: React.FC<UltrasoundViewerProps> = ({
  imageUrl,
  originalImageUrl,
  examTitle,
  measurements = [],
  onMeasurementsChange,
  onActiveCaliperChange,
  onRotateImage,
  onCropImage,
  isRotating = false,
}) => {
  const { lang, t } = useLanguage();
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [isInverted, setIsInverted] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(100);
  const [isCaliperActive, setIsCaliperActive] = useState<boolean>(false);

  const [isCropping, setIsCropping] = useState<boolean>(false);
  const [isApplyingCrop, setIsApplyingCrop] = useState<boolean>(false);
  const [cropRect, setCropRect] = useState<NormalizedRect>(DEFAULT_CROP_RECT);
  const [lastCropRect, setLastCropRect] = useState<NormalizedRect>(DEFAULT_CROP_RECT);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const [caliperStart, setCaliperStart] = useState<{ x: number; y: number } | null>(null);
  const [caliperEnd, setCaliperEnd] = useState<{ x: number; y: number } | null>(null);
  const [manualLabel, setManualLabel] = useState<string>('');
  const [manualValue, setManualValue] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    handle: CropHandle;
    startClientX: number;
    startClientY: number;
    startRect: NormalizedRect;
    boundsW: number;
    boundsH: number;
  } | null>(null);

  const handleResetFilters = () => {
    setBrightness(100);
    setContrast(100);
    setIsInverted(false);
    setZoom(100);
    setCaliperStart(null);
    setCaliperEnd(null);
    setIsCaliperActive(false);
  };

  const cropSourceUrl = originalImageUrl || imageUrl;
  const displayedImageUrl = isCropping ? cropSourceUrl : imageUrl;
  const isAlreadyCropped = Boolean(originalImageUrl && originalImageUrl !== imageUrl);

  useEffect(() => {
    setCaliperStart(null);
    setCaliperEnd(null);
    setIsCropping(false);
  }, [imageUrl]);

  useEffect(() => {
    setLastCropRect(DEFAULT_CROP_RECT);
    setCropRect(DEFAULT_CROP_RECT);
  }, [originalImageUrl]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setContainerSize({ width: el.clientWidth, height: el.clientHeight });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const imgBounds = (() => {
    if (
      !naturalSize ||
      naturalSize.width <= 0 ||
      naturalSize.height <= 0 ||
      containerSize.width <= 0 ||
      containerSize.height <= 0
    ) {
      return null;
    }
    const imgAspect = naturalSize.width / naturalSize.height;
    const boxAspect = containerSize.width / containerSize.height;
    let width = containerSize.width;
    let height = containerSize.height;
    let left = 0;
    let top = 0;
    if (imgAspect > boxAspect) {
      width = containerSize.width;
      height = containerSize.width / imgAspect;
      top = (containerSize.height - height) / 2;
    } else {
      height = containerSize.height;
      width = containerSize.height * imgAspect;
      left = (containerSize.width - width) / 2;
    }
    return { left, top, width, height };
  })();

  const handleToggleCropMode = () => {
    if (isCropping) {
      setIsCropping(false);
      return;
    }
    setZoom(100);
    setIsCaliperActive(false);
    setCaliperStart(null);
    setCaliperEnd(null);
    setCropRect(isAlreadyCropped ? lastCropRect : DEFAULT_CROP_RECT);
    setIsCropping(true);
  };

  const handleCropPointerDown = (
    handle: CropHandle,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (!imgBounds) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: { ...cropRect },
      boundsW: imgBounds.width,
      boundsH: imgBounds.height,
    };
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.boundsW <= 0 || drag.boundsH <= 0) return;
    e.stopPropagation();

    const dx = (e.clientX - drag.startClientX) / drag.boundsW;
    const dy = (e.clientY - drag.startClientY) / drag.boundsH;
    const sr = drag.startRect;

    let left = sr.x;
    let top = sr.y;
    let right = sr.x + sr.width;
    let bottom = sr.y + sr.height;

    if (drag.handle === 'move') {
      const clampedX = Math.max(0, Math.min(1 - sr.width, sr.x + dx));
      const clampedY = Math.max(0, Math.min(1 - sr.height, sr.y + dy));
      setCropRect({ x: clampedX, y: clampedY, width: sr.width, height: sr.height });
      return;
    }

    if (drag.handle === 'nw' || drag.handle === 'sw' || drag.handle === 'w') {
      left = Math.max(0, Math.min(right - MIN_CROP_SIZE, sr.x + dx));
    }
    if (drag.handle === 'ne' || drag.handle === 'se' || drag.handle === 'e') {
      right = Math.min(1, Math.max(left + MIN_CROP_SIZE, sr.x + sr.width + dx));
    }
    if (drag.handle === 'nw' || drag.handle === 'ne' || drag.handle === 'n') {
      top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, sr.y + dy));
    }
    if (drag.handle === 'sw' || drag.handle === 'se' || drag.handle === 's') {
      bottom = Math.min(1, Math.max(top + MIN_CROP_SIZE, sr.y + sr.height + dy));
    }

    setCropRect({
      x: left,
      y: top,
      width: Math.max(MIN_CROP_SIZE, right - left),
      height: Math.max(MIN_CROP_SIZE, bottom - top),
    });
  };

  const handleCropPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
  };

  const handleConfirmCrop = async () => {
    if (!onCropImage || isApplyingCrop) return;
    setIsApplyingCrop(true);
    try {
      const croppedDataUrl = await cameraService.cropImageDataUrl(cropSourceUrl, cropRect);
      setLastCropRect(cropRect);
      onCropImage(croppedDataUrl);
      setIsCropping(false);
    } finally {
      setIsApplyingCrop(false);
    }
  };

  const handleRestoreOriginalImage = () => {
    if (!onCropImage || !originalImageUrl || isApplyingCrop) return;
    setLastCropRect(DEFAULT_CROP_RECT);
    setCropRect(DEFAULT_CROP_RECT);
    onCropImage(originalImageUrl);
    setIsCropping(false);
  };

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isCropping || !isCaliperActive || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!caliperStart || (caliperStart && caliperEnd)) {
      setCaliperStart({ x, y });
      setCaliperEnd(null);
    } else {
      setCaliperEnd({ x, y });
    }
  };

  const calculatedDistanceMm = (() => {
    if (!caliperStart || !caliperEnd) return null;
    const dx = caliperEnd.x - caliperStart.x;
    const dy = caliperEnd.y - caliperStart.y;
    const pixelDist = Math.sqrt(dx * dx + dy * dy);
    return (pixelDist / 8).toFixed(1);
  })();

  useEffect(() => {
    onActiveCaliperChange?.(
      calculatedDistanceMm ? `${calculatedDistanceMm} mm` : null
    );
  }, [calculatedDistanceMm, onActiveCaliperChange]);

  const handlePinActiveCaliper = () => {
    if (!calculatedDistanceMm || !onMeasurementsChange) return;
    const nextItem: ExamMeasurement = {
      id: `meas-${Date.now()}`,
      label: manualLabel.trim() || undefined,
      value: `${calculatedDistanceMm} mm`,
      source: 'caliper',
    };
    onMeasurementsChange([...measurements, nextItem]);
    setManualLabel('');
    setCaliperStart(null);
    setCaliperEnd(null);
  };

  const handleAddManualMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLabel = manualLabel.trim();
    const trimmedVal = manualValue.trim();
    if ((!trimmedLabel && !trimmedVal) || !onMeasurementsChange) return;
    const nextItem: ExamMeasurement = {
      id: `meas-${Date.now()}`,
      label: trimmedLabel || undefined,
      value: trimmedVal,
      source: 'manual',
    };
    onMeasurementsChange([...measurements, nextItem]);
    setManualLabel('');
    setManualValue('');
  };

  const handleRemoveMeasurement = (id: string) => {
    if (!onMeasurementsChange) return;
    onMeasurementsChange(measurements.filter((m) => m.id !== id));
  };

  const hasAdjustments =
    brightness !== 100 ||
    contrast !== 100 ||
    isInverted ||
    zoom !== 100 ||
    isCaliperActive ||
    caliperStart !== null ||
    caliperEnd !== null;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-950/80 border-b border-slate-800 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <Eye className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-semibold text-slate-200">
            {examTitle || t.viewer.defaultTitle}
          </span>
          <span className="text-slate-500 hidden sm:inline">· {t.viewer.subtitle}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setIsInverted((prev) => !prev)}
            disabled={isCropping}
            title={t.viewer.invert}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors disabled:opacity-40 ${
              isInverted
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {t.viewer.invert}
          </button>

          <button
            type="button"
            onClick={() => setIsCaliperActive((prev) => !prev)}
            disabled={isCropping}
            title={t.viewer.caliper}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1 disabled:opacity-40 ${
              isCaliperActive
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Ruler className="w-3 h-3" />
            <span>{t.viewer.caliper}</span>
          </button>

          <button
            type="button"
            onClick={() => setZoom((prev) => Math.min(prev + 25, 250))}
            disabled={isCropping || zoom >= 250}
            className="p-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            title={t.viewer.zoomIn}
            aria-label={t.viewer.zoomIn}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setZoom((prev) => Math.max(prev - 25, 100))}
            disabled={isCropping || zoom <= 100}
            className="p-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            title={t.viewer.zoomOut}
            aria-label={t.viewer.zoomOut}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          {onRotateImage && (
            <button
              type="button"
              onClick={onRotateImage}
              disabled={isRotating || isCropping}
              className="px-2 py-1 rounded text-[11px] font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition-colors flex items-center gap-1"
              title={t.viewer.rotateTooltip}
              aria-label={t.viewer.rotateTooltip}
            >
              <RotateCw className={`w-3 h-3 ${isRotating ? 'animate-spin' : ''}`} />
              <span>{t.viewer.rotate}</span>
            </button>
          )}

          {onCropImage && (
            <button
              type="button"
              onClick={handleToggleCropMode}
              disabled={isRotating || isApplyingCrop}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1 disabled:opacity-40 ${
                isCropping
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
              title={t.viewer.cropTooltip}
              aria-label={t.viewer.cropTooltip}
            >
              <Crop className="w-3 h-3" />
              <span>{t.viewer.crop}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetFilters}
            disabled={isCropping || !hasAdjustments}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1 ${
              hasAdjustments && !isCropping
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30'
                : 'bg-slate-800/70 text-slate-500 cursor-not-allowed opacity-50'
            }`}
            title={t.viewer.resetTooltip}
            aria-label={t.viewer.resetTooltip}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t.viewer.reset}</span>
          </button>
        </div>
      </div>

      {/* Main Image Canvas View */}
      <div
        ref={containerRef}
        onClick={handleContainerClick}
        className={`relative w-full aspect-4/3 sm:aspect-16/10 bg-black overflow-hidden ${
          isCropping
            ? 'cursor-default touch-none select-none'
            : isCaliperActive
              ? 'cursor-crosshair touch-none'
              : 'cursor-default'
        }`}
      >
        <img
          src={displayedImageUrl}
          alt={t.viewer.defaultTitle}
          onLoad={(e) => {
            const target = e.currentTarget;
            setNaturalSize({
              width: target.naturalWidth,
              height: target.naturalHeight,
            });
          }}
          style={{
            filter: `brightness(${brightness}%) contrast(${contrast}%) ${
              isInverted ? 'invert(1)' : ''
            }`,
            transform: `scale(${isCropping ? 1 : zoom / 100})`,
            transition: 'transform 0.15s ease-out, filter 0.15s ease-out',
          }}
          className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
        />

        {/* Interactive Crop Overlay strictly aligned to rendered image bounds */}
        {isCropping && imgBounds && (
          <div
            style={{
              left: `${imgBounds.left}px`,
              top: `${imgBounds.top}px`,
              width: `${imgBounds.width}px`,
              height: `${imgBounds.height}px`,
            }}
            className="absolute z-20 touch-none select-none"
          >
            {/* Darkened outer masks */}
            <div
              style={{
                top: 0,
                left: 0,
                right: 0,
                height: `${cropRect.y * 100}%`,
              }}
              className="absolute bg-black/60 pointer-events-none"
            />
            <div
              style={{
                top: `${(cropRect.y + cropRect.height) * 100}%`,
                left: 0,
                right: 0,
                bottom: 0,
              }}
              className="absolute bg-black/60 pointer-events-none"
            />
            <div
              style={{
                top: `${cropRect.y * 100}%`,
                height: `${cropRect.height * 100}%`,
                left: 0,
                width: `${cropRect.x * 100}%`,
              }}
              className="absolute bg-black/60 pointer-events-none"
            />
            <div
              style={{
                top: `${cropRect.y * 100}%`,
                height: `${cropRect.height * 100}%`,
                left: `${(cropRect.x + cropRect.width) * 100}%`,
                right: 0,
              }}
              className="absolute bg-black/60 pointer-events-none"
            />

            {/* Draggable Selection Box */}
            <div
              style={{
                left: `${cropRect.x * 100}%`,
                top: `${cropRect.y * 100}%`,
                width: `${cropRect.width * 100}%`,
                height: `${cropRect.height * 100}%`,
              }}
              onPointerDown={(e) => handleCropPointerDown('move', e)}
              onPointerMove={handleCropPointerMove}
              onPointerUp={handleCropPointerUp}
              onPointerCancel={handleCropPointerUp}
              className="absolute border-2 border-cyan-400 cursor-move shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
            >
              {/* Rule of thirds guides */}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/3 left-0 right-0 border-t border-white/25" />
                <div className="absolute top-2/3 left-0 right-0 border-t border-white/25" />
                <div className="absolute left-1/3 top-0 bottom-0 border-l border-white/25" />
                <div className="absolute left-2/3 top-0 bottom-0 border-l border-white/25" />
              </div>

              {/* 4 Corner Handles */}
              <div
                onPointerDown={(e) => handleCropPointerDown('nw', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute -top-3 -left-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize"
              >
                <span className="w-3.5 h-3.5 rounded-sm bg-cyan-400 border-2 border-slate-950 shadow" />
              </div>
              <div
                onPointerDown={(e) => handleCropPointerDown('ne', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute -top-3 -right-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize"
              >
                <span className="w-3.5 h-3.5 rounded-sm bg-cyan-400 border-2 border-slate-950 shadow" />
              </div>
              <div
                onPointerDown={(e) => handleCropPointerDown('sw', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute -bottom-3 -left-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize"
              >
                <span className="w-3.5 h-3.5 rounded-sm bg-cyan-400 border-2 border-slate-950 shadow" />
              </div>
              <div
                onPointerDown={(e) => handleCropPointerDown('se', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute -bottom-3 -right-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize"
              >
                <span className="w-3.5 h-3.5 rounded-sm bg-cyan-400 border-2 border-slate-950 shadow" />
              </div>

              {/* 4 Edge Midpoint Handles */}
              <div
                onPointerDown={(e) => handleCropPointerDown('n', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-10 h-5 flex items-center justify-center cursor-ns-resize"
              >
                <span className="w-6 h-1.5 rounded-full bg-cyan-400 border border-slate-950 shadow" />
              </div>
              <div
                onPointerDown={(e) => handleCropPointerDown('s', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-10 h-5 flex items-center justify-center cursor-ns-resize"
              >
                <span className="w-6 h-1.5 rounded-full bg-cyan-400 border border-slate-950 shadow" />
              </div>
              <div
                onPointerDown={(e) => handleCropPointerDown('w', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute top-1/2 -left-2.5 -translate-y-1/2 w-5 h-10 flex items-center justify-center cursor-ew-resize"
              >
                <span className="w-1.5 h-6 rounded-full bg-cyan-400 border border-slate-950 shadow" />
              </div>
              <div
                onPointerDown={(e) => handleCropPointerDown('e', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                className="absolute top-1/2 -right-2.5 -translate-y-1/2 w-5 h-10 flex items-center justify-center cursor-ew-resize"
              >
                <span className="w-1.5 h-6 rounded-full bg-cyan-400 border border-slate-950 shadow" />
              </div>
            </div>
          </div>
        )}

        {!isCropping && caliperStart && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
            <circle
              cx={caliperStart.x}
              cy={caliperStart.y}
              r={4}
              fill="#f59e0b"
              stroke="#ffffff"
              strokeWidth={1.5}
            />
            {caliperEnd && (
              <>
                <line
                  x1={caliperStart.x}
                  y1={caliperStart.y}
                  x2={caliperEnd.x}
                  y2={caliperEnd.y}
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                />
                <circle
                  cx={caliperEnd.x}
                  cy={caliperEnd.y}
                  r={4}
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                <rect
                  x={(caliperStart.x + caliperEnd.x) / 2 - 28}
                  y={(caliperStart.y + caliperEnd.y) / 2 - 20}
                  width={56}
                  height={18}
                  rx={4}
                  fill="#0f172a"
                  stroke="#f59e0b"
                  strokeWidth={1}
                />
                <text
                  x={(caliperStart.x + caliperEnd.x) / 2}
                  y={(caliperStart.y + caliperEnd.y) / 2 - 7}
                  fill="#f59e0b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="bold"
                  textAnchor="middle"
                >
                  {calculatedDistanceMm} mm
                </text>
              </>
            )}
          </svg>
        )}

        {!isCropping && isCaliperActive && (
          <div className="absolute top-3 left-3 bg-slate-950/85 border border-amber-500/40 px-2.5 py-1 rounded text-xs text-amber-300 flex items-center gap-1.5 shadow-md backdrop-blur-sm pointer-events-none">
            <Ruler className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {!caliperStart
                ? t.viewer.caliperStart
                : !caliperEnd
                ? t.viewer.caliperEnd
                : `${t.viewer.caliperResult}: ${calculatedDistanceMm} mm`}
            </span>
          </div>
        )}
      </div>

      {/* Crop Action Bar */}
      {isCropping && (
        <div className="px-3.5 py-2.5 bg-cyan-950/60 border-t border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-cyan-200">
            <Crop className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="text-[11px] font-medium">{t.viewer.cropHint}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isAlreadyCropped && (
              <button
                type="button"
                onClick={handleRestoreOriginalImage}
                disabled={isApplyingCrop}
                className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-[11px] font-medium transition-colors"
              >
                {lang === 'en'
                  ? 'Full image'
                  : lang === 'es'
                    ? 'Imagen completa'
                    : 'Imagem inteira'}
              </button>
            )}
            <button
              type="button"
              onClick={handleConfirmCrop}
              disabled={isApplyingCrop}
              className="px-3 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-[11px] font-bold flex items-center gap-1 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t.viewer.applyCrop}</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Range Sliders */}
      <div className="px-4 py-2.5 bg-slate-950/90 border-t border-slate-800 grid grid-cols-2 gap-4 text-xs">
        <div className="flex items-center gap-2">
          <Sun className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-slate-400 text-[11px] w-14 shrink-0 truncate">
            {t.viewer.brightness}
          </span>
          <input
            type="range"
            min="40"
            max="180"
            value={brightness}
            onChange={(e) => setBrightness(Number(e.target.value))}
            className="w-full accent-cyan-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
          <span className="text-slate-400 font-mono text-[10px] w-8 text-right tabular-nums">
            {brightness}%
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Contrast className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="text-slate-400 text-[11px] w-14 shrink-0 truncate">
            {t.viewer.contrast}
          </span>
          <input
            type="range"
            min="50"
            max="200"
            value={contrast}
            onChange={(e) => setContrast(Number(e.target.value))}
            className="w-full accent-cyan-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
          <span className="text-slate-400 font-mono text-[10px] w-8 text-right tabular-nums">
            {contrast}%
          </span>
        </div>
      </div>

      {/* Measurements Panel synced directly to Report Generation */}
      {onMeasurementsChange && (
        <div className="px-3.5 py-3 bg-slate-950 border-t border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" />
              <span>{t.viewer.measurementsTitle}</span>
            </span>
            <span className="text-[11px] text-slate-400">
              {t.viewer.caliperAutoHint}
            </span>
          </div>

          {(calculatedDistanceMm || measurements.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {calculatedDistanceMm && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-medium">
                  <Ruler className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>
                    Caliper: <strong className="font-mono">{calculatedDistanceMm} mm</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handlePinActiveCaliper}
                    className="ml-1 px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 text-[10px] font-semibold flex items-center gap-1 transition-colors"
                    title={t.viewer.pinCaliper}
                  >
                    <Pin className="w-2.5 h-2.5" />
                    <span>{t.viewer.pinCaliper}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCaliperStart(null);
                      setCaliperEnd(null);
                    }}
                    className="text-amber-300/70 hover:text-amber-100 ml-0.5"
                    aria-label="Clear caliper"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {measurements.map((m) => (
                <div
                  key={m.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-900/50 border border-teal-700/60 text-cyan-100 text-[11px] font-medium"
                >
                  <span>
                    {m.label && m.value ? (
                      <>
                        {m.label}: <strong className="font-mono">{m.value}</strong>
                      </>
                    ) : m.label ? (
                      <strong>{m.label}</strong>
                    ) : (
                      <strong className="font-mono">{m.value}</strong>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveMeasurement(m.id)}
                    className="text-cyan-300/70 hover:text-white"
                    aria-label="Remove measurement"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
            <p className="text-[11px] text-slate-400">
              {t.viewer.manualMeasureHint}
            </p>
            <form onSubmit={handleAddManualMeasurement} className="grid grid-cols-12 gap-1.5">
              <input
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                placeholder={t.viewer.labelPlaceholder}
                className="col-span-5 min-w-0 text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
              <input
                type="text"
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
                placeholder={t.viewer.valuePlaceholder}
                className="col-span-4 min-w-0 text-xs px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
              <button
                type="submit"
                disabled={!manualLabel.trim() && !manualValue.trim()}
                className="col-span-3 px-2 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-700 disabled:opacity-40 text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.viewer.addMeasureBtn}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
