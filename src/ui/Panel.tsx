import type { HTMLAttributes } from 'react';

/** Tấm kính theo cảnh: `--panel`, viền trong 1px `--panelEdge`, blur 26px, bo 16. */
export function Panel({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`u-panel${className ? ' ' + className : ''}`} {...rest} />;
}
