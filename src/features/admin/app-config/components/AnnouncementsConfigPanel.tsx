import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Megaphone,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AnnouncementItem,
  isSafeHttpOrInternalUrl,
  mergeAnnouncements,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export interface AnnouncementsConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function fromDatetimeLocalValue(localVal: string): string | null {
  const trimmed = localVal.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function generateAnnouncementId(): string {
  return `ann-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getAnnouncementWindowError(item: AnnouncementItem): string | null {
  if (!item.startsAt || !item.endsAt) return null;
  const startMs = Date.parse(item.startsAt);
  const endMs = Date.parse(item.endsAt);
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
    return 'End time must be after start time.';
  }
  return null;
}

export const AnnouncementsConfigPanel: React.FC<AnnouncementsConfigPanelProps> = ({
  onDirtyChange,
}) => {
  const { config, updateConfig, startPreview, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const normalizedRemote = useMemo(
    () => mergeAnnouncements(config.announcements),
    [config.announcements]
  );

  const [items, setItems] = useState<AnnouncementItem[]>(normalizedRemote);
  const [expandedId, setExpandedId] = useState<string | null>(
    () => normalizedRemote[0]?.id ?? null
  );
  const [pendingDeleteItem, setPendingDeleteItem] = useState<AnnouncementItem | null>(null);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const savedSnapshot = useMemo(() => JSON.stringify(normalizedRemote), [normalizedRemote]);
  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);
  const draftSnapshot = useMemo(() => JSON.stringify(items), [items]);
  const isDirty = draftSnapshot !== syncedSnapshot;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  useEffect(() => {
    if (savedSnapshot === syncedSnapshot) return;
    if (draftSnapshot === syncedSnapshot || draftSnapshot === savedSnapshot) {
      setItems(normalizedRemote);
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const handleReloadLatest = () => {
    setItems(normalizedRemote);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
    setValidationError(null);
  };

  const handleAdd = () => {
    const newItem: AnnouncementItem = {
      id: generateAnnouncementId(),
      title: 'New Announcement',
      message: '',
      severity: 'info',
      displayType: 'banner',
      dismissible: true,
      targetRoute: '',
      ctaLabel: '',
      startsAt: null,
      endsAt: null,
      enabled: true,
    };
    setItems((prev) => [newItem, ...prev]);
    setExpandedId(newItem.id);
    setValidationError(null);
  };

  const updateItem = (id: string, patch: Partial<AnnouncementItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    setValidationError(null);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    setItems((prev) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const confirmDelete = () => {
    if (!pendingDeleteItem) return;
    setItems((prev) => prev.filter((item) => item.id !== pendingDeleteItem.id));
    if (expandedId === pendingDeleteItem.id) {
      setExpandedId(null);
    }
    setPendingDeleteItem(null);
  };

  const validateAll = (): boolean => {
    for (const item of items) {
      if (!item.title.trim() && !item.message.trim()) {
        setValidationError(`Announcement "${item.id}" must have a title or message.`);
        return false;
      }
      if (!isSafeHttpOrInternalUrl(item.targetRoute)) {
        setValidationError(
          `Announcement "${item.title || item.id}" has an unsafe Target Route. Only internal /routes or https:// URLs are allowed.`
        );
        return false;
      }
      const winErr = getAnnouncementWindowError(item);
      if (winErr) {
        setValidationError(`Announcement "${item.title || item.id}": ${winErr}`);
        return false;
      }
    }
    setValidationError(null);
    return true;
  };

  const handlePreview = () => {
    if (!validateAll()) return;
    startPreview({ announcements: mergeAnnouncements(items) });
  };

  const handlePublish = async () => {
    if (!validateAll()) return;
    const sanitized = mergeAnnouncements(items);
    try {
      await updateConfig('announcements', sanitized, `Updated announcements (${sanitized.length})`);
      setItems(sanitized);
      setSyncedSnapshot(JSON.stringify(sanitized));
      setHasRemoteUpdateWhileDirty(false);
      showToast({
        title: 'Published',
        message: 'Announcements updated remotely.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Publish Failed',
        message: 'Could not update announcements. Please refresh and try again.',
        variant: 'error',
      });
    }
  };

  const getPreviewBadgeClasses = (severity: AnnouncementItem['severity']) => {
    if (severity === 'error') return 'bg-rose-600 text-white';
    if (severity === 'warning') return 'bg-amber-500 text-slate-950';
    return 'bg-indigo-600 text-white';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Scheduled Announcements
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tier 1 banners & modals. Automatically suppressed during active /exam/* and /quiz/session/* runs.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Announcement</span>
        </button>
      </div>

      {hasRemoteUpdateWhileDirty && isDirty && (
        <div
          role="status"
          className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span>Announcements updated remotely while you were editing. Your local draft is preserved.</span>
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-3 rounded-lg font-bold bg-amber-200/80 dark:bg-amber-900/60 hover:bg-amber-300 dark:hover:bg-amber-800 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reload latest
          </button>
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
          <Megaphone className="w-8 h-8 mx-auto text-slate-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            No announcements configured
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add a scheduled banner or modal notice for exam alerts, live tests, or updates.
          </p>
          <button
            type="button"
            onClick={handleAdd}
            className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Create First Announcement</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item, idx) => {
            const isExpanded = expandedId === item.id;
            const isUrlValid = isSafeHttpOrInternalUrl(item.targetRoute);
            const winError = getAnnouncementWindowError(item);
            const titleId = `ann-title-${item.id}`;
            const messageId = `ann-msg-${item.id}`;
            const ctaId = `ann-cta-${item.id}`;
            const routeId = `ann-route-${item.id}`;
            const startsId = `ann-starts-${item.id}`;
            const endsId = `ann-ends-${item.id}`;
            const enabledId = `ann-enabled-${item.id}`;
            const dismissibleId = `ann-dismiss-${item.id}`;

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 overflow-hidden"
              >
                {/* Header Row */}
                <div className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    className="min-h-[44px] flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase shrink-0 ${getPreviewBadgeClasses(item.severity)}`}>
                      {item.displayType}
                    </span>
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {item.title || 'Untitled Announcement'}
                    </span>
                    {!item.enabled && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                        Paused
                      </span>
                    )}
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 ml-auto" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-auto" aria-hidden="true" />
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${item.title || item.id} up`}
                      className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-30 active:scale-95 transition-all cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      aria-label={`Move ${item.title || item.id} down`}
                      className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-30 active:scale-95 transition-all cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteItem(item)}
                      aria-label={`Delete ${item.title || item.id}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Expanded Editor */}
                {isExpanded && (
                  <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-700 space-y-4 bg-white/70 dark:bg-slate-900/40">
                    {/* Inline Card Preview */}
                    <div
                      className={`p-3 rounded-xl flex items-center gap-2.5 text-xs ${getPreviewBadgeClasses(
                        item.severity
                      )}`}
                    >
                      {item.severity === 'error' ? (
                        <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : item.severity === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1">
                        {item.title && <strong className="mr-1.5">{item.title}</strong>}
                        <span>{item.message || 'Announcement message preview...'}</span>
                      </div>
                      {item.ctaLabel && isUrlValid && item.targetRoute && (
                        <span className="px-2 py-0.5 rounded bg-black/15 font-bold shrink-0">
                          {item.ctaLabel}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label
                        htmlFor={enabledId}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5 cursor-pointer"
                      >
                        <input
                          id={enabledId}
                          name={`annEnabled_${item.id}`}
                          type="checkbox"
                          checked={item.enabled}
                          onChange={(e) => updateItem(item.id, { enabled: e.target.checked })}
                          className="h-5 w-5 rounded accent-emerald-600 shrink-0"
                        />
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                          Enabled
                        </span>
                      </label>

                      <label
                        htmlFor={dismissibleId}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5 cursor-pointer"
                      >
                        <input
                          id={dismissibleId}
                          name={`annDismissible_${item.id}`}
                          type="checkbox"
                          checked={item.dismissible}
                          onChange={(e) => updateItem(item.id, { dismissible: e.target.checked })}
                          className="h-5 w-5 rounded accent-indigo-600 shrink-0"
                        />
                        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                          Dismissible
                        </span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor={titleId}
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Title
                        </label>
                        <input
                          id={titleId}
                          name={`annTitle_${item.id}`}
                          type="text"
                          value={item.title}
                          onChange={(e) => updateItem(item.id, { title: e.target.value })}
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                          Display Type
                        </span>
                        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Display type">
                          {(['banner', 'modal'] as const).map((dt) => (
                            <button
                              key={dt}
                              type="button"
                              aria-pressed={item.displayType === dt}
                              onClick={() => updateItem(item.id, { displayType: dt })}
                              className={`min-h-[44px] rounded-xl text-xs font-bold border capitalize active:scale-95 transition-all cursor-pointer ${
                                item.displayType === dt
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {dt}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="md:col-span-2">
                        <label
                          htmlFor={messageId}
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Message
                        </label>
                        <textarea
                          id={messageId}
                          name={`annMessage_${item.id}`}
                          rows={2}
                          value={item.message}
                          onChange={(e) => updateItem(item.id, { message: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div className="md:col-span-2 space-y-1.5">
                        <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                          Severity
                        </span>
                        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Severity">
                          {(['info', 'warning', 'error'] as const).map((sev) => (
                            <button
                              key={sev}
                              type="button"
                              aria-pressed={item.severity === sev}
                              onClick={() => updateItem(item.id, { severity: sev })}
                              className={`min-h-[44px] rounded-xl text-xs font-bold border capitalize active:scale-95 transition-all cursor-pointer ${
                                item.severity === sev
                                  ? getPreviewBadgeClasses(sev) + ' border-transparent'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {sev}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={ctaId}
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          CTA Label (Optional)
                        </label>
                        <input
                          id={ctaId}
                          name={`annCta_${item.id}`}
                          type="text"
                          value={item.ctaLabel}
                          onChange={(e) => updateItem(item.id, { ctaLabel: e.target.value })}
                          placeholder="e.g. Open Mock Tests"
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={routeId}
                          className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Target Route / URL (Optional)
                        </label>
                        <input
                          id={routeId}
                          name={`annRoute_${item.id}`}
                          type="text"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          aria-invalid={!isUrlValid}
                          value={item.targetRoute}
                          onChange={(e) => updateItem(item.id, { targetRoute: e.target.value })}
                          placeholder="/mcqs/test-series or https://..."
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                        />
                        {!isUrlValid && (
                          <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 mt-1">
                            Unsafe URL blocked. Use an internal /route or https:// link.
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor={startsId}
                            className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            Starts At (Optional)
                          </label>
                          {item.startsAt && (
                            <button
                              type="button"
                              onClick={() => updateItem(item.id, { startsAt: null })}
                              className="text-xs font-semibold text-rose-600 dark:text-rose-400 underline min-h-[28px] px-1 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <input
                          id={startsId}
                          name={`annStarts_${item.id}`}
                          type="datetime-local"
                          value={toDatetimeLocalValue(item.startsAt)}
                          onChange={(e) =>
                            updateItem(item.id, { startsAt: fromDatetimeLocalValue(e.target.value) })
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor={endsId}
                            className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                          >
                            Ends At (Optional)
                          </label>
                          {item.endsAt && (
                            <button
                              type="button"
                              onClick={() => updateItem(item.id, { endsAt: null })}
                              className="text-xs font-semibold text-rose-600 dark:text-rose-400 underline min-h-[28px] px-1 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <input
                          id={endsId}
                          name={`annEnds_${item.id}`}
                          type="datetime-local"
                          value={toDatetimeLocalValue(item.endsAt)}
                          aria-invalid={Boolean(winError)}
                          onChange={(e) =>
                            updateItem(item.id, { endsAt: fromDatetimeLocalValue(e.target.value) })
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    {winError && (
                      <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {winError}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
        {isDirty && (
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            Discard Draft
          </button>
        )}
        <button
          type="button"
          onClick={handlePreview}
          className="min-h-[44px] px-5 rounded-xl font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          <Play className="w-4 h-4" aria-hidden="true" />
          <span>Live Preview</span>
        </button>
        <button
          type="button"
          onClick={() => void handlePublish()}
          disabled={isLoading}
          className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>Publish Announcements</span>
        </button>
      </div>

      <ConfirmDialog
        isOpen={pendingDeleteItem !== null}
        onClose={() => setPendingDeleteItem(null)}
        onConfirm={confirmDelete}
        title="Delete Announcement?"
        message={`Remove "${pendingDeleteItem?.title || pendingDeleteItem?.id || ''}" from your announcements draft? You must publish to apply changes live.`}
        confirmText="Delete"
        cancelText="Keep"
        confirmStyle="danger"
      />
    </div>
  );
};
