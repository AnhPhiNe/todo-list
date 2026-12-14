import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CANH_LIST, type Canh } from '../../lib/canh';
import { useStore } from '../../store/store';
import { Avatar, Button, DayMark, Field, IconButton, Input, List, Panel, Row, Sheet, Swatches, Tabs, Textarea } from '../../ui';
import './ui-showcase.css';

/** Trang mẫu chỉ có ở bản chạy thử (/_ui): mọi component ở mọi trạng thái, có nút đổi 5 cảnh. Dùng để chụp ảnh và tra cứu. */
export function UiShowcase() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [color, setColor] = useState<string | undefined>('#f4cf6b');
  const [sheet, setSheet] = useState(false);
  const say = useStore((s) => s.say);
  const canh = params.get('canh') as Canh | null;
  const setCanh = (c: Canh) => {
    const next = new URLSearchParams(params);
    next.set('canh', c);
    setParams(next, { replace: true });
  };
  return (
    <div className="ui-demo">
      <header className="ui-demo-h">
        <h1>Bộ component</h1>
        <Tabs
          aria-label="Đổi cảnh"
          items={CANH_LIST.map((c) => ({ key: c.key, label: c.ten }))}
          value={(canh ?? 'sunset') as Canh}
          onChange={setCanh}
        />
      </header>

      <section aria-labelledby="ud-btn">
        <h2 id="ud-btn">Button</h2>
        <div className="ud-grid">
          {(['primary', 'text', 'quiet'] as const).map((v) => (
            <div key={v} className="ud-col">
              <small>{v}</small>
              <Button variant={v} icon="plus">Thêm việc</Button>
              <Button variant={v} icon="plus" className="is-hover">Hover (ghi chú)</Button>
              <Button variant={v} disabled>Disabled</Button>
            </div>
          ))}
          <div className="ud-col">
            <small>IconButton</small>
            <IconButton icon="search" aria-label="Tìm việc" />
            <IconButton icon="more" aria-label="Thêm" round={false} className="is-hover" />
            <IconButton icon="x" aria-label="Đóng (khóa)" disabled />
          </div>
        </div>
      </section>

      <section aria-labelledby="ud-tabs">
        <h2 id="ud-tabs">Tabs</h2>
        <Tabs aria-label="Bộ lọc mẫu" value={tab} onChange={setTab} items={[{ key: 'a', label: 'Đang chờ', count: 8 }, { key: 'b', label: 'Để sau', count: 6 }, { key: 'c', label: 'Đã xong' }]} />
      </section>

      <div className="ud-two">
        <section aria-labelledby="ud-panel">
          <h2 id="ud-panel">Panel và List</h2>
          <Panel className="ud-pad">
            <List>
              <Row onClick={() => say('Đã bấm hàng')}>Hàng bấm được (button)</Row>
              <Row href="#ui-link">Hàng liên kết (a)</Row>
              <Row className="is-hover" onClick={() => undefined}>Hàng đang hover (ghi chú)</Row>
              <Row>Hàng tĩnh</Row>
            </List>
          </Panel>
        </section>

        <section aria-labelledby="ud-field">
          <h2 id="ud-field">Field</h2>
          <Panel className="ud-pad ud-stack">
            <Field label="Tên mục tiêu">{(c) => <Input {...c} placeholder="Ví dụ: Hoàn thành đồ án" />}</Field>
            <Field label="Xong khi…" optional>{(c) => <Input {...c} placeholder="Nộp bản hoàn chỉnh" />}</Field>
            <Field label="Tên (lỗi)" error="Đặt cho mục tiêu một cái tên nhé">{(c) => <Input {...c} defaultValue="" />}</Field>
            <Field label="Ghi chú" optional hint="Ctrl Enter để lưu">{(c) => <Textarea {...c} />}</Field>
            <Field label="Khóa">{(c) => <Input {...c} disabled value="Không sửa được" readOnly />}</Field>
          </Panel>
        </section>
      </div>

      <section aria-labelledby="ud-misc">
        <h2 id="ud-misc">Swatches, Avatar, DayMark, Sheet, Toast</h2>
        <div className="ud-row">
          <Swatches aria-label="Màu nhận diện" value={color} onChange={setColor} />
          <Avatar name="An" />
          <Avatar name="An" size={44} />
          <DayMark>13</DayMark>
          <Button variant="quiet" onClick={() => setSheet(true)}>Mở Sheet</Button>
          <Button variant="primary" onClick={() => useStore.setState({ toast: { id: Date.now(), message: 'Đã xếp vào 19:00', undoable: true } })}>Hiện toast</Button>
        </div>
      </section>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Mục tiêu mới" footer={<><Button onClick={() => setSheet(false)}>Tạo mục tiêu</Button><Button variant="text" onClick={() => setSheet(false)}>Hủy</Button></>}>
        <Field label="Tên mục tiêu">{(c) => <Input {...c} placeholder="Ví dụ: Hoàn thành đồ án" />}</Field>
        <div className="u-field">
          <span className="u-field-l">Màu</span>
          <Swatches aria-label="Màu" value={color} onChange={setColor} />
        </div>
      </Sheet>
    </div>
  );
}
