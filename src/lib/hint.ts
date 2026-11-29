import { useEffect, useRef, useState } from 'react';

const key = (id: string) => `nhip.hint.${id}`;

function read(id: string): number {
  try {
    return Number(localStorage.getItem(key(id))) || 0;
  } catch {
    return 0;
  }
}

/**
 * Chú giải/hướng dẫn không thường trực: tự hiện ở `max` lần mở đầu của màn hình,
 * sau đó ẩn đi; nút "?" (toggle) hiện lại khi cần. Đếm lưu trong localStorage (có try/catch).
 */
export function useHint(id: string, max = 3): { open: boolean; toggle: () => void } {
  const [fresh] = useState(() => read(id) < max);
  const [manual, setManual] = useState(false);
  const counted = useRef(false);
  useEffect(() => {
    if (!fresh || counted.current) return;
    counted.current = true;
    try {
      localStorage.setItem(key(id), String(read(id) + 1));
    } catch {
      /* bộ nhớ bị chặn: chú giải cứ hiện, không sao */
    }
  }, [fresh, id]);
  return { open: fresh || manual, toggle: () => setManual((v) => !v) };
}
