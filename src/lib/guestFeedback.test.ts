// submitFeedback khi đã gắn Supabase: khách chưa đăng nhập đi RPC submit_guest_feedback (chỉ ghi), tài khoản đi
// submit_beta_feedback như trước.
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => ({ rpc, auth: {} })) }));

async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  return import('./supabase');
}

const base = { kind: 'idea' as const, mood: 3, message: '  Mong có thêm nhắc lịch.  ', contact: ' @khach ', page: '/lich', viewport: 'mobile' as const };

beforeEach(() => {
  rpc.mockReset();
  localStorage.clear();
});
afterAll(() => vi.unstubAllEnvs());

describe('submitFeedback cho khách', () => {
  it('gọi submit_guest_feedback với trang, thiết bị và mã thiết bị; không ghi cục bộ', async () => {
    const { submitFeedback, getDeviceId, isSupabaseConfigured } = await load();
    expect(isSupabaseConfigured).toBe(true);
    rpc.mockResolvedValue({ data: 'ok', error: null });
    await expect(submitFeedback({ ...base, userId: null })).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('submit_guest_feedback', {
      p_kind: 'idea',
      p_mood: 3,
      p_message: 'Mong có thêm nhắc lịch.',
      p_contact: '@khach',
      p_page: '/lich',
      p_viewport: 'mobile',
      p_device: getDeviceId(),
    });
    expect(localStorage.getItem('nhip-local-feedback')).toBeNull();
  });

  it('đổi mã trạng thái của máy chủ thành lời nhắn dễ hiểu', async () => {
    const { submitFeedback } = await load();
    rpc.mockResolvedValueOnce({ data: 'slow_down', error: null });
    expect((await submitFeedback({ ...base })).error).toMatch(/gửi góp ý gần đây/);
    rpc.mockResolvedValueOnce({ data: 'busy', error: null });
    expect((await submitFeedback({ ...base })).error).toMatch(/tạm đầy/);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Could not find the function' } });
    const res = await submitFeedback({ ...base });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Chưa gửi được/);
  });

  it('chặn trước nội dung quá dài hoặc quá nhiều liên kết, không gọi máy chủ', async () => {
    const { submitFeedback, GUEST_FEEDBACK_MAX_CHARS } = await load();
    expect((await submitFeedback({ ...base, message: 'x'.repeat(GUEST_FEEDBACK_MAX_CHARS + 1) })).ok).toBe(false);
    expect((await submitFeedback({ ...base, message: 'xem https://a.vn http://b.vn www.c.vn' })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('tài khoản đã đăng nhập vẫn đi submit_beta_feedback', async () => {
    const { submitFeedback } = await load();
    rpc.mockResolvedValue({ data: true, error: null });
    await expect(submitFeedback({ ...base, userId: 'u1' })).resolves.toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('submit_beta_feedback', expect.objectContaining({ p_message: 'Mong có thêm nhắc lịch.' }));
    expect(rpc.mock.calls[0][1]).not.toHaveProperty('p_device');
  });
});
