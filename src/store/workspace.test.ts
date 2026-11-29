import { clearAccountStorage, setWorkspaceAccount, workspaceKey } from './workspace';

afterEach(() => {
  setWorkspaceAccount(null);
  localStorage.clear();
});

it('xóa kho của đúng tài khoản, giữ dữ liệu khách và tài khoản khác', () => {
  localStorage.setItem('nhip-v2', 'khach');
  localStorage.setItem(workspaceKey('nhip-v2', 'u1'), 'a');
  localStorage.setItem(`${workspaceKey('nhip-v2', 'u1')}-hong-123`, 'sao-luu');
  localStorage.setItem(workspaceKey('nhip-focus-run', 'u1'), 'b');
  localStorage.setItem('nhip-google-calendar-preview:u1', '1');
  localStorage.setItem(workspaceKey('nhip-v2', 'u10'), 'tai-khoan-khac');
  localStorage.setItem('nhip-google-calendar-preview:u10', '1');
  clearAccountStorage('u1');
  expect(Object.keys(localStorage).sort()).toEqual(['nhip-google-calendar-preview:u10', 'nhip-v2', workspaceKey('nhip-v2', 'u10')].sort());
});
