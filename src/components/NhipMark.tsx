import { useLe, useLogo } from '../lib/logo';

/** Logo con vịt, đổi theo buổi và dịp lễ. */
export function NhipMark({ size = 30, className }: { size?: number; className?: string }) {
  return <img src={useLogo()} width={size} height={size} className={className} alt="" />;
}

/** tia pháo hoa quanh chấm chữ ị: góc, màu */
const TIA: ReadonlyArray<readonly [number, string]> = [[-90, '#ffd98f'], [-141, '#ff9a78'], [-39, '#ff9a78'], [192, '#ffa9bd'], [-12, '#ffa9bd']];

/**
 * Chữ "Nhịp" của logo (giống nhau cả ngày, dịp lễ thì thêm mũ Noel hoặc tia pháo hoa): bốn chữ cùng một nét, chấm chữ ị là mặt trời, dấu nặng là bóng nắng trên mặt nước.
 * Đây là cỡ ở đầu trang nên bóng nắng gom lại thành một chấm cho rõ; bản lớn hai vạch nằm ở cảnh mở app. Màu nắng lấy từ `color` nơi dùng.
 */
export function NhipChu({ className }: { className?: string }) {
  const le = useLe();
  return (
    <svg viewBox="8 8 227 102" overflow="visible" className={className} role="img" aria-label="Nhịp">
      <g fill="none" stroke="#fff3e0" strokeWidth="12.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 77V44C17 19 37 17 44.5 38L53 62C60 82 83 80 83 55V25" />
        <path d="M109 17V77M109 57C109 35 141 35 141 57V77M165 45V77M189 43V101M189 60C189 37 226 37 226 60C226 83 189 83 189 60" />
      </g>
      <circle cx="165" cy="20" r={le === 'nammoi' ? 8.5 : 10} fill="currentColor" />
      <circle cx="165" cy="99" r="7" fill="currentColor" />
      {le === 'noel' && (
        <g transform="translate(33 44) rotate(-6) scale(.235)" data-le="noel">
          <path d="M-84 -46C-92 -84 -112 -112 -152 -114C-134 -186 -62 -226 0 -204C46 -186 64 -132 62 -84Q-30 -118 -84 -46Z" fill="#dc3b3c" />
          <circle cx="-156" cy="-110" r="28" fill="#fff" />
          <path d="M-86 -38Q-44 -116 64 -80" fill="none" stroke="#fffdf8" strokeWidth="36" strokeLinecap="round" />
        </g>
      )}
      {le === 'nammoi' && (
        <g strokeWidth="5" strokeLinecap="round" data-le="nammoi">
          {TIA.map(([goc, mau]) => (
            <path key={goc} d="M15 0H23" stroke={mau} transform={`translate(165 20) rotate(${goc})`} />
          ))}
        </g>
      )}
    </svg>
  );
}
