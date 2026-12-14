import type { AnchorHTMLAttributes, ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';

/** Danh sách phẳng: đường kẻ mảnh giữa các hàng. */
export function List({ className, ...rest }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={`u-list${className ? ' ' + className : ''}`} {...rest} />;
}

type RowBase = { children?: ReactNode; className?: string };
type RowProps = RowBase &
  (
    | ({ href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'children'>)
    | ({ href?: undefined; onClick: NonNullable<ButtonHTMLAttributes<HTMLButtonElement>['onClick']> } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'className' | 'children'>)
    | ({ href?: undefined; onClick?: undefined } & Omit<HTMLAttributes<HTMLLIElement>, 'className' | 'children'>)
  );

/** Một hàng. Hàng bấm được là `a` (có href) hoặc `button` (có onClick), hàng tĩnh là `li` trơn. */
export function Row(props: RowProps) {
  const { className, children, ...rest } = props;
  const cls = `u-row${className ? ' ' + className : ''}`;
  if ('href' in rest && rest.href !== undefined) {
    return (
      <li className="u-li">
        <a className={`${cls} u-row--tap`} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>
          {children}
        </a>
      </li>
    );
  }
  if ('onClick' in rest && rest.onClick) {
    return (
      <li className="u-li">
        <button type="button" className={`${cls} u-row--tap`} {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}>
          {children}
        </button>
      </li>
    );
  }
  return (
    <li className={`u-li ${cls}`} {...(rest as HTMLAttributes<HTMLLIElement>)}>
      {children}
    </li>
  );
}
