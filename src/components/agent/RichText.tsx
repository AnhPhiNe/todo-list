import { Fragment } from 'react';

// **đậm**; *nghiêng* chỉ khi dấu sao ôm sát chữ và đứng rời, để "2 * 3" hay "5*4*3" còn nguyên; "**" cuối dòng chưa đóng là đang viết dở
const KIEU = /(\*\*[^*]+?\*\*|(?<![\p{L}\p{N}*])\*(?=[^\s*])[^*]*[^\s*]\*(?![\p{L}\p{N}*])|\*\*[^*]*$)/gu;

const chu = (line: string) =>
  line.split(KIEU).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.replace(/^\*\*|\*\*$/g, '')}</strong>;
    if (i % 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });

/** Chữ Trợ lý viết: đoạn văn, danh sách gạch đầu dòng **in đậm** và *in nghiêng*. */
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
              <li key={j}>{chu(l)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {chu(l)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </>
  );
}
