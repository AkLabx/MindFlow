import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  computeQuotaUtilization,
  formatCountdownToIso,
  formatQuotaAmount,
  formatQuotaSeconds,
  formatTierBadgeLabel,
  getQuotaHealthTone,
} from '../quotaFormatters';
import { AiQuotaExhaustedBanner } from '../AiQuotaBadge';
import type { AiQuotaOverview } from '../types';

const mockOverview: AiQuotaOverview = {
  generated_at: '2026-12-26T17:45:00+00:00',
  usage_date_ist: '2026-12-26',
  week_start_ist: '2026-12-21',
  rolling_start_ist: '2026-12-20',
  reset_at: '2026-12-26T18:30:00+00:00',
  tier: 'staff_premium',
  subscription_status: 'free',
  is_premium: true,
  is_staff_tier: true,
  features: [
    {
      feature_name: 'live_talk',
      display_name: 'Live AI Talk & Viva',
      description: 'Hands-free voice coaching',
      icon_key: 'radio',
      quota_unit: 'seconds',
      is_enabled: true,
      is_visible_to_user: true,
      sort_order: 10,
      daily_limit: 7200,
      daily_limit_raw: 120,
      weekly_limit: null,
      daily_used: 727,
      daily_actual_used: 727,
      daily_reset_credit: 0,
      daily_remaining: 6473,
      rolling_7d_used: 2487,
      rolling_7d_actual_used: 2487,
      calendar_week_used: 2487,
      calendar_week_actual_used: 2487,
      weekly_remaining: null,
      input_tokens_7d: 162442,
      output_tokens_7d: 107062,
      daily_series: [
        { usage_date: '2026-12-20', used: 0, actual_used: 0, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: false },
        { usage_date: '2026-12-21', used: 275, actual_used: 275, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
        { usage_date: '2026-12-22', used: 702, actual_used: 702, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
        { usage_date: '2026-12-23', used: 0, actual_used: 0, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
        { usage_date: '2026-12-24', used: 109, actual_used: 109, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
        { usage_date: '2026-12-25', used: 674, actual_used: 674, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
        { usage_date: '2026-12-26', used: 727, actual_used: 727, reset_credit: 0, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
      ],
    },
    {
      feature_name: 'chat',
      display_name: 'AI Doubt Chat',
      description: 'Interactive bilingual chat turns',
      icon_key: 'message',
      quota_unit: 'requests',
      is_enabled: true,
      is_visible_to_user: true,
      sort_order: 20,
      daily_limit: 1000,
      daily_limit_raw: 1000,
      weekly_limit: 5000,
      daily_used: 150,
      daily_actual_used: 200,
      daily_reset_credit: 50,
      daily_remaining: 850,
      rolling_7d_used: 320,
      rolling_7d_actual_used: 370,
      calendar_week_used: 320,
      calendar_week_actual_used: 370,
      weekly_remaining: 4680,
      input_tokens_7d: 0,
      output_tokens_7d: 0,
      daily_series: [
        { usage_date: '2026-12-26', used: 150, actual_used: 200, reset_credit: 50, input_tokens: 0, output_tokens: 0, in_calendar_week: true },
      ],
    },
  ],
};

vi.mock('@/features/auth', () => ({
  useAuth: () => ({ user: { id: 'user-123' } }),
}));

vi.mock('../aiQuotaService', () => ({
  fetchMyAiQuotaOverview: vi.fn(async () => mockOverview),
  readCachedAiQuotaOverview: vi.fn(() => mockOverview),
}));

import AiUsagePage from '../pages/AiUsagePage';

describe('quotaFormatters', () => {
  it('formats exact seconds, requests, and compact durations accurately', () => {
    expect(formatQuotaSeconds(0)).toBe('0s');
    expect(formatQuotaSeconds(45)).toBe('45s');
    expect(formatQuotaSeconds(727)).toBe('12m 07s');
    expect(formatQuotaSeconds(7200, { compact: true })).toBe('2h');
    expect(formatQuotaSeconds(6473, { compact: true })).toBe('1h 47m');
    expect(formatQuotaAmount(3, 'requests', { includeUnitLabel: true })).toBe('3 reqs');
    expect(formatQuotaAmount(1, 'requests', { includeUnitLabel: true })).toBe('1 req');
    expect(formatTierBadgeLabel('staff_premium', true)).toBe('STAFF · Premium Quota');
  });

  it('computes utilization tones and IST countdown accurately', () => {
    expect(computeQuotaUtilization(727, 7200).usedPct).toBe(10);
    expect(
      getQuotaHealthTone({
        is_enabled: true,
        daily_used: 900,
        daily_limit: 900,
        weekly_limit: null,
        weekly_remaining: null,
      })
    ).toBe('exhausted');
    expect(
      getQuotaHealthTone({
        is_enabled: false,
        daily_used: 0,
        daily_limit: 900,
        weekly_limit: null,
        weekly_remaining: null,
      })
    ).toBe('disabled');
    expect(
      formatCountdownToIso('2026-12-26T18:30:00+00:00', Date.parse('2026-12-26T17:27:45+00:00'))
    ).toBe('01:02:15');
  });
});

describe('AiUsagePage & AiQuotaExhaustedBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders dynamic features, exact seconds, reset credit badge, weekly cap, and window toggle', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AiUsagePage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const tierBadge = await screen.findByTestId('ai-usage-tier-badge');
    expect(tierBadge.textContent).toContain('STAFF · Premium Quota');
    expect(screen.getByTestId('ai-quota-card-live_talk').textContent).toContain('12m 07s');
    expect(screen.getByTestId('ai-quota-card-chat').textContent).toContain('Admin reset (+50)');
    expect(screen.getByTestId('ai-quota-card-chat').textContent).toContain('Weekly Cap (Mon–Sun IST)');

    const calTab = screen.getByTestId('ai-usage-window-calendar_week');
    fireEvent.click(calTab);
    expect(calTab.getAttribute('aria-selected')).toBe('true');
  });

  it('renders actionable recovery buttons and IST reset time on exhaustion', () => {
    const onSwitchToChat = vi.fn();
    const onBack = vi.fn();
    render(
      <MemoryRouter>
        <AiQuotaExhaustedBanner
          message="Daily voice chat limit reached."
          resetAt="2026-12-26T18:30:00+00:00"
          onSwitchToChat={onSwitchToChat}
          onBack={onBack}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId('ai-quota-exhausted-banner').textContent).toContain(
      'Resets at 12:00 AM IST'
    );
    fireEvent.click(screen.getByRole('button', { name: /Switch to AI Chat/i }));
    expect(onSwitchToChat).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
