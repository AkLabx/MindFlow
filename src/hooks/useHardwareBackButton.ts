import { useEffect, useRef } from 'react';
import { App } from '@capacitor/app';
import { useNavigate, useLocation } from 'react-router-dom';
import { useNotificationStore } from '../stores/useNotificationStore';
import { useQuizSessionStore } from '../features/quiz/stores/useQuizSessionStore';
import { ROUTES } from '../config/routes';

interface QuizConfigBackState {
    returnTo?: unknown;
    from?: unknown;
    fixedSubjectContext?: unknown;
    initialFilters?: {
        subject?: unknown[];
    };
}

function isSafeInternalPath(raw: unknown): raw is string {
    return (
        typeof raw === 'string' &&
        raw.startsWith('/') &&
        !raw.startsWith('//') &&
        !raw.startsWith('/\\') &&
        !/[\u0000-\u001f\u007f]/.test(raw)
    );
}

/**
 * Extracts a validated internal route path from location state (`returnTo` > `from`)
 * while rejecting open-redirect protocol-relative (`//`), backslash-relative (`/\`),
 * control characters, or external strings.
 */
export function resolveSafeReturnPath(locationState?: unknown): string | null {
    const st = locationState as { returnTo?: unknown; from?: unknown } | null | undefined;
    const hasNonEmptyReturnTo = typeof st?.returnTo === 'string' && st.returnTo.length > 0;
    const candidate = hasNonEmptyReturnTo ? st.returnTo : st?.from;
    return isSafeInternalPath(candidate) ? candidate : null;
}

/**
 * Resolves navigation state preserved across deterministic Android hardware back transitions,
 * keeping Solution Viewer -> Result Hub breadcrumb (`initialTab: 'solutions'` + `resultReturnTo`)
 * and Chatroom / Profile inbox `returnTo` context intact (`DEC-0002`, `DEC-0051`).
 */
export function resolveHardwareBackNavigationState(
    currentPath: string,
    locationState?: unknown
): Record<string, unknown> | undefined {
    const normalized = currentPath.length > 1 ? currentPath.replace(/\/+$/, '') : currentPath;

    if (/^\/mcqs\/test-series\/test\/[^/]+\/result\/[^/]+\/solution$/.test(normalized)) {
        const resultReturnRaw = (locationState as { resultReturnTo?: unknown } | null)?.resultReturnTo;
        const safeResultReturnTo = isSafeInternalPath(resultReturnRaw) ? resultReturnRaw : undefined;

        return {
            initialTab: 'solutions',
            ...(safeResultReturnTo ? { returnTo: safeResultReturnTo } : {}),
        };
    }

    if (/^\/result\/[^/]+\/solution$/.test(normalized)) {
        const resultReturnRaw = (locationState as { resultReturnTo?: unknown } | null)?.resultReturnTo;
        const safeResultReturnTo = isSafeInternalPath(resultReturnRaw) ? resultReturnRaw : undefined;

        return {
            initialTab: 'solutions',
            ...(safeResultReturnTo ? { returnTo: safeResultReturnTo } : {}),
        };
    }

    const inboxReturnCandidate = (locationState as { inboxReturnTo?: unknown } | null)?.inboxReturnTo;
    if (
        (normalized.startsWith('/messages/') || normalized.startsWith('/u/')) &&
        isSafeInternalPath(inboxReturnCandidate)
    ) {
        return normalized.startsWith('/u/')
            ? { inboxReturnTo: inboxReturnCandidate }
            : { returnTo: inboxReturnCandidate };
    }

    return undefined;
}

/**
 * Resolves the deterministic hierarchical parent route for a given pathname
 * when Android hardware back is pressed (Constitution Section 4).
 */
