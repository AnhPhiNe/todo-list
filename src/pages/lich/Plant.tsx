/** Cây nhỏ của một ngày trong Lịch tháng: thêm một lá cho mỗi việc đã xong (tối đa 4), nở hoa khi xong hết. */
export function Plant({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const n = Math.min(4, done);
  const bloom = done > 0 && done >= total;
  const top = 21 - n * 3.6;
  return (
    <svg className={'plant' + (bloom ? ' bloom' : '')} viewBox="0 0 24 24" aria-hidden="true" data-testid={bloom ? 'plant-bloom' : 'plant'}>
      <path className="stem" d={`M12 23V${top}`} />
      {Array.from({ length: n }, (_, i) => {
        const y = 20 - i * 3.6;
        return i % 2 ? <path key={i} d={`M12 ${y}c-3 -1 -5 -3 -6 -5c3 0 5 2 6 5Z`} /> : <path key={i} d={`M12 ${y}c3 -1 5 -3 6 -5c-3 0 -5 2 -6 5Z`} />;
      })}
      {bloom && <circle cx="12" cy={top - 1} r="2.6" />}
    </svg>
  );
}
