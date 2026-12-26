const VENDOR_SYNTAX_PACKAGES = new Set([
  'react-syntax-highlighter',
  'refractor',
  'prismjs',
  'highlight.js',
  'highlightjs-vue',
  'lowlight',
  'fault',
  'format',
]);

const VENDOR_MARKDOWN_PACKAGES = new Set([
  'react-markdown',
  'katex',
  'hastscript',
  'property-information',
  'comma-separated-tokens',
  'space-separated-tokens',
  'decode-named-character-reference',
  'parse-entities',
  'stringify-entities',
  'is-alphabetical',
  'is-alphanumerical',
  'is-decimal',
  'is-hexadecimal',
  'unified',
  'trough',
  'zwitch',
  'bail',
  'ccount',
  'devlop',
  'entities',
  'estree-util-is-identifier-name',
  'html-url-attributes',
  'html-void-elements',
  'inline-style-parser',
  'is-plain-obj',
  'longest-streak',
  'markdown-table',
  'parse5',
  'style-to-js',
  'style-to-object',
  'trim-lines',
  'web-namespaces',
  '@ungap/structured-clone',
]);

function extractNodeModulePackageName(normalizedId: string): string | null {
  const marker = '/node_modules/';
  const idx = normalizedId.lastIndexOf(marker);
  if (idx === -1) return null;
  const rest = normalizedId.slice(idx + marker.length);
  const parts = rest.split('/');
  if (!parts[0]) return null;
  if (parts[0].startsWith('@') && parts[1]) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0];
}

/**
 * Deterministic Rollup vendor chunk classifier.
 * Keeps all shared Unified / HAST / property-information / hastscript packages
 * in `vendor-markdown` so `vendor-syntax -> vendor-markdown` is strictly one-way
 * with zero circular ESM chunk dependencies.
 */
export function classifyVendorChunk(id: string): string | undefined {
  const normalizedId = id.replace(/\\/g, '/');
  if (
    normalizedId.includes('vite/preload-helper') ||
    normalizedId.includes('commonjsHelpers') ||
    normalizedId.includes('/node_modules/@babel/runtime/') ||
    normalizedId.includes('/node_modules/tslib/')
  ) {
    return 'vendor-react';
  }
  const pkg = extractNodeModulePackageName(normalizedId);
  if (!pkg) return undefined;

  if (pkg.startsWith('@supabase/')) return 'vendor-supabase';
  if (pkg === 'html2canvas') return 'vendor-capture';
  if (pkg === 'jspdf' || pkg === 'pptxgenjs' || pkg === 'jszip' || pkg === 'mammoth') {
    return 'vendor-export';
  }
  if (VENDOR_SYNTAX_PACKAGES.has(pkg)) {
    return 'vendor-syntax';
  }
  if (
    VENDOR_MARKDOWN_PACKAGES.has(pkg) ||
    pkg.startsWith('remark-') ||
    pkg.startsWith('rehype-') ||
    pkg.startsWith('mdast-') ||
    pkg.startsWith('micromark') ||
    pkg.startsWith('hast-util-') ||
    pkg.startsWith('unist-') ||
    pkg.startsWith('vfile') ||
    pkg.startsWith('character-')
  ) {
    return 'vendor-markdown';
  }
  if (pkg === 'framer-motion') return 'vendor-framer';
  if (pkg === 'lucide-react' || pkg === 'react-icons' || pkg === '@headlessui/react') {
    return 'vendor-ui';
  }
  if (pkg === 'react' || pkg === 'react-dom' || pkg === 'react-router-dom') {
    return 'vendor-react';
  }
  return undefined;
}
