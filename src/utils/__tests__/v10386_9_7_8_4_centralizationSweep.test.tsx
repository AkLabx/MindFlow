import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { copyTextToClipboard, copyTextWithFeedback } from '@/utils/clipboard';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ChatInput } from '@/features/ai/chat/ChatInput';
import { useNotificationStore } from '@/stores/useNotificationStore';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: vi.fn(() => false),
    getPlatform: vi.fn(() => 'web'),
  },
}));

vi.mock('@capacitor/clipboard', () => ({
  Clipboard: {
    write: vi.fn(async () => undefined),
  },
}));

describe('v1.0.386.9.7.8.4 — App-Wide Centralization Sweep', () => {
  const originalClipboard = navigator.clipboard;
  const originalExecCommand = document.execCommand;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
    vi.mocked(Clipboard.write).mockResolvedValue(undefined);
    useNotificationStore.setState({ toasts: [] });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
    document.execCommand = originalExecCommand;
  });

  describe('copyTextToClipboard SSOT', () => {
    it('uses @capacitor/clipboard on native platforms', async () => {
      vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);

      const result = await copyTextToClipboard('MIND-100001');

      expect(result).toBe(true);
      expect(Clipboard.write).toHaveBeenCalledWith({ string: 'MIND-100001' });
    });

    it('uses navigator.clipboard.writeText on web', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });

      const result = await copyTextToClipboard('Hello MindFlow');

      expect(result).toBe(true);
      expect(writeText).toHaveBeenCalledWith('Hello MindFlow');
    });

    it('falls back to execCommand and cleans up temporary textarea when async APIs fail', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'));
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      vi.mocked(Clipboard.write).mockRejectedValue(new Error('Unavailable'));
      document.execCommand = vi.fn().mockReturnValue(true);

      const beforeCount = document.querySelectorAll('textarea').length;
      const result = await copyTextToClipboard('Fallback Text');
      const afterCount = document.querySelectorAll('textarea').length;

      expect(result).toBe(true);
      expect(document.execCommand).toHaveBeenCalledWith('copy');
      expect(afterCount).toBe(beforeCount);
    });

    it('returns false for empty text and emits toast feedback via copyTextWithFeedback', async () => {
      const emptyResult = await copyTextToClipboard('');
      expect(emptyResult).toBe(false);

      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });

      const ok = await copyTextWithFeedback('Copied Value', {
        successTitle: 'Done',
        successMessage: 'Copied!',
      });
      expect(ok).toBe(true);
      const toasts = useNotificationStore.getState().toasts;
      expect(toasts.length).toBe(1);
      expect(toasts[0]?.variant).toBe('success');
      expect(toasts[0]?.message).toBe('Copied!');
    });
  });

  describe('ConfirmDialog unique IDs & typed confirmation (replaces window.prompt)', () => {
    it('generates distinct title/message IDs across multiple instances and enforces requiredInputText', () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();

      const { container } = render(
        <>
          <ConfirmDialog
            isOpen
            onClose={onClose}
            onConfirm={onConfirm}
            title="Confirm Bulk Update"
            message="Type CONFIRM to proceed."
            confirmText="Update Now"
            requiredInputText="CONFIRM"
          />
          <ConfirmDialog
            isOpen
            onClose={onClose}
            onConfirm={vi.fn()}
            title="Second Dialog"
            message="Secondary message."
          />
        </>
      );

      const headings = container.querySelectorAll('h3[id^="confirm-dialog-title-"]');
      expect(headings.length).toBe(2);
      expect(headings[0].id).not.toBe(headings[1].id);

      const confirmBtn = screen.getByRole('button', { name: 'Update Now' }) as HTMLButtonElement;
      expect(confirmBtn.disabled).toBe(true);

      const input = screen.getByLabelText(/Type "CONFIRM" to confirm/i);
      expect(input.getAttribute('id')).toBeTruthy();
      expect(input.getAttribute('name')).toBe('confirmInput');

      fireEvent.change(input, { target: { value: 'WRONG' } });
      expect(confirmBtn.disabled).toBe(true);

      fireEvent.change(input, { target: { value: 'CONFIRM' } });
      expect(confirmBtn.disabled).toBe(false);

      fireEvent.click(confirmBtn);
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe('ChatInput form id/name accessibility hygiene', () => {
    it('assigns explicit id, name, and htmlFor associations on composer and file inputs', () => {
      const { container } = render(
        <ChatInput
          value=""
          onChange={vi.fn()}
          onSubmit={vi.fn()}
          isLoading={false}
        />
      );

      const textarea = container.querySelector('textarea#ai-chat-composer-input');
      expect(textarea).not.toBeNull();
      expect(textarea?.getAttribute('name')).toBe('chatMessage');

      const docInput = container.querySelector('input#ai-chat-doc-upload');
      expect(docInput).not.toBeNull();
      expect(docInput?.getAttribute('name')).toBe('chatDocuments');
      expect(container.querySelector('label[for="ai-chat-doc-upload"]')).not.toBeNull();

      const imgInput = container.querySelector('input#ai-chat-image-upload');
      expect(imgInput).not.toBeNull();
      expect(imgInput?.getAttribute('name')).toBe('chatImage');
      expect(container.querySelector('label[for="ai-chat-image-upload"]')).not.toBeNull();
    });
  });
});