export function resolveHardwareBackTarget(currentPath: string, locationState?: unknown): string {
    const normalized = currentPath.length > 1 ? currentPath.replace(/\/+$/, '') : currentPath;

    if (normalized === '/quiz/config') {
        const safeReturn = resolveSafeReturnPath(locationState);
        if (safeReturn) {
            return safeReturn;
        }
        const st = locationState as QuizConfigBackState | null | undefined;
        const fixedSubject =
            st?.fixedSubjectContext === true ? st?.initialFilters?.subject?.[0] : undefined;
        if (typeof fixedSubject === 'string' && fixedSubject.length > 0) {
            return ROUTES.SUBJECT.view(fixedSubject);
        }
        return ROUTES.DASHBOARD || '/dashboard';
    }

    // Level 3 -> Level 2: Subject Topics -> Subject Hub
    const quizSubjectTopicsMatch = normalized.match(/^\/quiz\/subject\/([^/]+)\/topics$/);
    if (quizSubjectTopicsMatch) {
        return `/quiz/subject/${quizSubjectTopicsMatch[1]}`;
    }

    const legacySubjectTopicsMatch = normalized.match(/^\/subject\/([^/]+)\/topics$/);
    if (legacySubjectTopicsMatch) {
        return `/subject/${legacySubjectTopicsMatch[1]}`;
    }

    // Level 2 -> Level 1: Vocab & Flashcard Drills -> English Hub
    if (
        normalized.startsWith('/vocab/') ||
        normalized.startsWith('/idioms') ||
        normalized.startsWith('/synonyms') ||
        normalized.startsWith('/ows') ||
        normalized.startsWith('/flashcards/')
    ) {
        return '/english';
    }

    const customQuizSolutionMatch = normalized.match(/^\/result\/([^/]+)\/solution$/);
    if (customQuizSolutionMatch) {
        return (
            resolveSafeReturnPath(locationState) ??
            ROUTES.RESULT.view(customQuizSolutionMatch[1])
        );
    }

    const customQuizResultMatch = normalized.match(/^\/result\/([^/]+)$/);
    if (customQuizResultMatch) {
        return resolveSafeReturnPath(locationState) ?? ROUTES.QUIZ.LIBRARY;
    }

    // Test Series & MCQs Hierarchy
    const examRunnerMatch = normalized.match(/^\/exam\/([^/]+)$/);
    if (examRunnerMatch) {
        return resolveSafeReturnPath(locationState) ?? ROUTES.TEST_SERIES.TEST(examRunnerMatch[1]);
    }
    const testSolutionMatch = normalized.match(
        /^\/mcqs\/test-series\/test\/([^/]+)\/result\/([^/]+)\/solution$/
    );
    if (testSolutionMatch) {
        return (
            resolveSafeReturnPath(locationState) ??
            ROUTES.TEST_SERIES.RESULT(testSolutionMatch[1], testSolutionMatch[2])
        );
    }
    const testResultMatch = normalized.match(/^\/mcqs\/test-series\/test\/([^/]+)\/result\/([^/]+)$/);
    if (testResultMatch) {
        return resolveSafeReturnPath(locationState) ?? ROUTES.TEST_SERIES.TEST(testResultMatch[1]);
    }
    if (normalized.startsWith('/admin/test-series/')) {
        return '/admin/test-series?tab=tests';
    }
    if (normalized.startsWith('/admin/')) {
        return ROUTES.ADMIN.ROOT;
    }
    if (normalized.startsWith('/mcqs/test-series/')) {
        return resolveSafeReturnPath(locationState) ?? '/mcqs/test-series';
    }
    if (normalized.startsWith('/mcqs/')) {
        return '/mcqs';
    }

    // Community & Messaging Hierarchy
    if (/^\/community\/reels\/[^/]+\/comments$/.test(normalized)) {
        return resolveSafeReturnPath(locationState) ?? '/community/reels';
    }
    if (normalized.startsWith('/u/')) {
        return resolveSafeReturnPath(locationState) ?? '/community';
    }
    if (normalized.startsWith('/community/post/')) {
        return resolveSafeReturnPath(locationState) ?? '/community';
    }
    if (normalized === '/community/search') {
        return '/community';
    }
    if (normalized === '/messages') {
        return resolveSafeReturnPath(locationState) ?? '/dashboard';
    }
    if (normalized.startsWith('/messages/')) {
        return '/messages';
    }

    // Settings, Profile & About Hierarchy
    if (normalized === '/settings/my-reports') {
        return resolveSafeReturnPath(locationState) ?? '/settings';
    }
    if (normalized.startsWith('/settings/')) {
        return '/settings';
    }
    if (normalized === '/settings') {
        return '/profile';
    }
    if (normalized === '/profile/support') {
        return resolveSafeReturnPath(locationState) ?? '/profile';
    }
    if (normalized.startsWith('/profile/')) {
        return '/profile';
    }
    if (normalized.startsWith('/about/')) {
        return '/about';
    }
    if (normalized === '/progress' || normalized === '/quiz/analytics') {
        return resolveSafeReturnPath(locationState) ?? '/dashboard';
    }
    if (normalized === '/quiz/bookmarks' || normalized === '/bookmarks') {
        return resolveSafeReturnPath(locationState) ?? '/dashboard';
    }
    if (normalized.startsWith('/quiz/live/')) {
        return resolveSafeReturnPath(locationState) ?? '/quiz/library?tab=created';
    }

    // Feature Sub-routes -> Feature Hub
    if (normalized.startsWith('/school/')) {
        return '/school';
    }
    if (normalized.startsWith('/tools/')) {
        return '/tools';
    }
    if (normalized.startsWith('/ai/')) {
        return '/ai';
    }

    return '/dashboard';
}

