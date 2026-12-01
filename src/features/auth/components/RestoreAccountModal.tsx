import React, { useId, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../../../stores/useNotificationStore';
import { NativeDialog } from '../../../components/ui/NativeDialog';

export const RestoreAccountModal: React.FC = () => {
    const { user, profileStatus, signOut, refreshUser, refreshProfile } = useAuth();
    const { showToast } = useNotification();
    const titleId = useId();
    const [isRestoring, setIsRestoring] = useState(false);

    const isPendingDeletion = profileStatus === 'pending_deletion';

    if (!isPendingDeletion || !user) return null;

    const handleRestore = async () => {
        setIsRestoring(true);
        try {
            const { error } = await supabase.rpc('restore_account');

            if (error) throw error;

            await Promise.all([
                refreshProfile().catch(() => {}),
                refreshUser().catch(() => {}),
            ]);

            showToast({
                variant: 'success',
                title: 'Account Restored',
                message: 'Welcome back! Your account has been fully restored.'
            });
        } catch (error: any) {
            console.error('Error restoring account:', error);
            showToast({
                variant: 'error',
                title: 'Restore Failed',
                message: error.message || 'Failed to restore account. Please try again.'
            });
        } finally {
            setIsRestoring(false);
        }
    };

    return (
        <NativeDialog
            isOpen={true}
            onClose={() => {}}
            role="alertdialog"
            dismissible={false}
            ariaLabelledBy={titleId}
            className="max-w-md"
            panelClassName="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full overflow-hidden"
        >
                <div className="p-6 md:p-8 text-center">
                    <div className="mx-auto flex items-center justify-center w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/30 mb-6">
                        <AlertTriangle className="w-8 h-8 text-red-600 dark:text-red-400" aria-hidden="true" />
                    </div>

                    <h2 id={titleId} className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
                        Account Scheduled for Deletion
                    </h2>

                    <p className="text-slate-600 dark:text-slate-300 mb-8">
                        Your account is currently pending deletion. Do you want to restore your account and cancel the deletion process?
                    </p>

                    <div className="space-y-3">
                        <button
                            type="button"
                            data-testid="restore-account-confirm-btn"
                            onClick={handleRestore}
                            disabled={isRestoring}
                            className="w-full min-h-[44px] flex justify-center items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 px-4 rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isRestoring ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : null}
                            <span>Yes, Restore My Account</span>
                        </button>

                        <button
                            type="button"
                            data-testid="restore-account-signout-btn"
                            onClick={() => void signOut()}
                            disabled={isRestoring}
                            className="w-full min-h-[44px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-semibold py-3 px-4 rounded-xl transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            No, Sign Me Out
                        </button>
                    </div>
                </div>
        </NativeDialog>
    );
};
