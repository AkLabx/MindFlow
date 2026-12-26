import { deckService } from "../services/deckService";
import { useLayoutStore } from '../../../stores/useLayoutStore';
import React, { useState, useEffect, useRef } from 'react';
import {  ArrowLeft, Play, Target, FileText, Settings, Calendar, Type, CheckCircle, Lock, Save, Image } from 'lucide-react';
import { Button } from '../../../components/Button/Button';
import { InitialFilters } from '../../../features/quiz/types';
import { Idiom } from '../../../types/models';
import { MultiSelectDropdown } from '../../../features/quiz/components/ui/MultiSelectDropdown';
import { SegmentedControl } from '../../../features/quiz/components/ui/SegmentedControl';
import { ActiveFiltersBar } from '../../../features/quiz/components/ui/ActiveFiltersBar';
import { cn } from '../../../utils/cn';
import { db } from '../../../lib/db';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { fetchIdiomMetadata, getFilteredIdioms } from './utils/supabaseIdioms';
import { useAuth } from '../../../features/auth/context/AuthContext';
import { useIdiomQuestionIndex, useIdiomFilterCounts, IdiomMetadata } from './hooks/useIdiomFilterCounts';
import { useIdiomProgress } from './hooks/useIdiomProgress';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useNotification } from '@/stores/useNotificationStore';

interface IdiomsConfigProps {
    onStart: (data: Idiom[], filters?: InitialFilters, mode?: 'basic' | 'review') => void;
    onBack: () => void;
}

const emptyFilters: InitialFilters = {
    subject: [],
    topic: [],
    subTopic: [],
    difficulty: [],
    questionType: [],
    examName: [],
    examYear: [],
    examDateShift: [],
    tags: [],
    hasPhoto: [],
    knownStatus: [],
    reviewModeStatus: ["Unseen"]
};

