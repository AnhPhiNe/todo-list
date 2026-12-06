import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { isInAppBrowser } from './supabase';
import { InAppBrowserNotice } from '../components/InAppBrowserNotice';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

describe('isInAppBrowser', () => {
  it('nhận Threads, Instagram, Facebook, Zalo, TikTok', () => {
    expect(isInAppBrowser(`${IOS} Barcelona 330.0.0`)).toBe(true);
    expect(isInAppBrowser(`${IOS} Instagram 340.0.0.20.105`)).toBe(true);
    expect(isInAppBrowser(`${IOS} [FBAN/FBIOS;FBAV/450.0.0]`)).toBe(true);
    expect(isInAppBrowser(`${IOS} Zalo/23.12.1`)).toBe(true);
    expect(isInAppBrowser(`${IOS} musical_ly_34.1.0 BytedanceWebview/d8a21c6`)).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36 trill_2023 TikTok 34.0')).toBe(true);
  });
  it('không nhầm Safari hay Chrome thường', () => {
    expect(isInAppBrowser(`${IOS} Version/17.4 Safari/604.1`)).toBe(false);
    expect(isInAppBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36')).toBe(false);
  });
});

describe('InAppBrowserNotice', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  it('hiện trong trình duyệt nhúng, ẩn ở trình duyệt thường', () => {
    vi.stubGlobal('navigator', { userAgent: `${IOS} Barcelona 330.0.0` });
    render(<InAppBrowserNotice />);
    expect(screen.getByRole('note')).toBeTruthy();
    cleanup();
    vi.stubGlobal('navigator', { userAgent: `${IOS} Safari/604.1` });
    render(<InAppBrowserNotice />);
    expect(screen.queryByRole('note')).toBeNull();
  });
});