/**
 * Dismisses the topmost open overlay in strict LIFO Top-Layer precedence:
 * 1. Open auto/hint popovers (`[popover]:popover-open`)
 * 2. Topmost native modal/non-modal `<dialog open>`
 * 3. Legacy non-native dialogs, sheets, or HeadlessUI menus
 * Returns true if an overlay handled the back press.
 */
export function dismissTopmostOverlay(doc: Document = document): boolean {
    try {
        const openPopovers = Array.from(
            doc.querySelectorAll<HTMLElement>('[popover="auto"]:popover-open, [popover=""]:popover-open')
        );
        if (openPopovers.length > 0) {
            const topmostPopover = openPopovers[openPopovers.length - 1];
            topmostPopover.hidePopover?.();
            return true;
        }
    } catch {
        // Ignore engines without :popover-open selector support
    }

    const openNativeDialogs = Array.from(
        doc.querySelectorAll<HTMLDialogElement>('dialog[open]:not([data-testid="session-paused-overlay"])')
    );
    if (openNativeDialogs.length > 0) {
        const topmostDialog = openNativeDialogs[openNativeDialogs.length - 1];
        const dialogWithRequestClose = topmostDialog as HTMLDialogElement & {
            requestClose?: () => void;
        };
        if (typeof dialogWithRequestClose.requestClose === 'function') {
            dialogWithRequestClose.requestClose();
        } else {
            const cancelEvent = new Event('cancel', { cancelable: true });
            if (topmostDialog.dispatchEvent(cancelEvent)) {
                if (typeof topmostDialog.close === 'function') {
                    topmostDialog.close();
                } else {
                    topmostDialog.removeAttribute('open');
                    topmostDialog.dispatchEvent(new Event('close'));
                }
            }
        }
        return true;
    }

    const activeOverlays = doc.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], .modal, .bottom-sheet, [data-headlessui-state="open"]'
    );
    if (activeOverlays.length > 0) {
        doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return true;
    }

    return false;
}

