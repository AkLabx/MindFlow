import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Clipboard } from '@capacitor/clipboard';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { copyText, saveFile } from './downloadHelper';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: vi.fn(),
  },
}));

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: {
    writeFile: vi.fn(),
  },
  Directory: {
    Cache: 'CACHE',
  },
}));

vi.mock('@capacitor/share', () => ({
  Share: {
    share: vi.fn(),
  },
}));

vi.mock('@capacitor/clipboard', () => ({
  Clipboard: {
    write: vi.fn(),
  },
}));

describe('downloadHelper notification integration', () => {
  const originalClipboard = navigator.clipboard;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    useNotificationStore.setState({ toasts: [], activePopup: null });
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      writable: true,
      configurable: true,
    });
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('dispatches a mounted success toast via useNotificationStore when copyText succeeds on web', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      writable: true,
      configurable: true,
    });

    const ok = await copyText('hello mindflow');

    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello mindflow');
    const latest = useNotificationStore.getState().toasts.at(-1);
    expect(latest).toMatchObject({
      variant: 'success',
      title: 'Copied',
      message: 'Text copied to clipboard!',
    });
  });

  it('dispatches an error toast when copyText fails on native or web', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Clipboard.write).mockRejectedValue(new Error('Clipboard unavailable'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await copyText('hello');

    expect(ok).toBe(false);
    const latest = useNotificationStore.getState().toasts.at(-1);
    expect(latest).toMatchObject({
      variant: 'error',
      title: 'Copy Failed',
      message: 'Could not copy to clipboard.',
    });
  });

  it('downloads text files cleanly on web without firing error toasts', async () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    URL.createObjectURL = createObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const ok = await saveFile({ data: 'sample', name: 'note.txt', mime: 'text/plain' });

    expect(ok).toBe(true);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(useNotificationStore.getState().toasts).toHaveLength(0);
  });

  it('dispatches an error toast when web file download fails', async () => {
    URL.createObjectURL = vi.fn(() => {
      throw new Error('Blob failed');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await saveFile({ data: 'sample', name: 'note.txt', mime: 'text/plain' });

    expect(ok).toBe(false);
    const latest = useNotificationStore.getState().toasts.at(-1);
    expect(latest).toMatchObject({
      variant: 'error',
      title: 'Download Failed',
      message: 'Failed to download file.',
    });
  });

  it('dispatches an error toast when native file save fails', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Filesystem.writeFile).mockRejectedValue(new Error('Disk full'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const ok = await saveFile({ data: 'sample', name: 'note.txt', mime: 'text/plain' });

    expect(ok).toBe(false);
    expect(Share.share).not.toHaveBeenCalled();
    const latest = useNotificationStore.getState().toasts.at(-1);
    expect(latest).toMatchObject({
      variant: 'error',
      title: 'Save Failed',
      message: 'Failed to save file natively.',
    });
  });
});
