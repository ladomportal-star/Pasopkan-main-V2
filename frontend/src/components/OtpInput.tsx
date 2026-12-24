import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  error?: boolean;
  /** Keeps the keyboard open while the code is being checked. */
  readOnly?: boolean;
  /** Id of the text that explains the error. */
  describedBy?: string;
}

/** One real field drawn as separate boxes. A single field is what lets a phone fill in the whole
 *  SMS code, and what makes pasting, deleting and screen readers work as people expect. */
export default function OtpInput({
  value,
  onChange,
  length = 6,
  autoFocus = true,
  error = false,
  readOnly = false,
  describedBy,
}: OtpInputProps) {
  const { lang } = useLanguage();
  const field = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);

  // Typing always continues at the end, because the boxes cannot show a cursor in the middle.
  const cursorToEnd = () => field.current?.setSelectionRange(value.length, value.length);

  return (
    <div className="relative my-4">
      <input
        ref={field}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={value}
        readOnly={readOnly}
        onChange={(e) => {
          const text = e.target.value;
          // A pasted message can hold other numbers; prefer a run of exactly the right length.
          const code = text.split(/\D+/).find((run) => run.length === length);
          onChange((code ?? text.replace(/\D/g, '')).slice(0, length));
        }}
        onFocus={() => { setFocused(true); cursorToEnd(); }}
        onBlur={() => setFocused(false)}
        onSelect={cursorToEnd}
        aria-label={lang === 'lo' ? `ລະຫັດ ${length} ຕົວ` : `${length}-digit code`}
        aria-invalid={error}
        aria-describedby={describedBy}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent outline-none autofill:[-webkit-text-fill-color:transparent] autofill:[transition:background-color_99999s]"
      />
      <div aria-hidden="true" className="pointer-events-none relative flex justify-center gap-2">
        {Array.from({ length }, (_, index) => {
          const digit = value[index];
          const active = focused && !readOnly && index === Math.min(value.length, length - 1);
          return (
            <span
              key={index}
              className={`flex h-15 min-w-0 max-w-15 flex-1 items-center justify-center rounded-2xl border-[1.5px] text-2xl font-bold text-slate-900 transition-colors ${
                error
                  ? 'border-red-600 bg-red-50'
                  : active
                    ? 'border-adv-orange bg-white ring-4 ring-adv-orange/15'
                    : digit
                      ? 'border-adv-orange bg-orange-50'
                      : 'border-slate-300 bg-white'
              }`}
            >
              {digit ?? (active && <span className="h-6 w-0.5 animate-pulse rounded-full bg-adv-orange" />)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
