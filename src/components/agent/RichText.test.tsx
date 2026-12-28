import { render } from '@testing-library/react';
import { RichText } from './RichText';

const html = (text: string) => render(<RichText text={text} />).container.innerHTML;

describe('Chữ Trợ lý viết', () => {
  it('in nghiêng phần ước tính, không để lộ dấu sao', () => {
    expect(html('- **Nộp hồ sơ:** 9:00–9:30 *(ước tính 30 phút)*, trùng với **Họp**.')).toBe(
      '<ul><li><strong>Nộp hồ sơ:</strong> 9:00–9:30 <em>(ước tính 30 phút)</em>, trùng với <strong>Họp</strong>.</li></ul>',
    );
    expect(html('*Gợi ý*: nghỉ *một chút* nhé')).toBe('<p><em>Gợi ý</em>: nghỉ <em>một chút</em> nhé</p>');
  });

  it('dấu sao thật của phép nhân hay một dấu sao lẻ vẫn giữ nguyên', () => {
    for (const t of ['2 * 3 * 4 = 24', '5*4*3', 'Mật khẩu có dấu *', 'a *b c']) expect(html(t)).toBe(`<p>${t}</p>`);
  });

  it('chữ đậm đang viết dở hiện đậm luôn, không nháy dấu sao', () => {
    expect(html('Mình đề xuất cho **ngày mai')).toBe('<p>Mình đề xuất cho <strong>ngày mai</strong></p>');
    expect(html('Mình đề xuất cho **')).toBe('<p>Mình đề xuất cho <strong></strong></p>');
  });

  it('gạch đầu dòng bằng dấu sao vẫn là danh sách', () => {
    expect(html('* một\n* *hai*')).toBe('<ul><li>một</li><li><em>hai</em></li></ul>');
  });
});
