/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AiModelRuntimeRow, AiTaskConfig } from '../types/enrichmentAdmin';

const {
    getAiModelRuntimeMock,
    upsertAiModelRuntimeMock,
    updateAiModelRuntimeMock,
    getAiTaskConfigMock,
    updateAiTaskConfigMock,
    showToastMock,
} = vi.hoisted(() => ({
    getAiModelRuntimeMock: vi.fn(),
    upsertAiModelRuntimeMock: vi.fn(),
    updateAiModelRuntimeMock: vi.fn(),
    getAiTaskConfigMock: vi.fn(),
    updateAiTaskConfigMock: vi.fn(),
    showToastMock: vi.fn(),
}));

vi.mock('../services/enrichmentAdminService', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../services/enrichmentAdminService')>();
    return {
        ...actual,
        getAiModelRuntime: getAiModelRuntimeMock,
        upsertAiModelRuntime: upsertAiModelRuntimeMock,
        updateAiModelRuntime: updateAiModelRuntimeMock,
        getAiTaskConfig: getAiTaskConfigMock,
        updateAiTaskConfig: updateAiTaskConfigMock,
    };
});

vi.mock('@/stores/useNotificationStore', () => ({
    useNotification: () => ({
        showToast: showToastMock,
        toasts: [],
        activePopup: null,
        removeToast: vi.fn(),
        showPopup: vi.fn(),
        closePopup: vi.fn(),
    }),
}));

import { AiModelRuntimePanel } from '../components/AiModelRuntimePanel';
import { TaskTuningPanel } from '../components/TaskTuningPanel';

const renderWithQueryClient = (ui: React.ReactElement) => {
    const client = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });
    return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

const sampleRuntimeRows: AiModelRuntimeRow[] = [
    {
        model: 'gemini-3.1-flash-lite',
        api_key_name: 'GEMINI_API_KEY_1',
        provider: 'google',
        priority: 10,
        enabled: true,
        health_score: 96,
        rpm_limit: 14,
        rpd_limit: 500,
        minute_requests: 2,
        daily_requests: 44,
        rpd_exhausted: false,
        available_after: null,
        last_http_status: 200,
        last_error: null,
        updated_at: '2026-12-29T10:00:00Z',
    },
    {
        model: 'openrouter/free',
        api_key_name: 'OPENROUTER_API_KEY',
        provider: 'openrouter',
        priority: 90,
        enabled: true,
        health_score: 68,
        rpm_limit: 20,
        rpd_limit: 50,
        minute_requests: 0,
        daily_requests: 50,
        rpd_exhausted: true,
        available_after: '2099-01-01T00:00:00Z',
        last_http_status: 429,
        last_error: 'free-models-per-day quota exceeded',
        updated_at: '2026-12-29T11:00:00Z',
    },
];

const sampleTaskConfigs: AiTaskConfig[] = [
    {
        task: 'ask_ai_tutor',
        batch_size: 1,
        priority: 10,
        visibility_timeout: 60,
        max_attempts: 3,
        cooldown_seconds: 30,
        is_enabled: true,
        model_chain: ['gemini-3.1-flash-lite', 'openrouter/free'],
    },
];

