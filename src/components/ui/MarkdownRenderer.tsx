import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import DOMPurify from 'dompurify';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { cn } from '../../utils/cn';

interface MarkdownRendererProps {
    content: string;
    className?: string;
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;
const SANITIZE_LRU_LIMIT = 250;
const sanitizeLruCache = new Map<string, string>();

const DOMPURIFY_CONFIG = {
    ADD_TAGS: ['math', 'semantics', 'mrow', 'annotation', 'mfrac', 'msup', 'msub', 'mi', 'mn', 'mo', 'mspace', 'mover', 'munder'],
    ADD_ATTR: ['target', 'rel'],
};

function sanitizeMarkdownWithLru(raw: string): string {
    if (!raw) return '';
    const cached = sanitizeLruCache.get(raw);
    if (cached !== undefined) {
        sanitizeLruCache.delete(raw);
        sanitizeLruCache.set(raw, cached);
        return cached;
    }

    const sanitized = DOMPurify.sanitize(raw, DOMPURIFY_CONFIG);
    if (sanitizeLruCache.size >= SANITIZE_LRU_LIMIT) {
        const oldestKey = sanitizeLruCache.keys().next().value;
        if (oldestKey !== undefined) {
            sanitizeLruCache.delete(oldestKey);
        }
    }
    sanitizeLruCache.set(raw, sanitized);
    return sanitized;
}

/**
 * A unified Markdown renderer that supports:
 * - Standard Markdown (lists, bold, italics, tables via GFM)
 * - Raw HTML (e.g. <pre>, <br>, <b>) safely sanitized via bounded 250-entry LRU DOMPurify cache (Perf #21)
 * - LaTeX Math (inline $x$ and block $$x$$) via KaTeX
 * - Automatic Devanagari optical leading & `lang="hi"` matra protection (UI/UX #11)
 */
export const MarkdownRenderer: React.FC<MarkdownRendererProps> = React.memo(({ content, className }) => {
    const sanitizedContent = useMemo(() => sanitizeMarkdownWithLru(content), [content]);
    const hasDevanagari = useMemo(() => DEVANAGARI_REGEX.test(sanitizedContent), [sanitizedContent]);

    return (
        <div
            lang={hasDevanagari ? 'hi' : undefined}
            className={cn(
                "prose prose-sm md:prose-base max-w-none break-words",
                "dark:prose-invert",
                "font-inherit",
                hasDevanagari && "leading-[1.72]",
                className
            )}
        >
            <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath, remarkBreaks]}
                // @ts-ignore - rehypeRaw types can sometimes mismatch, but it works correctly
                rehypePlugins={[rehypeRaw, rehypeKatex]}
                components={{
                    p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
                    pre: ({ node, ...props }) => (
                        <pre
                            className="whitespace-pre-wrap font-inherit my-2 bg-gray-50 dark:bg-gray-900 p-2 rounded-md border border-gray-200 dark:border-gray-700"
                            {...props}
                        />
                    ),
                    table: ({ node, ...props }) => (
                        <div className="my-3 overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/40 shadow-sm">
                            <table className="w-full text-left text-sm border-collapse min-w-[300px]" {...props} />
                        </div>
                    ),
                    thead: ({ node, ...props }) => (
                        <thead className="bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-gray-200 dark:border-gray-700 select-none" {...props} />
                    ),
                    th: ({ node, ...props }) => (
                        <th className="px-3.5 py-2.5 font-bold text-gray-800 dark:text-gray-200 text-xs tracking-wider uppercase" {...props} />
                    ),
                    td: ({ node, ...props }) => (
                        <td className="px-3.5 py-2.5 border-b border-gray-100 dark:border-gray-800 text-gray-700 dark:text-gray-300 align-top text-xs sm:text-sm" {...props} />
                    ),
                    tr: ({ node, ...props }) => (
                        <tr className="hover:bg-indigo-50/30 dark:hover:bg-indigo-950/20 transition-colors" {...props} />
                    ),
                }}
            >
                {sanitizedContent}
            </ReactMarkdown>
        </div>
    );
});
