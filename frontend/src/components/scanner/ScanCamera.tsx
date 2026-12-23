import React, { useEffect, useRef, useState } from 'react';
import { Flashlight, FlashlightOff, Loader2, X } from 'lucide-react';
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

/**
 * The camera. It stays on while an answer is shown: stopping it would make every next guest
 * wait for it to start again, and would switch the light off.
 */
export function ScanCamera({
  t,
  busy,
  answered,
  fast,
  onCode,
  onClose,
  onError,
  onNoLight,
}: {
  t: ScannerText;
  busy: boolean;
  /** An answer is shown, so nothing new is read. */
  answered: boolean;
  fast: boolean;
  onCode: (code: string) => void;
  onClose: () => void;
  onError: () => void;
  onNoLight: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [lightOn, setLightOn] = useState(false);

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

  const round = 'absolute top-3 z-10 grid h-12 w-12 cursor-pointer place-items-center rounded-full';

  return (
    <div ref={root} className="relative h-full w-full text-white">
      <div className={`absolute inset-0 transition-opacity ${answered ? 'opacity-40' : ''}`}>
        <React.Suspense
          fallback={
            <div className="grid h-full place-items-center">
              <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
            </div>
          }
        >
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

      {!answered && (
        <>
          <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
            <div className="grid aspect-square w-[min(66%,18rem)] max-h-full place-items-center rounded-3xl border-4 border-white shadow-[0_0_0_200vmax_rgb(0_0_0/0.4)]">
              {busy && (
                <span className="rounded-full bg-black/80 p-4">
                  <Loader2 className="h-10 w-10 animate-spin" aria-hidden="true" />
                </span>
              )}
            </div>
          </div>
          <p
            role="status"
            className="absolute bottom-3 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-black/80 px-4 py-1.5 text-center text-base font-bold"
          >
            {busy ? t.checking : fast ? `${t.fastMode} · ${t.pointCamera}` : t.pointCamera}
          </p>
        </>
      )}

      <button
        type="button"
        onClick={onClose}
        aria-label={t.closeCamera}
        className={`${round} left-3 bg-black/70`}
      >
        <X className="h-6 w-6" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => void toggleLight()}
        aria-label={lightOn ? t.lightOff : t.lightOn}
        aria-pressed={lightOn}
        className={`${round} right-3 ${lightOn ? 'bg-adv-orange text-black' : 'bg-black/70'}`}
      >
        {lightOn ? (
          <FlashlightOff className="h-6 w-6" aria-hidden="true" />
        ) : (
          <Flashlight className="h-6 w-6" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
