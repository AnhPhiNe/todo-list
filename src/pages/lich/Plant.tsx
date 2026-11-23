/** Cây của một ngày trong Lịch tháng: hạt (còn dang dở), chồi (40–80%), hoa (từ 80%). p < 0 là đất trống. */
export function Plant({ p, flower = '#FF9AC6' }: { p: number; flower?: string }) {
  const soil = <path d="M4 27h18" stroke="rgba(255,255,255,.26)" strokeWidth="1.8" strokeLinecap="round" />;
  if (p < 0)
    return (
      <svg className="plant" viewBox="0 0 26 30" aria-hidden="true">
        {soil}
      </svg>
    );
  if (p < 0.4)
    return (
      <svg className="plant" viewBox="0 0 26 30" aria-hidden="true">
        {soil}
        <path d="M13 21.5c2.2 1.2 3.8 3 3.2 4.6-.5 1.1-1.9 1.4-3.2 1.4s-2.7-.3-3.2-1.4c-.6-1.6 1-3.4 3.2-4.6z" fill="#C49A6C" />
        <path d="M13 21.5c0-1.4 1-2.2 2.4-2.2 0 1.4-1 2.2-2.4 2.2z" fill="#8FD98A" />
      </svg>
    );
  if (p < 0.8)
    return (
      <svg className="plant" viewBox="0 0 26 30" aria-hidden="true">
        {soil}
        <path d="M13 27c-.4-4 .4-7 0-11" stroke="#68C171" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M13 20c-4.5-.2-7-2.6-6.2-5.6 3.5.4 5.5 2.4 6.2 5.6z" fill="#8FE08E" />
        <path d="M13 18.5c4.2-.3 6.5-2.6 5.8-5.3-3.3.4-5.1 2.2-5.8 5.3z" fill="#5CB568" />
      </svg>
    );
  return (
    <svg className="plant" viewBox="0 0 26 30" aria-hidden="true">
      {soil}
      <path d="M13 27c-.6-5 .6-10 0-15" stroke="#68C171" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M13 22c-4.2-.2-6.2-2.2-5.6-4.8 3 .4 4.8 2 5.6 4.8z" fill="#8FE08E" />
      <path d="M13 20.5c3.8-.2 5.6-2 5.1-4.3-2.7.3-4.3 1.7-5.1 4.3z" fill="#5CB568" />
      <g transform="translate(13 9.5)">
        <circle r="6.8" fill={flower} opacity=".16" />
        <g fill={flower}>
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse key={a} cy="-4.6" rx="2.5" ry="4.1" transform={a ? `rotate(${a})` : undefined} />
          ))}
        </g>
        <circle r="2.7" fill="#FFE27A" />
        <circle r="1.4" fill="#F2AA36" />
      </g>
    </svg>
  );
}

/** Dấu hiệu "hôm nay" trong ô tháng: cây non có vòng nét đứt. */
export function TodayPlant() {
  return (
    <svg className="plant" viewBox="0 0 26 30" aria-hidden="true">
      <path d="M4 27h18" stroke="rgba(255,255,255,.3)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13 27V14" stroke="#68C171" strokeWidth="2" strokeLinecap="round" />
      <path d="M13 21c-4 0-6-2-6-5 3 0 6 2 6 5z" fill="#8FE08E" />
      <path d="M13 7c2.4 1.6 3.2 4.2 1.8 6.2-.9.8-2.7.8-3.6 0C9.8 11.2 10.6 8.6 13 7z" fill="#FFB0D2" />
      <circle cx="13" cy="11" r="9" fill="none" stroke="#FFD27A" strokeWidth="1.4" strokeDasharray="2 3" />
    </svg>
  );
}

export const FLOWERS = ['#FF9AC6', '#FFB45C', '#C9B6FF', '#FF8A8A', '#9EC2FF'];