export const IdiomsConfig: React.FC<IdiomsConfigProps> = ({ onStart, onBack }) => {
    const { user, isAdmin } = useAuth();
    const { showToast } = useNotification();
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const setHideGlobalFooter = useLayoutStore(state => state.setHideGlobalFooter);
    useEffect(() => {
        setHideGlobalFooter(true);
        return () => setHideGlobalFooter(false);
    }, [setHideGlobalFooter]);
    const { clearProgress } = useIdiomProgress();
    const [deckName, setDeckName] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [filters, setFilters] = useState<InitialFilters>(emptyFilters);
    const [selectedAlphabets, setSelectedAlphabets] = useState<string[]>([]);
    const [sessionMode, setSessionMode] = useState<'basic' | 'review'>('basic');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

    const [metadata, setMetadata] = useState<IdiomMetadata[]>([]);
    const [isFetchingData, setIsFetchingData] = useState(false);
    const [isInitializing, setIsInitializing] = useState(true);



    useEffect(() => {
        const initConfig = async () => {
            try {
                // HOTFIX: Clear corrupted cache from previous bug
                if (!localStorage.getItem('vocab_cache_cleared_v3')) {
                    await db.clearIdiomMetadataCache?.().catch(()=>console.log('clear method not found'));
                    await db.clearOwsMetadataCache?.().catch(()=>console.log('clear method not found'));
                    await db.clearSynonymMetadataCache?.().catch(()=>console.log('clear method not found'));
                    localStorage.setItem('vocab_cache_cleared_v3', 'true');
                    // Force a full re-sync from backend to fix the columns
                    localStorage.removeItem('idiom_last_sync');
                    localStorage.removeItem('ows_last_sync');
                    localStorage.removeItem('synonym_last_sync');
                }
                // 1. Instantly load from IndexedDB cache (Stale-While-Revalidate)
                const cachedMetadata = await db.getIdiomMetadataCache();
                if (cachedMetadata && cachedMetadata.length > 0) {
                    setMetadata(cachedMetadata);
                    setIsInitializing(false); // Instantly render UI
                }

                // 2. Fetch fresh data in the background (or foreground if no cache)
                const meta = await fetchIdiomMetadata();

                // 3. Update React State & Cache
                setMetadata(meta);
                await db.saveIdiomMetadataCache(meta);
            } catch (e) {
                console.error("Error initializing Idiom configs", e);
            } finally {
                setIsInitializing(false);
            }
        };
        initConfig();
    }, []);

    const index = useIdiomQuestionIndex(metadata);
    const { counts: filterCounts, totalMatchingCount, finalMatchingIds } = useIdiomFilterCounts({
        metadata,
        selectedFilters: sessionMode === 'basic' ? { ...filters, reviewModeStatus: [] } : filters,
        selectedAlphabets: selectedAlphabets,
        index
    });

    const availableExamNames = Object.keys(index.examName || {}).sort();
    const availableExamYears = Object.keys(index.examYear || {}).sort();

    const handleResetProgress = () => {
        setShowResetConfirm(true);
    };

    const confirmResetProgress = async () => {
        setShowResetConfirm(false);
        await clearProgress(sessionMode);
        showToast({ variant: 'success', title: 'Progress Reset', message: 'Progress reset successfully.' });
    };

    const handleFilterChange = (key: keyof InitialFilters, selected: string[]) => {
        setFilters(prev => ({ ...prev, [key]: selected }));
    };

    const handleRemoveFilter = (key: keyof InitialFilters, value?: string) => {
        if (value) {
            setFilters(prev => ({ ...prev, [key]: (prev[key] as string[]).filter(item => item !== value) }));
        } else {
            setFilters(prev => ({ ...prev, [key]: [] }));
        }
    };


    // Predictive Prefetching logic
    const prefetchedDataRef = React.useRef<{ idsHash: string, data: Idiom[] } | null>(null);

    useEffect(() => {
        if (finalMatchingIds.length > 0 && finalMatchingIds.length <= 200) {
            const currentHash = finalMatchingIds.join(',');

            // Don't refetch if we already have it
            if (prefetchedDataRef.current?.idsHash === currentHash) return;

            const timer = setTimeout(async () => {
                try {
                    const data = await getFilteredIdioms(filters, selectedAlphabets, sessionMode, finalMatchingIds);
                    prefetchedDataRef.current = { idsHash: currentHash, data };
                } catch (e) {
                    console.error("Silent prefetch failed", e);
                }
            }, 600); // Wait 600ms after user stops clicking filters

            return () => clearTimeout(timer);
        } else {
             prefetchedDataRef.current = null;
        }
    }, [finalMatchingIds, filters, selectedAlphabets, sessionMode]);

    const handleSaveDeck = async () => {
        setIsSaving(true);
        try {
            if (finalMatchingIds.length === 0) {
                 showToast({ variant: 'warning', message: 'No data found matching current filters.' });
                 return;
            }
            if (!deckName.trim()) {
                 showToast({ variant: 'warning', message: 'Please enter a name for your deck.' });
                 return;
            }
            const data = await getFilteredIdioms(filters, selectedAlphabets, sessionMode, finalMatchingIds);
            if (data.length > 0) {
                 await deckService.createDeck('idiom', {
                     id: crypto.randomUUID(),
                     user_id: user.id,
                     name: deckName,
                     created_at: Date.now(),
                     filters,
                     mode: sessionMode,
                     status: 'active',
                     state: {
                         currentQuestionIndex: 0,
                         answers: {},
                         timeSpent: 0,
                         isPaused: false,
                         markedForReview: []
                     }
                 }, data.map(d => d.id));
                 showToast({ variant: 'success', title: 'Deck Saved', message: 'Deck saved successfully!' });
                 onBack();
            }
        } catch (error) {
            console.error("Error saving deck:", error);
            showToast({ variant: 'error', title: 'Save Failed', message: 'Failed to save deck.' });
        } finally {
            setIsSaving(false);
        }
    };

    const handleStart = async () => {
        setIsFetchingData(true);
        try {
            if (finalMatchingIds.length === 0) {
                 showToast({ variant: 'warning', message: 'No Idioms found matching current filters.' });
                 return;
            }

            let data: Idiom[] = [];
            const currentHash = finalMatchingIds.join(',');

            // Use prefetched data if it's perfectly matched
            if (prefetchedDataRef.current?.idsHash === currentHash) {
                data = prefetchedDataRef.current.data;
            } else {
                data = await getFilteredIdioms(filters, selectedAlphabets, sessionMode, finalMatchingIds);
            }

            if (data.length > 0) {
                onStart(data, filters, sessionMode);
            } else {
                showToast({ variant: 'warning', message: 'No Idioms found matching current filters.' });
            }
        } catch (error) {
            console.error("Error fetching full Idiom data:", error);
            showToast({ variant: 'error', title: 'Load Failed', message: 'Failed to load Idiom data. Please try again.' });
        } finally {
            setIsFetchingData(false);
        }
    };

    if (isInitializing) {
        return <SynapticLoader />;
    }

    return (
                <div className="flex flex-col min-h-screen pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] transition-colors duration-700 relative overflow-y-auto bg-slate-50 dark:bg-slate-900">
            {!user && (
              <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-sm">
                <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-2xl flex flex-col items-center text-center max-w-sm border border-slate-200 dark:border-slate-700">
                  <div className="w-16 h-16 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center mb-4">
                    <Lock className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Unlock Progress Tracking</h3>
                  <p className="text-slate-600 dark:text-slate-300 text-sm mb-6">
                    Sign in to save your vocabulary mastery across devices.
                  </p>
                  <div className="flex gap-3 w-full">
                    <Button onClick={onBack} variant="outline" fullWidth>Back</Button>
                    <Button onClick={() => window.location.hash = '#/'} className="bg-indigo-500 hover:bg-indigo-600 text-white border-none" fullWidth>
                      Sign In
                    </Button>
                  </div>
                </div>
              </div>
            )}
            <div className="sticky top-0 z-50 bg-white/80 dark:bg-gray-900/80 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 px-4 py-3 flex items-center gap-4 mb-6 pt-[max(0.75rem,env(safe-area-inset-top))]">
                <button
                    onClick={onBack}
                    className="p-3 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-all border border-slate-200 dark:border-slate-700 shadow-sm"
                 aria-label="Go back">
                    <ArrowLeft className="w-6 h-6" />
                </button>
                <div>
                    <h1 className="text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                        <Target className="w-7 h-7 text-indigo-500" /> Idioms Config
                    </h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Filter English Idioms & Phrases</p>
                </div>
            </div>

            <div className="flex-1 flex flex-col relative z-10 animate-fade-in w-full max-w-4xl mx-auto">
                {/* Mode Selection */}
                <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-teal-100 shadow-sm mb-6 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <Settings className="w-5 h-5 text-teal-600" />
                        <div>
                            <h3 className="font-bold text-slate-800 dark:text-white text-sm">Session Mode</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{sessionMode === 'basic' ? 'Simple Left/Right swiping' : 'Advanced Anki-style 4-way swiping'}</p>
                        </div>
                    </div>
                    <div className="flex bg-slate-100 dark:bg-slate-900 p-1 rounded-lg">
                        <button
                            onClick={() => setSessionMode('basic')}
                            className={cn("px-4 py-1.5 rounded-md text-sm font-medium transition-all", sessionMode === 'basic' ? "bg-white dark:bg-slate-800 text-teal-600 shadow-sm" : "text-slate-500 hover:text-slate-700 dark:text-slate-400")}
                        >
                            Basic
                        </button>
                        <button
                            onClick={() => setSessionMode('review')}
                            className={cn("px-4 py-1.5 rounded-md text-sm font-medium transition-all", sessionMode === 'review' ? "bg-white dark:bg-slate-800 text-teal-600 shadow-sm" : "text-slate-500 hover:text-slate-700 dark:text-slate-400")}
                        >
                            Review
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Alphabetical Filter */}
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                        <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                            <Type className="w-4 h-4" /> Alphabetical Order
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <button
                                onClick={() => setSelectedAlphabets([])}
                                className={cn(
                                    "px-3 py-2 rounded-lg text-xs font-bold transition-all border shadow-sm",
                                    selectedAlphabets.length === 0
                                        ? "bg-indigo-500 text-white border-indigo-500 ring-2 ring-indigo-200"
                                        : "bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-indigo-300 hover:text-indigo-600"
                                )}
                            >
                                ALL
                            </button>
                            {alphabet.map(letter => {
                                const isSelected = selectedAlphabets.includes(letter);
                                const count = filterCounts.alphabet?.[letter] || 0;
                                const isDisabled = count === 0 && !isSelected;
                                return (
                                    <button
                                        key={letter}
                                        disabled={isDisabled}
                                        onClick={() => setSelectedAlphabets(prev => {
                                            if (isSelected) {
                                                return prev.filter(l => l !== letter).sort();
                                            } else {
                                                return [...prev, letter].sort();
                                            }
                                        })}
                                        className={cn(
                                            "w-9 h-9 flex flex-col items-center justify-center rounded-lg transition-all border",
                                            isSelected
                                                ? "bg-indigo-500 text-white border-indigo-500 shadow-md transform scale-110"
                                                : isDisabled
                                                ? "bg-slate-100 dark:bg-slate-800/50 text-slate-300 dark:text-slate-600 border-slate-100 dark:border-slate-800 cursor-not-allowed"
                                                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-slate-700",
                                        )}
                                    >
                                        <span className="text-xs font-bold">{letter}</span>
                                        {count > 0 && !isSelected && <span className="text-[8px] opacity-60">{count}</span>}
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* Source Name Card */}
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                        <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                            <FileText className="w-4 h-4" /> Source Material
                        </div>
                        <MultiSelectDropdown
                            label="Source Name"
                            options={availableExamNames}
                            selectedOptions={filters.examName}
                            onSelectionChange={(sel) => handleFilterChange('examName', sel)}
                            placeholder="Select Source (e.g. Blackbook)"
                            counts={filterCounts.examName}
                        />
                    </div>

                    {/* Exam Year Card */}
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                        <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                            <Calendar className="w-4 h-4" /> Exam Year
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {availableExamYears.map(year => {
                                const isSelected = filters.examYear.includes(year);
                                const count = filterCounts.examYear?.[year] || 0;
                                const isDisabled = count === 0 && !isSelected;
                                return (
                                    <button
                                        key={year}
                                        disabled={isDisabled}
                                        onClick={() => setFilters(prev => {
                                            const current = prev.examYear;
                                            return { ...prev, examYear: current.includes(year) ? current.filter(y => y !== year) : [...current, year] };
                                        })}
                                        className={cn(
                                            "px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2 border select-none",
                                            isSelected
                                                ? "bg-indigo-100 text-indigo-900 border-indigo-300 ring-1 ring-indigo-300"
                                                : isDisabled
                                                ? "bg-slate-50 dark:bg-slate-900 text-slate-300 dark:text-slate-700 border-slate-100 dark:border-slate-800 cursor-not-allowed"
                                                : "bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:bg-slate-800 hover:border-slate-300 dark:border-slate-600"
                                        )}
                                    >
                                        <span>{year}</span>
                                        {count > 0 && <span className="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full">{count}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {sessionMode === 'review' && (
                        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                            <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                                <CheckCircle className="w-4 h-4" /> Review Mode Status
                            </div>
                            <SegmentedControl
                                options={["Unseen", "Mastered", "Review", "Clueless", "Tricky"]}
                                selectedOptions={filters.reviewModeStatus || ["Unseen"]}
                                onOptionToggle={(opt) => setFilters(prev => ({ ...prev, reviewModeStatus: [opt as "Unseen" | "Mastered" | "Review" | "Clueless" | "Tricky"] }))}
                                counts={filterCounts.reviewModeStatus || {}}
                            />
                        </div>
                    )}

                    {/* Known Status Card */}
                    {sessionMode === 'basic' && (
                        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                            <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                                <CheckCircle className="w-4 h-4" /> Known Status
                            </div>
                            <SegmentedControl
                                options={['known', 'unknown']}
                                selectedOptions={filters.knownStatus || []}
                                onOptionToggle={(opt) => setFilters(prev => {
                                    const current = prev.knownStatus || [];
                                    return { ...prev, knownStatus: current.includes(opt as any) ? current.filter(i => i !== opt) : [...current, opt as any] };
                                })}
                                counts={filterCounts.knownStatus || {}}
                            />
                        </div>
                    )}

                    {/* Difficulty Card */}
                    <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                        <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                            <Settings className="w-4 h-4" /> Difficulty Level
                        </div>
                        <SegmentedControl
                            options={['Easy', 'Medium', 'Hard']}
                            selectedOptions={filters.difficulty}
                            onOptionToggle={(opt) => handleFilterChange('difficulty', filters.difficulty.includes(opt) ? filters.difficulty.filter(i => i !== opt) : [...filters.difficulty, opt])}
                            counts={filterCounts.difficulty}
                        />
                    </div>

                    {/* Admin Has Photo Card */}
                    {isAdmin && (
                        <div className="bg-white dark:bg-slate-800 p-6 rounded-2xl border border-indigo-100 border-l-4 border-l-indigo-400 shadow-sm relative">
                            <div className="flex items-center gap-2 mb-4 text-indigo-800 font-bold text-sm uppercase tracking-wider">
                                <Image className="w-4 h-4" /> Media Status (Admin Only)
                            </div>
                            <SegmentedControl
                                options={['With Photo', 'Without Photo']}
                                selectedOptions={filters.hasPhoto || []}
                                onOptionToggle={(opt) => handleFilterChange('hasPhoto', (filters.hasPhoto || []).includes(opt as any) ? (filters.hasPhoto || []).filter(i => i !== opt) : [...(filters.hasPhoto || []), opt as any])}
                                counts={filterCounts.hasPhoto || {}}
                            />
                        </div>
                    )}
                </div>

                {/* Active Filters Displayed above sticky footer area */}
                <div className="mt-6">
                    <ActiveFiltersBar filters={filters} onRemoveFilter={handleRemoveFilter} onClearAll={() => setFilters(emptyFilters)} />
                        <div className="flex justify-center mt-6">
                            <Button onClick={handleResetProgress} variant="outline" className="border-red-500 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20">
                                Reset {sessionMode === 'basic' ? 'Basic Mode' : 'Review Mode'} Progress
                            </Button>
                        </div>
                </div>
                </div>
                <div className="pb-32"></div>
                {/* Sticky Action Footer */}
                <KeyboardAwareBottomBar
                    hasGlobalFooter={false}
                    fullWidth
                    className="z-[40] border-t border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3 pb-safe md:px-6 md:py-4 shadow-[0_-4px_15px_-5px_rgba(0,0,0,0.1)] dark:shadow-none"
                >

                    <div className="max-w-4xl mx-auto flex flex-col gap-2">
                        <input
                            type="text"
                            value={deckName}
                            onChange={(e) => setDeckName(e.target.value)}
                            placeholder="Enter Deck Name to Save..."
                            className="w-full px-4 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                        <div className="flex gap-2">
                            <Button size="lg" onClick={handleSaveDeck} disabled={totalMatchingCount === 0 || isSaving || !deckName.trim()} className="bg-indigo-500 hover:bg-indigo-600 text-white w-1/3 shadow-lg shadow-indigo-200">
                                <Save className="w-5 h-5 mr-2" /> {isSaving ? 'Saving...' : 'Save'}
                            </Button>

                            <Button
                            size="lg"
                            onClick={handleStart}
                            disabled={totalMatchingCount === 0 || isFetchingData}
                            className="bg-indigo-500 hover:bg-indigo-600 text-white border-none shadow-lg shadow-indigo-200"
                        >
                            {isFetchingData ? (
                                <span className="animate-pulse">Loading...</span>
                            ) : (
                                <>
                                    <Play className="w-5 h-5 mr-2 fill-current" /> Start Flashcards ({totalMatchingCount})
                                </>
                            )}
                        </Button>
                        </div>
                </div>
            </KeyboardAwareBottomBar>

            <ConfirmDialog
                isOpen={showResetConfirm}
                onClose={() => setShowResetConfirm(false)}
                onConfirm={() => void confirmResetProgress()}
                title="Reset Idioms Progress?"
                message={`Are you sure you want to reset your ${sessionMode === 'basic' ? 'Basic Mode' : 'Review Mode'} progress? This action cannot be undone.`}
                confirmText="Reset Progress"
                confirmStyle="danger"
            />
        </div>
    );
};