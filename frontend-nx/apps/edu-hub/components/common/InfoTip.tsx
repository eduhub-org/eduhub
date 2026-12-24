import { FC, useEffect, useId, useRef, useState } from 'react';

interface InfoTipProps {
  /** The explanation; nothing is rendered without one. */
  text: string;
  /** Accessible name of the (i) button, e.g. "More about Student". */
  label: string;
}

/** Widest the explanation gets, and the gap it keeps to the edges of the screen, in px. */
const TIP_WIDTH = 256;
const SCREEN_GAP = 8;

/**
 * An optional explanation behind a small (i) (ADR 0015). Opens on hover and keyboard focus on a
 * computer, and by tap on a touch screen; a second tap, a tap elsewhere or Escape closes it. Put it
 * beside a <label>, not inside: a control in there would compete with the labelled one.
 */
export const InfoTip: FC<InfoTipProps> = ({ text, label }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const tooltipId = useId();
  const [box, setBox] = useState({ left: 0, width: TIP_WIDTH });

  // Centred below the (i), but never past the edge of the screen.
  const place = () => {
    if (!ref.current) return;
    const button = ref.current.getBoundingClientRect();
    const screen = document.documentElement.clientWidth;
    const width = Math.min(TIP_WIDTH, screen - 2 * SCREEN_GAP);
    const centred = button.left + button.width / 2 - width / 2;
    const left = Math.max(SCREEN_GAP, Math.min(centred, screen - SCREEN_GAP - width));
    setBox({ left: left - button.left, width });
  };

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      const outside =
        event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node);
      if (outside) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  if (!text.trim()) return null;

  return (
    <span
      ref={ref}
      onPointerEnter={place}
      onFocus={place}
      className="group relative inline-block align-middle"
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => {
          place();
          setOpen((o) => !o);
        }}
        className="inline-flex h-11 w-11 items-center justify-center"
      >
        <span className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-label-secondary text-[10px] font-semibold text-label-secondary">
          i
        </span>
      </button>
      <span
        id={tooltipId}
        role="tooltip"
        style={box}
        className={`absolute top-full z-20 mt-1 rounded border border-border-primary bg-bg-primary p-2 text-sm font-normal text-label-primary shadow-lg ${
          open ? 'block' : 'hidden group-hover:block group-focus-within:block'
        }`}
      >
        {text}
      </span>
    </span>
  );
};
