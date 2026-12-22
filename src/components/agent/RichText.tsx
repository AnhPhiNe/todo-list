import { Fragment } from 'react';

const bold = (line: string) =>
  line.split(/(\*\*[^*]+?\*\*)/g).map((part, i) => (/^\*\*.+\*\*$/.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong> : part));

/** Chữ Trợ lý viết: đoạn văn, danh sách gạch đầu dòng và **in đậm**. */
export function RichText({ text }: { text: string }) {
  const blocks: Array<{ list: boolean; lines: string[] }> = [];
  let gap = true;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    const item = /^[-•*]\s+(.*)$/.exec(line);
    const prev = blocks.at(-1);
    // dòng trống chỉ tách đoạn văn; các gạch đầu dòng cách nhau vẫn là một danh sách
    if (prev && prev.list === Boolean(item) && (item || !gap)) prev.lines.push(item ? item[1]! : line);
    else blocks.push({ list: Boolean(item), lines: [item ? item[1]! : line] });
    gap = false;
  }
  return (
    <>
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i}>
            {b.lines.map((l, j) => (
              <li key={j}>{bold(l)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {bold(l)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </>
  );
}
