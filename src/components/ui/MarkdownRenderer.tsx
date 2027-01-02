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
export const MARKDOWN_REMARK_PLUGINS_WITH_BREAKS = [remarkGfm, remarkMath, remarkBreaks, remarkSemanticHighlights] as const;
export const MARKDOWN_REMARK_PLUGINS = [remarkGfm, remarkMath, remarkSemanticHighlights] as const;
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
    /(?<!\\)\$(?=\d[\d,.]*(?:\s*(?:billions?|millions?|trillions?|thousands?|crores?|lakhs?|bn|mn|tn|usd|dollars?|per\s+(?:person|day|month|year|annum|unit|capita|barrel|ounce|tonne|ton|share)|a\s+day|each|only|mark|economy|loan|investment|target|contract|honour|honor|global|worth)\b|\s*(?:बिलियन|मिलियन|अरब|ट्रिलियन|करोड़|लाख|डॉलर)(?=$|[\s,.;:)\]}।])|\s*[BMTK](?=$|[\s,.;:)\]}])))/gi;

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

type MdastNode = {
    type: string;
    value?: string;
    children?: MdastNode[];
    data?: {
        hName?: string;
        hProperties?: Record<string, unknown>;
    };
};

const SEMANTIC_INLINE_SKIP_TYPES = new Set(['code', 'inlineCode', 'math', 'inlineMath']);
const SEMANTIC_INLINE_PATTERN =
    /(?<!=)==(?!=)(?=\S)((?:(?!==)[^\n])*?\S)(?<!=)==(?!=)|(?<![\w+])\+\+(?!\+)(?=\S)((?:(?!\+\+)[^\n])*?\S)(?<!\+)\+\+(?![\w+])|\{\{(ok|bad|accent|box):([^{}\n]+)\}\}/g;

const SEMANTIC_TAG_CLASSES: Record<'ok' | 'bad' | 'accent' | 'box', string[]> = {
    ok: [
        'mf-semantic-ok',
        'rounded-md',
        'px-1.5',
        'py-0.5',
        'font-medium',
        'bg-emerald-50',
        'text-emerald-800',
        'border',
        'border-emerald-200/80',
        'dark:bg-emerald-500/15',
        'dark:text-emerald-300',
        'dark:border-emerald-500/30',
    ],
    bad: [
        'mf-semantic-bad',
        'rounded-md',
        'px-1.5',
        'py-0.5',
        'font-medium',
        'bg-rose-50',
        'text-rose-800',
        'border',
        'border-rose-200/80',
        'dark:bg-rose-500/15',
        'dark:text-rose-300',
        'dark:border-rose-500/30',
    ],
    accent: [
        'mf-semantic-accent',
        'rounded-md',
        'px-1.5',
        'py-0.5',
        'font-semibold',
        'bg-indigo-50',
        'text-indigo-800',
        'border',
        'border-indigo-200/80',
        'dark:bg-indigo-500/15',
        'dark:text-indigo-200',
        'dark:border-indigo-400/30',
    ],
    box: [
        'mf-semantic-box',
        'inline-block',
        'align-baseline',
        'rounded-md',
        'px-1.5',
        'py-0.5',
        'font-semibold',
        'bg-white',
        'text-slate-900',
        'border',
        'border-slate-300',
        'shadow-[0_1px_0_rgba(15,23,42,0.06)]',
        'dark:bg-slate-900',
        'dark:text-slate-100',
        'dark:border-slate-600',
    ],
};

