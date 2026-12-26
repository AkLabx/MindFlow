import React, { useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import 'katex/dist/katex.min.css';
import { cn } from '../../utils/cn';

/**
 * Shared remark/rehype plugin pipelines (Single Source of Truth).
 *
 * SECURITY & CORRECTNESS INVARIANT:
 * - Never run DOMPurify (an HTML parser/serializer) on raw Markdown/LaTeX BEFORE ReactMarkdown.
 *   Doing so escapes `<`/`>` inside `$...$` to `&lt;`/`&gt;` (crashing KaTeX), double-escapes
 *   inline code `` `<` `` to `&amp;lt;`, and silently deletes `<letter...>` math like `$a<b$` or `0<n<2`.
 * - Never enable `rehypeRaw` on untrusted or database question content. Without `rehypeRaw`,
 *   `react-markdown` renders raw HTML tags as harmless escaped text and blocks `javascript:` URLs
 *   natively (zero DOMPurify overhead, 100% XSS-safe).
 */
export const MARKDOWN_REMARK_PLUGINS_WITH_BREAKS = [remarkGfm, remarkMath, remarkBreaks] as const;
export const MARKDOWN_REMARK_PLUGINS = [remarkGfm, remarkMath] as const;
export const MARKDOWN_REHYPE_PLUGINS = [[rehypeKatex, { strict: 'ignore' }]] as const;

interface MarkdownRendererProps {
    content: string;
    className?: string;
    /** Disable `remark-breaks` when editing/previewing standard Markdown documents. */
    disableBreaks?: boolean;
    /** Optional component overrides (e.g., custom SyntaxHighlighter in TextExporter). */
    components?: Components;
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

/**
 * Escapes unescaped currency dollar signs (e.g. `$863.1 billion`, `$500 मिलियन`, `$1.90 a day`)
 * outside fenced/inline code spans and `$$...$$` display math blocks so `remark-math` does not
 * erroneously pair two prose prices on the same line into an italic math expression.
 *
 * Conservative by design: requires a numeric currency amount followed immediately by whitespace
 * and a currency magnitude/rate unit, and never touches LaTeX expressions like `$100$`, `$x < y$`,
 * `$100\text{ m}$`, or already-escaped `\$100`.
 */
const CURRENCY_AMOUNT_PATTERN =
    /(?<!\\)\$(?=\d[\d,.]*(?:\s*(?:billions?|millions?|trillions?|thousands?|crores?|lakhs?|bn|mn|tn|per\s+(?:person|day|month|year|annum|unit|capita)|a\s+day|mark|economy|loan|investment|target|contract|honour|honor|global|worth)\b|\s*(?:बिलियन|मिलियन|अरब|ट्रिलियन|करोड़|लाख)(?=$|[\s,.;:)\]}।])|\s*[BMTK](?=$|[\s,.;:)\]}])))/gi;

const CURRENCY_RANGE_DOLLAR_PATTERN =
    /(?<!\\)\$(\d[\d,.]*\s+(?:to|and|or|from)\s+)\\?\$(\d[\d,.]*)/gi;

const CURRENCY_LIST_DOLLAR_PATTERN =
    /(?<!\\)\$(\d[\d,.]*)(?=\s*,\s*\\?\$\d[\d,.]*)/g;

const CODE_OR_DISPLAY_MATH_SPLIT = /(```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$)/g;

export function escapeCurrencyDollars(raw: string): string {
    if (!raw || !raw.includes('$')) return raw;

    return raw
        .split(CODE_OR_DISPLAY_MATH_SPLIT)
        .map((segment, idx) => {
            // Odd indices are fenced code, inline code, or $$...$$ display math — leave untouched
            if (idx % 2 === 1) return segment;
            return segment
                .replace(CURRENCY_RANGE_DOLLAR_PATTERN, (_, left: string, right: string) => `\\$${left}\\$${right}`)
                .replace(CURRENCY_LIST_DOLLAR_PATTERN, (_, amount: string) => `\\$${amount}`)
                .replace(CURRENCY_AMOUNT_PATTERN, () => '\\$');
        })
        .join('');
}

const DEFAULT_COMPONENTS: Components = {
    p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
    pre: ({ node, ...props }) => (
        <pre
            className="whitespace-pre-wrap font-inherit my-2 bg-gray-50 dark:bg-gray-900 p-2 rounded-md border border-gray-200 dark:border-gray-700"
            {...props}
        />
    ),
    table: ({ node, ...props }) => (
        <div
            data-h-rail="true"
            role="region"
            aria-label="Match or comparison table"
            className="mf-table-scroll mf-touch-pan-both my-3 overflow-x-auto overscroll-x-contain rounded-xl border border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/40 shadow-sm"
        >
            <table className="mf-touch-pan-both w-full text-left text-sm border-collapse min-w-0 sm:min-w-[300px]" {...props} />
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
};

/**
 * Unified, XSS-safe Markdown + KaTeX renderer for MindFlow.
 * - Standard Markdown (lists, bold, italics, code blocks, GFM tables)
 * - LaTeX Math (inline `$x$` and block `$$x$$`) via KaTeX without HTML-entity mangling
 * - Currency `$` collision guard (`$863.1 billion`, `$500 मिलियन`, etc.)
 * - Automatic Devanagari optical leading & `lang="hi"` matra protection (UI/UX #11)
 */
export const MarkdownRenderer: React.FC<MarkdownRendererProps> = React.memo(({
    content,
    className,
    disableBreaks = false,
    components,
}) => {
    const normalizedContent = useMemo(() => escapeCurrencyDollars(content || ''), [content]);
    const hasDevanagari = useMemo(() => DEVANAGARI_REGEX.test(normalizedContent), [normalizedContent]);
    const mergedComponents = useMemo(
        () => (components ? { ...DEFAULT_COMPONENTS, ...components } : DEFAULT_COMPONENTS),
        [components]
    );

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
                remarkPlugins={(disableBreaks ? MARKDOWN_REMARK_PLUGINS : MARKDOWN_REMARK_PLUGINS_WITH_BREAKS) as any}
                rehypePlugins={MARKDOWN_REHYPE_PLUGINS as any}
                components={mergedComponents}
            >
                {normalizedContent}
            </ReactMarkdown>
        </div>
    );
});
MarkdownRenderer.displayName = 'MarkdownRenderer';
