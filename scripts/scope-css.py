"""Gắn tiền tố lớp trang vào mọi selector của một file CSS lấy từ mockup, để CSS các trang không đè nhau.

Dùng: python scripts/scope-css.py <vào.css> <ra.css> <lớp-gốc>
Ví dụ: python scripts/scope-css.py raw.css src/pages/hop-viec.css pg-inbox

- `body.ma X`  ->  `.pg-inbox.ma X`   (lớp trạng thái trên body chuyển sang phần tử gốc của trang)
- `:root`, `html`, `body` đứng riêng được giữ nguyên.
- @keyframes và @font-face giữ nguyên; @media được xử lý bên trong.
"""
import re
import sys


def scope_selector(sel: str, root: str) -> str:
    sel = sel.strip()
    if not sel:
        return sel
    if sel in (':root', 'html', 'body', '*') or sel.startswith(('html[', ':root[')):
        return sel
    m = re.match(r'^body((?:\.[\w-]+)+)\s*(.*)$', sel)
    if m:
        rest = m.group(2)
        return f'.{root}{m.group(1)}' + (' ' + rest if rest else '')
    m = re.match(r'^body\s+(.*)$', sel)
    if m:
        return f'.{root} {m.group(1)}'
    return f'.{root} {sel}'


def split_top(css: str):
    """Tách các khối cấp cao nhất: (prelude, body, kết thúc bằng ; hay {})"""
    i, n = 0, len(css)
    while i < n:
        while i < n and css[i].isspace():
            i += 1
        if i >= n:
            break
        if css.startswith('/*', i):
            j = css.index('*/', i) + 2
            yield ('comment', css[i:j], None)
            i = j
            continue
        j = i
        depth = 0
        while j < n and not (css[j] == '{' and True):
            if css[j] == ';' and depth == 0:
                break
            j += 1
        if j >= n or css[j] == ';':
            yield ('stmt', css[i:j + 1], None)
            i = j + 1
            continue
        prelude = css[i:j]
        k = j + 1
        depth = 1
        while k < n and depth:
            if css[k] == '{':
                depth += 1
            elif css[k] == '}':
                depth -= 1
            k += 1
        yield ('rule', prelude, css[j + 1:k - 1])
        i = k


def process(css: str, root: str) -> str:
    out = []
    for kind, a, b in split_top(css):
        if kind == 'comment':
            out.append(a)
        elif kind == 'stmt':
            out.append(a)
        else:
            p = a.strip()
            if p.startswith('@media') or p.startswith('@supports'):
                out.append(f'{p}{{{process(b, root)}}}')
            elif p.startswith('@'):
                out.append(f'{p}{{{b}}}')
            else:
                sels = ','.join(scope_selector(s, root) for s in p.split(','))
                out.append(f'{sels}{{{b}}}')
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    src, dst, root = sys.argv[1:4]
    with open(src, encoding='utf-8') as f:
        css = f.read()
    with open(dst, 'w', encoding='utf-8') as f:
        f.write(process(css, root))
    print('ok', dst)
