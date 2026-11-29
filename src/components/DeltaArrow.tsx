/** Mũi tên nhỏ vẽ bằng SVG (lên hoặc xuống) cho chênh lệch so với kỳ trước; màu theo chữ bao quanh. */
export function DeltaArrow({ up, size = 11 }: { up: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} aria-hidden="true" className="d-arrow" style={{ flex: 'none' }}>
      <path d={up ? 'M6 10V2M2.5 5.5 6 2l3.5 3.5' : 'M6 2v8M2.5 6.5 6 10l3.5-3.5'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
