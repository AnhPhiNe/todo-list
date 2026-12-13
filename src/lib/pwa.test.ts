import { watchForUpdates } from './pwa';

it('checks on return, throttles concurrent checks and retries offline failures without activating updates', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(0);
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  let finish!: () => void;
  const update = vi.fn().mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }))
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const reg = { update, waiting: null as object | null };
  const stop = watchForUpdates(reg as unknown as ServiceWorkerRegistration);
  const change = () => document.dispatchEvent(new Event('visibilitychange'));
  try {
    change();
    now.mockReturnValue(900_000);
    visibility.mockReturnValue('hidden');
    change();
    expect(update).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    change();
    now.mockReturnValue(1_800_000);
    change();
    expect(update).toHaveBeenCalledTimes(1);
    finish();
    await Promise.resolve();
    change();
    await Promise.resolve();
    change();
    await Promise.resolve();
    change();
    expect(update).toHaveBeenCalledTimes(3);
    now.mockReturnValue(2_700_000);
    reg.waiting = {};
    change();
    expect(update).toHaveBeenCalledTimes(3);
  } finally {
    stop();
    visibility.mockRestore();
    now.mockRestore();
  }
});
