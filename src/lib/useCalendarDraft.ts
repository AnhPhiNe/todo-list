import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalendarSlot } from './calendar';

export function useCalendarDraft() {
  const [slot, setSlot] = useState<CalendarSlot | null>(null);
  const [preview, setPreview] = useState<CalendarSlot | null>(null);
  const timer = useRef<number | null>(null);
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const close = useCallback(() => {
    stop();
    setSlot(null);
    setPreview(null);
  }, [stop]);
  const open = useCallback((value: CalendarSlot, previewFirst = false) => {
    stop();
    setPreview(value);
    if (previewFirst) {
      setSlot(null);
      // Give the selected time a visible beat before adding the dialog scrim.
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setSlot(value);
      }, 100);
    } else {
      setSlot(value);
    }
  }, [stop]);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (!preview || slot) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, preview, slot]);
  return { slot, preview, open, close, setPreview };
}