function splitSemanticInlineText(value: string): MdastNode[] | null {
    if (!value.includes('==') && !value.includes('++') && !value.includes('{{')) return null;

    SEMANTIC_INLINE_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    let lastIndex = 0;
    const nodes: MdastNode[] = [];

    while ((match = SEMANTIC_INLINE_PATTERN.exec(value)) !== null) {
        if (match.index > lastIndex) {
            nodes.push({ type: 'text', value: value.slice(lastIndex, match.index) });
        }

        if (match[1] !== undefined) {
            nodes.push({
                type: 'mfSemanticMark',
                data: {
                    hName: 'mark',
                    hProperties: {
                        className: [
                            'mf-semantic-mark',
                            'rounded',
                            'px-1',
                            'py-0.5',
                            'font-medium',
                            'bg-amber-100/90',
                            'text-amber-950',
                            'dark:bg-amber-400/20',
                            'dark:text-amber-100',
                        ],
                    },
                },
                children: [{ type: 'text', value: match[1] }],
            });
        } else if (match[2] !== undefined) {
            nodes.push({
                type: 'mfSemanticUnderline',
                data: {
                    hName: 'u',
                    hProperties: {
                        className: [
                            'mf-semantic-underline',
                            'underline',
                            'decoration-2',
                            'underline-offset-[3px]',
                            'decoration-indigo-500/75',
                            'dark:decoration-indigo-400/80',
                            'font-medium',
                        ],
                    },
                },
                children: [{ type: 'text', value: match[2] }],
            });
        } else if (match[3] && match[4] !== undefined) {
            const kind = match[3] as 'ok' | 'bad' | 'accent' | 'box';
            nodes.push({
                type: 'mfSemanticTag',
                data: {
                    hName: 'span',
                    hProperties: {
                        'data-mf-tag': kind,
                        className: SEMANTIC_TAG_CLASSES[kind],
                    },
                },
                children: [{ type: 'text', value: match[4] }],
            });
        }

        lastIndex = SEMANTIC_INLINE_PATTERN.lastIndex;
    }

    if (nodes.length === 0) return null;
    if (lastIndex < value.length) {
        nodes.push({ type: 'text', value: value.slice(lastIndex) });
    }
    return nodes;
}

function transformSemanticNodes(node: MdastNode): void {
    if (!node || !Array.isArray(node.children) || SEMANTIC_INLINE_SKIP_TYPES.has(node.type)) {
        return;
    }

    for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (!child || SEMANTIC_INLINE_SKIP_TYPES.has(child.type)) continue;

        if (child.type === 'text' && typeof child.value === 'string') {
            const replacement = splitSemanticInlineText(child.value);
            if (replacement) {
                node.children.splice(i, 1, ...replacement);
                i += replacement.length - 1;
            }
        } else if (Array.isArray(child.children)) {
            transformSemanticNodes(child);
        }
    }
}

/**
 * Pure remark AST plugin adding safe inline `==highlight==` and fixed semantic tags
 * (`{{ok:...}}`, `{{bad:...}}`, `{{accent:...}}`) without enabling `rehypeRaw` (`DEC-0083`).
 * Skips code, inlineCode, math, and inlineMath nodes, and emits escaped React text nodes only.
 */
export function remarkSemanticHighlights() {
    return (tree: MdastNode) => {
        transformSemanticNodes(tree);
    };
}

const DEFAULT_COMPONENTS: Components = {
    p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
    strong: ({ node, ...props }) => <strong className="font-bold" {...props} />,
    em: ({ node, ...props }) => <em className="italic" {...props} />,
    del: ({ node, ...props }) => (
        <del className="line-through decoration-rose-400/90 opacity-80" {...props} />
    ),
    ul: ({ node, ...props }) => <ul className="list-disc pl-5 my-1.5 space-y-1" {...props} />,
    ol: ({ node, ...props }) => <ol className="list-decimal pl-5 my-1.5 space-y-1" {...props} />,
    li: ({ node, ...props }) => <li className="leading-relaxed" {...props} />,
    blockquote: ({ node, ...props }) => (
        <blockquote
            className="border-l-2 border-slate-300 dark:border-slate-600 pl-3 my-2 italic opacity-90"
            {...props}
        />
    ),
    code: ({ node, className, ...props }) => {
        const isBlock = Boolean(className && /\blanguage-/.test(className));
        if (isBlock) {
            return <code className={className} {...props} />;
        }
        return (
            <code
                className={cn(
                    'px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 font-mono text-[0.88em]',
                    className
                )}
                {...props}
            />
        );
    },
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
            <table className="mf-touch-pan-both w-full text-left text-[0.9em] border-collapse min-w-0 sm:min-w-[300px]" {...props} />
        </div>
    ),
    thead: ({ node, ...props }) => (
        <thead className="bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-gray-200 dark:border-gray-700 select-none" {...props} />
    ),
    th: ({ node, ...props }) => (
        <th className="px-3.5 py-2.5 font-bold text-gray-800 dark:text-gray-200 text-[0.82em] tracking-wider uppercase" {...props} />
    ),
    td: ({ node, ...props }) => (
        <td className="px-3.5 py-2.5 border-b border-gray-100 dark:border-gray-800 text-gray-700 dark:text-gray-300 align-top text-[0.88em]" {...props} />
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
