import React, { useEffect, useState } from 'react';
import { cn } from '@/utils/cn';

interface LoadedHighlighter {
    Prism: React.ComponentType<any>;
    style: Record<string, React.CSSProperties>;
}

let cachedHighlighter: LoadedHighlighter | null = null;
let pendingHighlighterPromise: Promise<LoadedHighlighter> | null = null;

function loadSyntaxHighlighter(): Promise<LoadedHighlighter> {
    if (cachedHighlighter) {
        return Promise.resolve(cachedHighlighter);
    }
    if (!pendingHighlighterPromise) {
        pendingHighlighterPromise = Promise.all([
            import('react-syntax-highlighter').then((mod) => mod.Prism),
            import('react-syntax-highlighter/dist/esm/styles/prism').then((mod) => mod.vscDarkPlus),
        ])
            .then(([Prism, style]) => {
                cachedHighlighter = { Prism, style };
                return cachedHighlighter;
            })
            .catch((err) => {
                // Reset so a transient offline failure can retry later when back online
                pendingHighlighterPromise = null;
                throw err;
            });
    }
    return pendingHighlighterPromise;
}

export interface LazySyntaxHighlighterProps extends React.HTMLAttributes<HTMLElement> {
    language: string;
    children: React.ReactNode;
    PreTag?: keyof React.JSX.IntrinsicElements | React.ComponentType<any>;
    className?: string;
}

/**
 * Lazy-loads `react-syntax-highlighter` (`Prism` + `vscDarkPlus`) only when a
 * fenced code block with a language tag mounts, keeping `vendor-syntax` out of
 * the Markdown/Quiz/Result dependency graph and eliminating the Rollup ESM cycle.
 */
export const LazySyntaxHighlighter: React.FC<LazySyntaxHighlighterProps> = ({
    language,
    children,
    PreTag = 'div',
    className,
    ...rest
}) => {
    const [loaded, setLoaded] = useState<LoadedHighlighter | null>(cachedHighlighter);
    const codeText = String(children ?? '').replace(/\n$/, '');

    useEffect(() => {
        if (cachedHighlighter) {
            if (!loaded) setLoaded(cachedHighlighter);
            return;
        }
        let isMounted = true;
        loadSyntaxHighlighter()
            .then((result) => {
                if (isMounted) {
                    setLoaded(result);
                }
            })
            .catch(() => {
                // Keep clean styled <pre><code> fallback when chunk is unavailable (e.g., offline)
            });
        return () => {
            isMounted = false;
        };
    }, [loaded]);

    if (loaded) {
        const PrismHighlighter = loaded.Prism;
        return (
            <PrismHighlighter
                {...rest}
                style={loaded.style}
                language={language}
                PreTag={PreTag}
                className={className}
            >
                {codeText}
            </PrismHighlighter>
        );
    }

    return (
        <pre
            className={cn(
                'overflow-x-auto rounded-xl bg-slate-900 p-4 text-slate-100 border border-slate-800 font-mono text-xs sm:text-sm leading-relaxed',
                className
            )}
            data-language={language}
        >
            <code className={`language-${language}`}>{codeText}</code>
        </pre>
    );
};

export default LazySyntaxHighlighter;