export const useHardwareBackButton = () => {
    const navigate = useNavigate();
    const location = useLocation();

    const lastBackPress = useRef<number>(0);
    const lastExitPress = useRef<number>(0);
    const isNavigating = useRef<boolean>(false);

    useEffect(() => {
        if (!['/', '/dashboard'].includes(location.pathname)) {
            lastExitPress.current = 0;
        }

        const handleBackButton = async () => {
            const currentTime = new Date().getTime();

            // --- 0. DEBOUNCE & LOCK ---
            if (isNavigating.current || currentTime - lastBackPress.current < 300) {
                return; // Ignore spam presses
            }
            isNavigating.current = true;

            try {
                const currentPath = location.pathname;

                // --- 1. KEYBOARD DISMISSAL ---
                if (document.activeElement &&
                    (document.activeElement.tagName === 'INPUT' ||
                     document.activeElement.tagName === 'TEXTAREA' ||
                     (document.activeElement as HTMLElement).isContentEditable)) {
                    (document.activeElement as HTMLElement).blur();
                    return;
                }

                // --- 2. FULLSCREEN EXIT ---
                if (document.fullscreenElement) {
                    await document.exitFullscreen();
                    return;
                }

                // --- 3. MODAL / DRAWER / OVERLAY PRIORITY ---
                if (dismissTopmostOverlay(document)) {
                    return;
                }

                // --- 3.5 ROUTE-LOCAL STEP / AUTH DELEGATION ---
                if (currentPath === '/onboarding' || currentPath === '/' || currentPath === '/login') {
                    return; // Step decrement and root minimization are managed locally by OnboardingFlow / AuthPage
                }

                if (currentPath.startsWith('/exam/') || currentPath.startsWith('/quiz/session/mock/')) {
                    const examBackEvent = new CustomEvent('mindflow:exam-back-request', { cancelable: true });
                    if (!window.dispatchEvent(examBackEvent)) {
                        return; // Active CBT runner intercepted hardware back to show exit confirmation dialog
                    }
                }

                if (currentPath.startsWith('/mcqs/test-series/series/')) {
                    const seriesBackEvent = new CustomEvent('mindflow:series-back-request', { cancelable: true });
                    if (!window.dispatchEvent(seriesBackEvent)) {
                        return; // TestsListPage closed its open search bar before navigating back
                    }
                }

                // --- 4. CRITICAL WORKFLOW PROTECTION (Quiz, etc) ---
                // Never block back/pause navigation on background cloud sync (`syncStatus === 'syncing'`)
                const quizStore = useQuizSessionStore.getState();

                if (currentPath.startsWith('/quiz/session/')) {
                    if (quizStore.status === 'quiz' && !quizStore.isPaused) {
                        lastBackPress.current = currentTime;
                        lastExitPress.current = 0;
                        void quizStore.pauseQuizLocalDurable();
                        useNotificationStore.getState().showToast({
                            title: 'Quiz Paused',
                            message: 'Quiz paused. Press back again to exit.',
                            variant: 'info'
                        });
                        return;
                    }
                    if (quizStore.isPaused) {
                        await quizStore.goHome();
                        lastBackPress.current = currentTime;
                        lastExitPress.current = 0;
                        const pausedExitTarget = resolveHardwareBackTarget(currentPath, location.state);
                        navigate(pausedExitTarget, { replace: true });
                        return;
                    }
                }

                // --- 5. DASHBOARD SINGLE EXIT ROOT ---
                const exitRoots = ['/', '/dashboard'];

                if (exitRoots.includes(currentPath)) {
                    lastBackPress.current = currentTime;
                    if (lastExitPress.current > 0 && currentTime - lastExitPress.current < 2000) {
                        App.exitApp();
                    } else {
                        lastExitPress.current = currentTime;
                        useNotificationStore.getState().showToast({
                            title: 'Exit App',
                            message: 'Press back again to exit',
                            variant: 'info',
                            duration: 2000
                        });
                    }
                    return;
                }

                // --- 6. DETERMINISTIC HIERARCHICAL MAPPING ---
                const targetPath = resolveHardwareBackTarget(currentPath, location.state);

                // Record debounce time independently from exit double-press window
                lastBackPress.current = currentTime;
                lastExitPress.current = 0;

                // Preserve Solution Viewer -> Result Hub & Chat/Profile Inbox returnTo context
                const preservedState = resolveHardwareBackNavigationState(currentPath, location.state);

                // Navigate hierarchically (replace prevents infinite back stacks)
                navigate(targetPath, preservedState ? { replace: true, state: preservedState } : { replace: true });

            } finally {
                // Release lock after a short delay
                setTimeout(() => {
                    isNavigating.current = false;
                }, 100);
            }
        };

        const listener = App.addListener('backButton', handleBackButton);

        return () => {
            listener.then(l => l.remove());
        };
    }, [navigate, location.pathname, location.state]);
};
