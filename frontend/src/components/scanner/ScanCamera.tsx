import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Flashlight, FlashlightOff, Keyboard, Loader2, X } from 'lucide-react';
import { cameraConstraints } from '../../lib/cameraConstraints';
import type { ScannerText } from './scannerText';

/** Stands in for the camera when its code could not be downloaded. */
function CameraFailed({ onError }: { onError?: (err: unknown) => void }) {
  useEffect(() => onError?.(new Error('The scanner did not load')), []);
  return null;
}

const LazyScanner = React.lazy(
  () =>
    import('../../lib/qrScanner')
      .then((module) => ({ default: module.Scanner }))
      .catch(() => ({ default: CameraFailed })) as Promise<{ default: React.ComponentType<any> }>,
);

const CORNERS = [
  '-left-1 -top-1 rounded-tl-3xl border-l-[6px] border-t-[6px]',
  '-right-1 -top-1 rounded-tr-3xl border-r-[6px] border-t-[6px]',
  '-bottom-1 -left-1 rounded-bl-3xl border-b-[6px] border-l-[6px]',
  '-bottom-1 -right-1 rounded-br-3xl border-b-[6px] border-r-[6px]',
];

/**
 * The camera, over the whole screen. It stays on while an answer is shown: stopping it would
 * make every next guest wait for it to start again, and would switch the light off.
 */
export function ScanCamera({
  t,
  title,
  gate,
  count,
  last,
  busy,
  covered,
  onCode,
  onClose,
  onTypeCode,
  onError,
  onNoLight,
}: {
  t: ScannerText;
  title: string;
  gate: string;
  count: number;
  /** The guest checked in last, so staff can see that it worked. */
  last?: string;
  busy: boolean;
  /** An answer lies over the camera. */
  covered: boolean;
  onCode: (code: string) => void;
  onClose: () => void;
  onTypeCode: () => void;
  onError: () => void;
  onNoLight: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [lightOn, setLightOn] = useState(false);
  useEffect(() => {
    if (!covered) root.current?.focus();
  }, [covered]);

  const toggleLight = async () => {
    const stream = root.current?.querySelector('video')?.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    try {
      const can = (track.getCapabilities?.() ?? {}) as Record<string, unknown>;
      if (!can.torch) return onNoLight();
      await track.applyConstraints({
        advanced: [{ torch: !lightOn } as unknown as MediaTrackConstraintSet],
      });
      setLightOn(!lightOn);
    } catch (err) {
      console.error('Failed to switch the light', err);
      onNoLight();
    }
  };

  const round = 'grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full';

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t.pointCamera}
      tabIndex={-1}
      inert={covered}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-black text-white outline-none"
    >
      <div className="absolute inset-0">
        <React.Suspense fallback={null}>
          <LazyScanner
            components={{ finder: false, torch: false }}
            styles={{ container: { width: '100%', height: '100%', aspectRatio: 'auto' } }}
            allowMultiple
            constraints={cameraConstraints}
            // Its own beep is the same for good and bad tickets.
            sound={false}
            onScan={(results: Array<{ rawValue?: string }>) => {
              if (results?.[0]?.rawValue) onCode(results[0].rawValue);
            }}
            onError={(err: unknown) => {
              console.error('Camera error:', err);
              onError();
            }}
          />
        </React.Suspense>
      </div>

      <div className="relative z-10 flex items-center gap-3 bg-black/70 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.closeCamera}
          className={`${round} bg-white/20`}
        >
          <X className="h-6 w-6" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-base font-black leading-tight">{title}</p>
          <p className="truncate text-sm text-gray-200">
            {[gate, `${t.checkedIn} ${count.toLocaleString()}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleLight()}
          aria-label={lightOn ? t.lightOff : t.lightOn}
          aria-pressed={lightOn}
          className={`${round} ${lightOn ? 'bg-adv-orange text-black' : 'bg-white/20'}`}
        >
          {lightOn ? (
            <FlashlightOff className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Flashlight className="h-6 w-6" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="pointer-events-none relative grid min-h-0 flex-1 place-items-center">
        {/* The big shadow darkens everything around the frame. */}
        <div className="relative grid aspect-square w-[min(72vw,48dvh)] place-items-center rounded-3xl shadow-[0_0_0_200vmax_rgb(0_0_0/0.45)]">
          {CORNERS.map((corner) => (
            <span key={corner} className={`absolute h-14 w-14 border-adv-orange ${corner}`} />
          ))}
          {busy && (
            <span className="rounded-full bg-black/80 p-4">
              <Loader2 className="h-10 w-10 animate-spin" aria-hidden="true" />
            </span>
          )}
        </div>
      </div>

      <div className="relative z-10 space-y-3 bg-black/70 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-center">
        <p role="status" className="text-xl font-black">
          {busy ? t.checking : t.pointCamera}
        </p>
        {last && (
          <p className="mx-auto flex w-fit max-w-full items-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-sm font-bold text-black">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{last}</span>
          </p>
        )}
        <button
          type="button"
          onClick={onTypeCode}
          className="mx-auto flex min-h-14 w-full max-w-md cursor-pointer items-center justify-center gap-2 rounded-2xl bg-white text-base font-black text-black"
        >
          <Keyboard className="h-5 w-5" aria-hidden="true" />
          {t.typeInstead}
        </button>
      </div>
    </div>,
    document.body,
  );
}
