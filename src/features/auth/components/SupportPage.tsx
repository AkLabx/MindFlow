import React, { useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { copyTextToClipboard } from '@/utils/clipboard';
import {
  HelpCircle,
  MessageCircle,
  Share2,
  Award,
  ExternalLink,
  ShieldCheck,
  FileText,
  ShieldAlert,
  Mail,
  Copy,
  X,
  Trash2,
  Globe,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { ROUTES } from '@/config/routes';
import { APP } from '@/config/app';
import {
  isSafeHttpOrInternalUrl,
  mergeSupportLegalConfig,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useAuth } from '../context/AuthContext';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { triggerHaptic } from '@/lib/haptics';

function isInternalRoute(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//');
}

export function resolveLegalRoute(
  rawUrl: string,
  fallbackRoute: string
): { url: string; isExternal: boolean } {
  const trimmed = rawUrl.trim();
  const candidate = trimmed && isSafeHttpOrInternalUrl(trimmed) ? trimmed : fallbackRoute;
  if (candidate === '/terms-of-use') {
    return { url: ROUTES.ABOUT.TERMS_OF_USE, isExternal: false };
  }
  if (candidate === '/delete-account') {
    return { url: ROUTES.SETTINGS.DELETE_ACCOUNT, isExternal: false };
  }
  if (isInternalRoute(candidate)) {
    return { url: candidate, isExternal: false };
  }
  return { url: candidate, isExternal: true };
}

interface SupportPageProps {
  onBack?: () => void;
}

const SUPPORT_FAQS = [
  {
    q: 'How do Mock Tests and Offline Mode work?',
    a: 'Published mock series and saved custom quizzes cache locally on your device so you can launch tests smoothly even with spotty connectivity. Completed results automatically sync to your account when online.',
  },
  {
    q: 'How do I unlock a Paid Course or use my Student ID?',
    a: 'Open any locked Mock Test Series to pay via UPI and verify your reference, or share your immutable Student ID (MIND-...) from your Profile for manual admin enrollment.',
  },
  {
    q: 'How can I sign in with @username or link Google?',
    a: 'You can sign in with your registered email, @username, or Google account. Visit Profile → Edit Profile to update your handle, verify your email, or link Google.',
  },
  {
    q: 'Where can I check reported questions or community reports?',
    a: 'Tap Report History below (or Settings → My Reports) to view live moderation status and admin responses for issues you have submitted.',
  },
] as const;

const SupportPage: React.FC<SupportPageProps> = ({ onBack }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const { showToast } = useNotificationStore();
  const rawSupportLegal = useAppConfigStore(
    useShallow((state) => state.runtimeConfig.support_legal)
  );
  const supportLegal = mergeSupportLegalConfig(rawSupportLegal);
  const effectiveSupportEmail = supportLegal.supportEmail || APP.CONTACT_EMAIL;

  const officialChannels = [
    { label: 'Telegram', url: supportLegal.telegramUrl },
    { label: 'YouTube', url: supportLegal.youtubeUrl },
    { label: 'Instagram', url: supportLegal.instagramUrl },
    { label: 'WhatsApp', url: supportLegal.whatsappUrl },
    { label: 'Play Store', url: supportLegal.playStoreUrl },
  ].filter((item) => Boolean(item.url.trim()) && isSafeHttpOrInternalUrl(item.url));

  const privacyTarget = resolveLegalRoute(supportLegal.privacyUrl, ROUTES.ABOUT.PRIVACY_POLICY);
  const termsTarget = resolveLegalRoute(supportLegal.termsUrl, ROUTES.ABOUT.TERMS_OF_USE);
  const deletionTarget = resolveLegalRoute(supportLegal.deletionUrl, ROUTES.SETTINGS.DELETE_ACCOUNT);

  const handleLegalNavigate = (target: { url: string; isExternal: boolean }) => {
    triggerHaptic('light');
    if (target.isExternal) {
      window.open(target.url, '_blank', 'noopener,noreferrer');
    } else {
      navigate(target.url);
    }
  };

  const [isFaqOpen, setIsFaqOpen] = useState(false);
  const [isContactOpen, setIsContactOpen] = useState(false);

  const faqTitleId = useId();
  const contactTitleId = useId();

  const safeReturnTo = resolveSafeReturnPath(location.state);
  const handleBack = () => {
    if (safeReturnTo) {
      navigate(safeReturnTo, { replace: true });
    } else if (onBack) {
      onBack();
    } else {
      navigate(ROUTES.PROFILE.ROOT, { replace: true });
    }
  };

  const copyToClipboard = async (value: string, successTitle: string, successMessage: string) => {
    const copied = await copyTextToClipboard(value);
    if (copied) {
      triggerHaptic('light');
      showToast({
        variant: 'success',
        title: successTitle,
        message: successMessage,
      });
    } else {
      showToast({
        variant: 'error',
        title: 'Copy Failed',
        message: 'Could not copy automatically. Please copy it manually.',
      });
    }
  };

  const handleShareProgress = async () => {
    triggerHaptic('light');
    const shareText = 'Check out my progress on MindFlow! https://aklabx.github.io/MindFlow/';
    const shareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    const popup = window.open(shareUrl, '_blank', 'noopener,noreferrer');
    if (!popup) {
      await copyToClipboard(shareText, 'Share Link Copied', 'MindFlow progress message copied to clipboard.');
    }
  };

  const supportSubject = profile?.student_id
    ? `MindFlow Support [${profile.student_id}]`
    : 'MindFlow Support Request';
  const mailtoHref = `mailto:${effectiveSupportEmail}?subject=${encodeURIComponent(supportSubject)}`;

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 pb-28 scroll-mb-28 overflow-x-clip transition-colors">
      <DedicatedPageHeader
        title="Help & Support"
        subtitle="FAQs, reports, and direct assistance"
        onBack={handleBack}
        backLabel="Back to Profile"
        maxWidthClass="max-w-2xl"
      />

      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Support Section */}
        <section
          aria-labelledby="support-help-heading"
          className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-5 sm:p-6 overflow-hidden relative"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-sky-50 dark:bg-sky-950/40 rounded-bl-full -z-0 pointer-events-none" />

          <h2
            id="support-help-heading"
            className="relative z-10 text-lg sm:text-xl font-black text-slate-900 dark:text-white mb-5 flex items-center gap-3"
          >
            <div className="w-10 h-10 bg-sky-100 dark:bg-sky-950/70 rounded-xl flex items-center justify-center text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800/70 shrink-0">
              <HelpCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <span>How can we help you?</span>
          </h2>

          <div className="relative z-10 space-y-3.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsFaqOpen(true);
              }}
              className="w-full min-h-[64px] flex items-center justify-between gap-3 p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-800/60 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-sm transition-all active:scale-[0.99] touch-manipulation cursor-pointer group"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 bg-blue-100/80 dark:bg-blue-950/60 rounded-2xl flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                  <FileText className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="text-left min-w-0">
                  <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
                    Help Center
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                    FAQs and quick guides
                  </p>
                </div>
              </div>
              <ExternalLink
                className="w-5 h-5 text-slate-400 dark:text-slate-500 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors shrink-0"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsContactOpen(true);
              }}
              className="w-full min-h-[64px] flex items-center justify-between gap-3 p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-800/60 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 hover:border-indigo-300 dark:hover:border-indigo-700 hover:shadow-sm transition-all active:scale-[0.99] touch-manipulation cursor-pointer group"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 bg-indigo-100/80 dark:bg-indigo-950/60 rounded-2xl flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                  <MessageCircle className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="text-left min-w-0">
                  <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
                    Contact Support
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                    Email support &amp; copy Student ID
                  </p>
                </div>
              </div>
              <ExternalLink
                className="w-5 h-5 text-slate-400 dark:text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors shrink-0"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                navigate(ROUTES.SETTINGS.MY_REPORTS, {
                  state: { returnTo: ROUTES.PROFILE.SUPPORT },
                });
              }}
              className="w-full min-h-[64px] flex items-center justify-between gap-3 p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-800/60 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 hover:border-rose-300 dark:hover:border-rose-700 hover:shadow-sm transition-all active:scale-[0.99] touch-manipulation cursor-pointer group"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 bg-rose-100/80 dark:bg-rose-950/60 rounded-2xl flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                  <ShieldAlert className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="text-left min-w-0">
                  <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
                    Report History
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                    Track the status of users and content you&apos;ve reported
                  </p>
                </div>
              </div>
              <ExternalLink
                className="w-5 h-5 text-slate-400 dark:text-slate-500 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors shrink-0"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>

        {/* Official Channels (rendered only when at least one safe URL is configured) */}
        {officialChannels.length > 0 && (
          <section
            aria-labelledby="support-channels-heading"
            data-testid="support-official-channels"
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-4"
          >
            <h2
              id="support-channels-heading"
              className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2.5"
            >
              <Globe className="w-5 h-5 text-indigo-500 shrink-0" aria-hidden="true" />
              <span>Official Channels</span>
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {officialChannels.map((channel) => {
                const url = channel.url.trim();
                return isInternalRoute(url) ? (
                  <button
                    key={channel.label}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      navigate(url);
                    }}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 hover:border-indigo-400 dark:hover:border-indigo-600 flex items-center justify-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
                  >
                    <span>{channel.label}</span>
                  </button>
                ) : (
                  <a
                    key={channel.label}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 hover:border-indigo-400 dark:hover:border-indigo-600 flex items-center justify-center gap-1.5 active:scale-95 transition-all touch-manipulation"
                  >
                    <span>{channel.label}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {/* Share Achievements */}
        <section
          aria-labelledby="support-share-heading"
          className="bg-gradient-to-br from-emerald-600 to-teal-700 dark:from-emerald-700 dark:to-teal-900 rounded-3xl shadow-lg p-6 sm:p-8 relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-bl-full backdrop-blur-sm pointer-events-none" />

          <div className="relative z-10 flex items-center gap-4 mb-6">
            <div className="w-14 h-14 bg-white/20 rounded-2xl flex items-center justify-center text-white backdrop-blur-sm border border-white/30 shrink-0">
              <Award className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <h2 id="support-share-heading" className="text-xl sm:text-2xl font-black text-white">
                Share Progress
              </h2>
              <p className="text-emerald-50 font-medium text-sm">Show off your achievements</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleShareProgress}
            className="relative z-10 w-full min-h-[48px] flex items-center justify-center gap-3 px-4 py-3.5 bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-300 rounded-2xl font-black text-base sm:text-lg shadow-md hover:bg-emerald-50 dark:hover:bg-slate-900 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            <Share2 className="w-5 h-5" aria-hidden="true" />
            <span>Share via WhatsApp</span>
          </button>
        </section>

        {/* Legal & Policies */}
        <footer className="pt-4 pb-4">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-sm font-bold text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => handleLegalNavigate(privacyTarget)}
              className="min-h-[44px] px-3 py-2 inline-flex items-center gap-2 rounded-xl hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors active:scale-95 touch-manipulation cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Privacy Policy</span>
            </button>
            <span className="w-1.5 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full" aria-hidden="true" />
            <button
              type="button"
              onClick={() => handleLegalNavigate(termsTarget)}
              className="min-h-[44px] px-3 py-2 inline-flex items-center gap-2 rounded-xl hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors active:scale-95 touch-manipulation cursor-pointer"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>Terms of Service</span>
            </button>
            <span className="w-1.5 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full" aria-hidden="true" />
            <button
              type="button"
              onClick={() => handleLegalNavigate(deletionTarget)}
              className="min-h-[44px] px-3 py-2 inline-flex items-center gap-2 rounded-xl hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors active:scale-95 touch-manipulation cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Account Deletion</span>
            </button>
          </div>
          <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-3 font-medium">
            © {new Date().getFullYear()} MindFlow. All rights reserved.
          </p>
        </footer>
      </div>

      {/* Help Center FAQ Dialog */}
      <NativeDialog
        isOpen={isFaqOpen}
        onClose={() => setIsFaqOpen(false)}
        ariaLabelledBy={faqTitleId}
        className="max-w-lg"
        panelClassName="bg-white dark:bg-slate-900 rounded-3xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80 dark:border-slate-800">
          <h2 id={faqTitleId} className="text-lg font-extrabold text-slate-900 dark:text-white">
            Help Center &amp; FAQs
          </h2>
          <button
            type="button"
            onClick={() => setIsFaqOpen(false)}
            aria-label="Close Help Center"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-3.5 max-h-[65dvh] overflow-y-auto">
          {SUPPORT_FAQS.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 p-4 space-y-1.5"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{item.q}</h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </NativeDialog>

      {/* Contact Support Dialog */}
      <NativeDialog
        isOpen={isContactOpen}
        onClose={() => setIsContactOpen(false)}
        ariaLabelledBy={contactTitleId}
        className="max-w-md"
        panelClassName="bg-white dark:bg-slate-900 rounded-3xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200/80 dark:border-slate-800">
          <h2 id={contactTitleId} className="text-lg font-extrabold text-slate-900 dark:text-white">
            Contact Support
          </h2>
          <button
            type="button"
            onClick={() => setIsContactOpen(false)}
            aria-label="Close Contact Support"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Reach out to our team for account, payment, or mock series support. Include your Student ID for faster resolution.
          </p>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Support Email
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {effectiveSupportEmail}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                copyToClipboard(
                  effectiveSupportEmail,
                  'Support Email Copied',
                  `${effectiveSupportEmail} copied to clipboard.`
                )
              }
              className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer shrink-0"
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>Copy</span>
            </button>
          </div>

          {profile?.student_id && (
            <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Your Student ID
                </div>
                <div className="text-sm font-mono font-black text-indigo-950 dark:text-white truncate">
                  {profile.student_id}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyToClipboard(
                    profile.student_id!,
                    'Student ID Copied',
                    `${profile.student_id} copied to clipboard.`
                  )
                }
                className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer shrink-0"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy ID</span>
              </button>
            </div>
          )}

          <a
            href={mailtoHref}
            className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all touch-manipulation"
          >
            <Mail className="w-4 h-4" aria-hidden="true" />
            <span>Open Email App</span>
          </a>
        </div>
      </NativeDialog>
    </div>
  );
};

export default SupportPage;
