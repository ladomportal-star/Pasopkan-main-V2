import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * A panel over the scanner page. The browser's own dialog keeps the focus inside, closes on
 * Escape or Back, and gives the focus back to the button that opened it.
 */
export function Sheet({
  title,
  subtitle,
  closeLabel,
  atTop = false,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  closeLabel: string;
  /** For a sheet with a text field: a phone's keyboard covers the bottom of the screen. */
  atTop?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    el.querySelector<HTMLElement>('[data-focus]')?.focus();
    return () => el.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={(e) => {
        e.stopPropagation();
        if (!dialog.current?.open) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      className={`mx-auto max-h-[88dvh] w-full max-w-xl overflow-hidden bg-white p-0 text-adv-slate shadow-2xl backdrop:bg-black/60 sm:my-auto sm:rounded-3xl ${
        atTop ? 'mb-auto mt-0 rounded-b-3xl' : 'mb-0 mt-auto rounded-t-3xl'
      }`}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div
          className={`flex shrink-0 items-start justify-between gap-3 px-5 pb-3 ${
            atTop ? 'pt-[max(1.25rem,env(safe-area-inset-top))]' : 'pt-5'
          }`}
        >
          <div className="min-w-0">
            <h2 id={titleId} className="break-words text-2xl font-black leading-tight">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-sm text-gray-600">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full bg-gray-100"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
