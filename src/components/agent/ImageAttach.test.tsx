import { act, fireEvent, render, screen } from '@testing-library/react';
import { CONSENT_KEY, sendToAgent } from '../../lib/agentActions';
import { compressImage, ImageAttachError } from '../../lib/imageAttach';
import { MobileAssistantContent } from '../../mobile/MobileAssistant';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import { AgentChat } from './AgentChat';

vi.mock('../../lib/agentActions', async (orig) => ({
  ...(await orig<typeof import('../../lib/agentActions')>()),
  sendToAgent: vi.fn(async () => {}),
}));

vi.mock('../../lib/imageAttach', async (orig) => ({
  ...(await orig<typeof import('../../lib/imageAttach')>()),
  compressImage: vi.fn(async () => SMALL),
}));

const SMALL = 'data:image/jpeg;base64,/9j/AAAA';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT_KEY, '1');
  useStore.getState().resetDemo();
  useAssistant.setState({ msgs: [], busy: false, panelOpen: false, fallback: null });
  vi.mocked(sendToAgent).mockClear();
  vi.mocked(compressImage).mockReset().mockImplementation(async () => SMALL);
});

const fileInput = () => screen.getByLabelText('Chọn ảnh gửi kèm') as HTMLInputElement;

async function pickPhoto() {
  const file = new File([new Uint8Array(10)], 'tkb.jpg', { type: 'image/jpeg' });
  await act(async () => {
    fireEvent.change(fileInput(), { target: { files: [file] } });
  });
  return file;
}

describe.each([
  ['desktop', () => render(<AgentChat />)],
  ['mobile', () => render(<MobileAssistantContent isSheet={false} />)],
])('Gửi kèm ảnh (%s)', (_name, mount) => {
  it('chọn ảnh hiện ảnh nhỏ, bỏ được bằng ×, và gửi được khi chưa gõ chữ', async () => {
    mount();
    const send = screen.getByRole('button', { name: 'Gửi' });
    expect(send).toBeDisabled();
    expect(fileInput()).toHaveAttribute('accept', 'image/*');

    const file = await pickPhoto();
    expect(compressImage).toHaveBeenCalledWith(file);
    expect(screen.getByAltText('Ảnh sẽ gửi kèm')).toHaveAttribute('src', SMALL);
    expect(send).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ảnh' }));
    expect(screen.queryByAltText('Ảnh sẽ gửi kèm')).not.toBeInTheDocument();
    expect(send).toBeDisabled();

    await pickPhoto();
    fireEvent.click(send);
    expect(sendToAgent).toHaveBeenCalledWith('', SMALL);
    // gửi xong thì ô soạn trống ảnh
    expect(screen.queryByAltText('Ảnh sẽ gửi kèm')).not.toBeInTheDocument();
  });

  it('gửi kèm câu đã gõ; không có ảnh thì gửi như cũ', async () => {
    mount();
    const box = screen.getByLabelText('Câu hỏi cho Trợ lý');
    fireEvent.change(box, { target: { value: 'Chỉ lấy lớp 10A1' } });
    await pickPhoto();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(sendToAgent).toHaveBeenLastCalledWith('Chỉ lấy lớp 10A1', SMALL);
    fireEvent.change(box, { target: { value: 'Chào' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }));
    expect(sendToAgent).toHaveBeenLastCalledWith('Chào');
  });

  it('ảnh không đọc được thì báo lỗi, không gửi', async () => {
    vi.mocked(compressImage).mockRejectedValueOnce(new ImageAttachError('Không đọc được ảnh này. Bạn thử ảnh JPEG hoặc PNG khác nhé.'));
    mount();
    await pickPhoto();
    expect(screen.getByRole('alert')).toHaveTextContent('Không đọc được ảnh này');
    expect(screen.queryByAltText('Ảnh sẽ gửi kèm')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi' })).toBeDisabled();
  });

  it('khóa nút gửi kèm ảnh khi Trợ lý đang trả lời', () => {
    useAssistant.setState({ busy: true, msgs: [{ id: 1, role: 'user', text: 'Xem ảnh', steps: [] }] });
    mount();
    expect(screen.getByRole('button', { name: 'Gửi kèm ảnh' })).toBeDisabled();
  });

  it('bong bóng câu người dùng hiện ảnh đã gửi kèm', () => {
    useAssistant.setState({ msgs: [{ id: 1, role: 'user', text: 'Thêm thời khóa biểu', image: SMALL, steps: [] }] });
    mount();
    expect(screen.getByAltText('Ảnh đã gửi kèm')).toHaveAttribute('src', SMALL);
    expect(screen.getByText('Thêm thời khóa biểu')).toBeInTheDocument();
  });
});

it('dán ảnh chụp màn hình vào ô câu hỏi (desktop) cũng gửi kèm được', async () => {
  render(<AgentChat />);
  const file = new File([new Uint8Array(10)], 'chup.png', { type: 'image/png' });
  await act(async () => {
    fireEvent.paste(screen.getByLabelText('Câu hỏi cho Trợ lý'), { clipboardData: { files: [file] } });
  });
  expect(compressImage).toHaveBeenCalledWith(file);
  expect(screen.getByAltText('Ảnh sẽ gửi kèm')).toBeInTheDocument();
});
