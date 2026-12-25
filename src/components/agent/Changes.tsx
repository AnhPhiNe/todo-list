import type { Change } from './proposalParts';

/** Các thay đổi, mỗi dòng một thứ: cũ → mới. */
export function Changes({ list }: { list: readonly Change[] }) {
  return (
    <span className={'tro-doi' + (list.some((c) => c.label) ? ' co-ten' : '')}>
      {list.map((c, i) => (
        <span key={i}>
          {c.label && <em>{c.label}</em>}
          <span>
            {c.old && (
              <>
                <s>{c.old}</s>
                <i aria-label="thành">→</i>
              </>
            )}
            <strong>{c.now}</strong>
          </span>
        </span>
      ))}
    </span>
  );
}