describe('OpenRouter Free Fallback Admin UI', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAiModelRuntimeMock.mockResolvedValue(sampleRuntimeRows);
        upsertAiModelRuntimeMock.mockImplementation(async (row) => ({
            ...row,
            health_score: 100,
            minute_requests: 0,
            daily_requests: 0,
            rpd_exhausted: false,
            available_after: null,
            last_http_status: null,
            last_error: null,
            updated_at: '2026-12-29T12:00:00Z',
        }));
        updateAiModelRuntimeMock.mockImplementation(async (model, apiKeyName, updates) => ({
            ...sampleRuntimeRows[1],
            model,
            api_key_name: apiKeyName,
            ...updates,
        }));
        getAiTaskConfigMock.mockResolvedValue(sampleTaskConfigs);
        updateAiTaskConfigMock.mockImplementation(async (task, updates) => ({
            ...sampleTaskConfigs[0],
            task,
            ...updates,
        }));
    });

    afterEach(() => {
        cleanup();
    });

    describe('AiModelRuntimePanel', () => {
        it('renders Google and OpenRouter badges, status chips, 44px touch targets, and no secret values', async () => {
            const { container } = renderWithQueryClient(<AiModelRuntimePanel />);

            await screen.findByText('gemini-3.1-flash-lite');

            // Verify MWG responsive-table region accessibility semantics
            const region = screen.getByRole('region', {
                name: /AI model runtime limits/i,
            });
            expect(region.getAttribute('tabindex')).toBe('0');

            const table = within(region);
            expect(table.getByText('openrouter/free')).not.toBeNull();
            expect(table.getByText('Google')).not.toBeNull();
            expect(table.getByText('OpenRouter')).not.toBeNull();
            expect(table.getByText('Ready')).not.toBeNull();
            expect(table.getByText('RPD Exhausted')).not.toBeNull();
            expect(table.getByText('GEMINI_API_KEY_1')).not.toBeNull();
            expect(table.getByText('OPENROUTER_API_KEY')).not.toBeNull();

            // Verify zero secret key values appear anywhere in DOM text
            expect(container.textContent).not.toMatch(/sk-or-v1-|AIza[0-9A-Za-z_-]{10,}/);
            expect(container.textContent).toContain('Supabase Edge Function Secrets');
            expect(container.textContent).toContain('1,000');

            // Verify interactive buttons meet >=44px touch target class standard
            const buttons = Array.from(container.querySelectorAll('button'));
            expect(buttons.length).toBeGreaterThan(0);
            for (const btn of buttons) {
                expect(btn.className).toContain('min-h-[44px]');
            }
        });

        it('rejects non-:free OpenRouter slugs with aria-invalid="true" and error text', async () => {
            renderWithQueryClient(<AiModelRuntimePanel />);
            await screen.findByText('gemini-3.1-flash-lite');

            fireEvent.click(screen.getByRole('button', { name: /Add OpenRouter Free Model/i }));

            const modelInput = screen.getByLabelText(/OpenRouter Free Model ID/i);
            expect(modelInput.getAttribute('aria-invalid')).toBe('false');
            const initialDescribedBy = modelInput.getAttribute('aria-describedby') ?? '';
            expect(initialDescribedBy).not.toContain('error');

            fireEvent.change(modelInput, { target: { value: 'openai/gpt-4o' } });
            fireEvent.blur(modelInput);

            expect(modelInput.getAttribute('aria-invalid')).toBe('true');
            const modelErrorId = modelInput.getAttribute('data-error') ?? '';
            expect(modelErrorId).toContain('or-model-error');
            const errorDescribedBy = modelInput.getAttribute('aria-describedby') ?? '';
            expect(errorDescribedBy).toContain(modelErrorId);
            const modelErrorEl = document.getElementById(modelErrorId);
            expect(modelErrorEl?.textContent).toMatch(/Only zero-cost OpenRouter slugs/i);

            fireEvent.click(screen.getByRole('button', { name: /Save Free Model/i }));
            expect(upsertAiModelRuntimeMock).not.toHaveBeenCalled();

            // Verify raw secret values pasted into Key Env Name are rejected
            const keyNameInput = screen.getByLabelText(/Key Env Name/i);
            fireEvent.change(keyNameInput, { target: { value: 'sk-or-v1-not-a-name' } });
            fireEvent.blur(keyNameInput);
            expect(keyNameInput.getAttribute('aria-invalid')).toBe('true');
            const keyErrorId = keyNameInput.getAttribute('data-error') ?? '';
            expect(keyErrorId).toContain('or-key-name-error');
            expect(keyNameInput.getAttribute('aria-describedby') ?? '').toContain(keyErrorId);
            const keyErrorEl = document.getElementById(keyErrorId);
            expect(keyErrorEl?.textContent).toMatch(/never a secret API key value/i);
        });

        it('submits a valid :free OpenRouter row with default rpm_limit 20 and rpd_limit 50', async () => {
            renderWithQueryClient(<AiModelRuntimePanel />);
            await screen.findByText('gemini-3.1-flash-lite');

            fireEvent.click(screen.getByRole('button', { name: /Add OpenRouter Free Model/i }));

            const modelInput = screen.getByLabelText(/OpenRouter Free Model ID/i);
            fireEvent.change(modelInput, { target: { value: 'qwen/qwen3-coder:free' } });

            fireEvent.click(screen.getByRole('button', { name: /Save Free Model/i }));

            await waitFor(() => {
                expect(upsertAiModelRuntimeMock).toHaveBeenCalledTimes(1);
            });

            expect(upsertAiModelRuntimeMock).toHaveBeenCalledWith({
                model: 'qwen/qwen3-coder:free',
                api_key_name: 'OPENROUTER_API_KEY',
                provider: 'openrouter',
                priority: 90,
                enabled: true,
                rpm_limit: 20,
                rpd_limit: 50,
            });
            expect(showToastMock).toHaveBeenCalledWith(
                expect.objectContaining({ variant: 'success' })
            );
        });

        it('calls updateAiModelRuntime on Disable and Reset Cooldown actions', async () => {
            renderWithQueryClient(<AiModelRuntimePanel />);
            await screen.findByText('gemini-3.1-flash-lite');

            fireEvent.click(
                screen.getByRole('button', {
                    name: /Disable openrouter\/free \(OPENROUTER_API_KEY\)/i,
                })
            );

            await waitFor(() => {
                expect(updateAiModelRuntimeMock).toHaveBeenCalledWith(
                    'openrouter/free',
                    'OPENROUTER_API_KEY',
                    { enabled: false }
                );
            });

            fireEvent.click(
                screen.getByRole('button', {
                    name: /Reset cooldown for openrouter\/free \(OPENROUTER_API_KEY\)/i,
                })
            );

            await waitFor(() => {
                expect(updateAiModelRuntimeMock).toHaveBeenCalledWith(
                    'openrouter/free',
                    'OPENROUTER_API_KEY',
                    expect.objectContaining({
                        rpd_exhausted: false,
                        last_error: null,
                        available_after: expect.any(String),
                    })
                );
            });
        });

        it('renders an actionable error state with Retry button on load failure', async () => {
            getAiModelRuntimeMock
                .mockRejectedValueOnce(new Error('Network offline'))
                .mockResolvedValueOnce(sampleRuntimeRows);

            renderWithQueryClient(<AiModelRuntimePanel />);
            await screen.findByText(/Failed to load AI model runtime: Network offline/i);

            fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
            await screen.findByText('gemini-3.1-flash-lite');
        });
    });

    describe('TaskTuningPanel', () => {
        it('renders Gemini and OpenRouter Free badges, validates non-:free slugs, and saves an added :free model', async () => {
            renderWithQueryClient(<TaskTuningPanel />);

            await screen.findByText('ask_ai_tutor');
            expect(screen.getByText('Gemini')).not.toBeNull();
            expect(screen.getByText('OpenRouter Free')).not.toBeNull();

            fireEvent.click(screen.getByRole('button', { name: /Edit ask_ai_tutor/i }));

            const appendInput = screen.getByLabelText(/Append fallback model/i);
            fireEvent.change(appendInput, { target: { value: 'openai/gpt-4o' } });
            fireEvent.blur(appendInput);

            expect(appendInput.getAttribute('aria-invalid')).toBe('true');
            const appendDescribedBy = appendInput.getAttribute('aria-describedby') ?? '';
            const appendErrorId = appendDescribedBy
                .split(/\s+/)
                .find((id) => id.includes('error'));
            expect(appendErrorId).toBeTruthy();
            const appendErrorEl = document.getElementById(appendErrorId!);
            expect(appendErrorEl?.textContent).toMatch(
                /Only Gemini\/Gemma IDs or zero-cost OpenRouter slugs/i
            );

            fireEvent.click(screen.getByRole('button', { name: /Add Model/i }));
            expect(screen.queryByText('openai/gpt-4o')).toBeNull();

            // Replace with valid :free model and verify error clears immediately
            fireEvent.change(appendInput, { target: { value: 'qwen/qwen3-coder:free' } });
            expect(appendInput.getAttribute('aria-invalid')).toBe('false');

            fireEvent.click(screen.getByRole('button', { name: /Add Model/i }));

            const chainList = screen.getByRole('list', { name: /ask_ai_tutor ordered model chain/i });
            expect(within(chainList).getByText('qwen/qwen3-coder:free')).not.toBeNull();

            fireEvent.click(screen.getByRole('button', { name: /Save ask_ai_tutor/i }));

            await waitFor(() => {
                expect(updateAiTaskConfigMock).toHaveBeenCalledWith('ask_ai_tutor', {
                    batch_size: 1,
                    priority: 10,
                    max_attempts: 3,
                    model_chain: [
                        'gemini-3.1-flash-lite',
                        'openrouter/free',
                        'qwen/qwen3-coder:free',
                    ],
                });
            });
            expect(showToastMock).toHaveBeenCalledWith(
                expect.objectContaining({ variant: 'success', title: 'Task Updated' })
            );
        });
    });
});
