import { ICONS, type IconName } from './icons';

export function Icon({ name, size, style }: { name: IconName; size?: number; style?: React.CSSProperties }) {
  return (
    <svg
      className="i"
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={size ? { width: size, height: size, ...style } : style}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}
