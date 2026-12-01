import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2, Loader2, Info, Download } from 'lucide-react';
import { useAuth } from '../../auth/context/AuthContext';
import { isSyntheticPlaceholderEmail } from '../../auth/utils/usernameUtils';
import { supabase } from '../../../lib/supabase';
import { useNotification } from '../../../stores/useNotificationStore';
import { useJSONDownloader } from '../../../hooks/useJSONDownloader';
import { ROUTES } from '@/config/routes';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { IntentPolicy } from '@/lib/navigation/policies/IntentPolicy';

const scrubSyntheticEmailsDeep = (value: unknown): unknown => {
    if (typeof value === 'string') {
        return isSyntheticPlaceholderEmail(value) ? null : value;
    }
    if (Array.isArray(value)) {
        return value.map(scrubSyntheticEmailsDeep);
    }
    if (value && typeof value === 'object') {
        const cleaned: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            cleaned[k] = scrubSyntheticEmailsDeep(v);
        }
        return cleaned;
    }
    return value;
};

export const DeleteAccountPage: React.FC = () => {
    const navigate = useNavigate();
    const { user, signOut } = useAuth();
    const { showToast } = useNotification();
    const [confirmationText, setConfirmationText] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [hasDownloadedData, setHasDownloadedData] = useState(false);
    const { downloadJSON, isGenerating } = useJSONDownloader<any>();

    const isConfirmValid = confirmationText === 'DELETE';

    const handleDownloadData = async () => {
        try {
            const { data, error } = await supabase.rpc('export_user_data');
            if (error) throw error;

            const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
            const fileName = `mindflow_userdata_${dateStr}.json`;

            // downloadJSON expects an array of data according to its type definition
            // but for this specific usecase since we have a single object we'll wrap it in array
            // or modify the type if needed. Let's wrap in array to respect the generic signature T[]
            const sanitizedData = scrubSyntheticEmailsDeep(data);
            const result = await downloadJSON([sanitizedData], fileName);

            if (result) {
                // Trigger actual download in browser
                const a = document.createElement('a');
                a.href = result.url;
                a.download = result.fileName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(result.url);

                setHasDownloadedData(true);
                showToast({
                    variant: 'success',
                    title: 'Data Downloaded',
                    message: 'Your data has been successfully exported.'
                });
            }
        } catch (err: any) {
            console.error('Failed to export data:', err);
            showToast({
                variant: 'error',
                title: 'Export Failed',
                message: err.message || 'Could not export your data at this time.'
            });
        }
    };


    const handleDeleteAccount = async () => {
        if (!isConfirmValid || !user) return;

        setIsDeleting(true);
        try {
            // Update profile to mark for deletion
            const { error } = await supabase.rpc('request_account_deletion');

            if (error) throw error;

            showToast({
                variant: 'success',
                title: 'Account Deletion Scheduled',
                message: 'Your account has been scheduled for deletion. You will be logged out now.'
            });

            // Log the user out and return cleanly to root auth portal without stale redirect intent
            IntentPolicy.clearIntent();
            await signOut();
            navigate('/', { replace: true });

        } catch (error: any) {
            console.error('Error scheduling account deletion:', error);
            showToast({
                variant: 'error',
                title: 'Deletion Failed',
                message: error.message || 'Failed to schedule account deletion. Please try again.'
            });
            setIsDeleting(false);
        }
    };

    return (
        <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] overflow-x-clip animate-in fade-in duration-300">
            <DedicatedPageHeader
                title="Delete Account"
                subtitle="Manage your data"
                onBack={() => navigate(ROUTES.SETTINGS.ROOT)}
                backLabel="Back to Settings"
                maxWidthClass="max-w-xl"
            />

            <div className="max-w-xl mx-auto px-4 pt-6">
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-red-200 dark:border-red-900/50 shadow-sm overflow-hidden p-6 md:p-8">

                    <div className="flex justify-center mb-6">
                        <div className="p-4 bg-red-100 dark:bg-red-900/20 rounded-full">
                            <Trash2 className="w-12 h-12 text-red-600 dark:text-red-500" />
                        </div>
                    </div>

                    <h2 className="text-2xl font-bold text-center text-slate-800 dark:text-white mb-4">
                        Delete Your Account
                    </h2>

                    <div className="space-y-4 mb-8 text-slate-600 dark:text-slate-300">
                        <p>
                            We're sorry to see you go. Before you delete your account, please read the following carefully:
                        </p>

                        <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl flex gap-3 border border-blue-100 dark:border-blue-900/30">
                            <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                            <p className="text-sm text-blue-800 dark:text-blue-200">
                                <strong className="font-semibold">7-Day Grace Period:</strong> Your account will not be immediately deleted. We will schedule it for deletion in 7 days. If you change your mind within this period, simply log back in to restore your account.
                            </p>
                        </div>

                        <ul className="list-disc pl-5 space-y-2 text-sm mt-4">
                            <li>After 7 days, your account and all associated data will be <strong className="font-bold text-red-600 dark:text-red-400">permanently deleted</strong>.</li>
                            <li>This includes your profile, quiz history, saved materials, bookmarks, and interactions.</li>
                            <li>This action cannot be undone once the 7-day period expires.</li>
                        </ul>
                    </div>


                    <div className="mb-8 p-5 bg-indigo-50 dark:bg-indigo-900/20 rounded-2xl border border-indigo-100 dark:border-indigo-900/30 text-center">
                        <div className="flex justify-center mb-3">
                            <div className="p-3 bg-indigo-100 dark:bg-indigo-900/40 rounded-full">
                                <Download className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                            </div>
                        </div>
                        <h3 className="font-bold text-slate-800 dark:text-slate-200 mb-2">Download Your Data (Optional)</h3>
                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                            We recommend downloading a copy of your personal study records, quiz history, and bookmarks before proceeding, or you may proceed directly to schedule deletion below.
                        </p>
                        <button
                            type="button"
                            onClick={handleDownloadData}
                            disabled={isGenerating}
                            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
                        >
                            {isGenerating ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    <span>Compiling Data...</span>
                                </>
                            ) : (
                                <>
                                    <Download className="w-5 h-5" />
                                    <span>Download My Data</span>
                                </>
                            )}
                        </button>
                    </div>

                    <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-700">
                        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3" htmlFor="confirm-delete">
                            To proceed, please type <span className="text-red-600 font-bold select-all">DELETE</span> below:
                        </label>
                        <input
                            id="confirm-delete"
                            type="text"
                            value={confirmationText}
                            onChange={(e) => setConfirmationText(e.target.value)}
                            placeholder="DELETE"
                            className="w-full px-4 py-3 bg-slate-50 dark:bg-gray-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all mb-6 uppercase"
                            autoComplete="off"
                        />

                        <button
                            type="button"
                            onClick={handleDeleteAccount}
                            disabled={!isConfirmValid || isDeleting}
                            className={`w-full min-h-[44px] flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-bold transition-all duration-300 ${
                                isConfirmValid
                                    ? 'bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/20'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                            }`}
                         aria-label="Schedule Account Deletion">
                            {isDeleting ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    <span>Scheduling Deletion...</span>
                                </>
                            ) : (
                                <>
                                    <Trash2 className="w-5 h-5" />
                                    <span>Schedule Account Deletion</span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
