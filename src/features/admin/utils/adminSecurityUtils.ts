const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidUuid = (raw: unknown): boolean =>
    typeof raw === 'string' && UUID_REGEX.test(raw.trim());

/**
 * Sanitizes user input before interpolating into PostgREST `.or()` filter strings.
 * Strips filter-syntax breakers `( ) , \\ %` and collapses whitespace.
 */
export const sanitizePostgrestSearchTerm = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    return raw
        .replace(/[(),\\]/g, ' ')
        .replace(/[%*]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
};

/**
 * Prevents CSV/spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR)
 * and safely double-quotes fields containing delimiters or newlines.
 */
export const sanitizeCsvCell = (raw: unknown): string => {
    const str = raw === null || raw === undefined ? '' : String(raw);
    const trimmedStart = str.replace(/^[\s\u00A0]+/, '');
    const needsFormulaEscape = /^[=+\-@\t\r]/.test(str) || /^[=+\-@]/.test(trimmedStart);
    const neutralized = needsFormulaEscape ? `'${str}` : str;
    const escapedQuotes = neutralized.replace(/"/g, '""');
    if (/[",\r\n\t]/.test(escapedQuotes) || needsFormulaEscape) {
        return `"${escapedQuotes}"`;
    }
    return escapedQuotes;
};

/**
 * Downloads a CSV string via safe Blob object URL (with UTF-8 BOM) rather than
 * inline `data:text/csv` URI interpolation.
 */
export const downloadCsvSafe = (filename: string, csvContent: string): void => {
    const blob = new Blob(['\uFEFF' + csvContent], {
        type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const maskEmail = (email?: string | null): string => {
    if (!email || typeof email !== 'string') return '—';
    const trimmed = email.trim();
    const atIdx = trimmed.indexOf('@');
    if (atIdx <= 1) return '***';
    const local = trimmed.slice(0, atIdx);
    const domain = trimmed.slice(atIdx + 1);
    const visiblePrefix = local.slice(0, Math.min(2, local.length));
    return `${visiblePrefix}***@${domain}`;
};

export const maskPhone = (phone?: string | null): string => {
    if (!phone || typeof phone !== 'string') return '—';
    const digits = phone.trim();
    if (digits.length <= 4) return '****';
    return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
};

export const maskSessionToken = (token?: string | null): string => {
    if (!token || typeof token !== 'string') return '••••';
    const clean = token.trim();
    if (clean.length <= 6) return '••••';
    return `••••••${clean.slice(-4)}`;
};

/**
 * Validates notification/navigation deep-links, allowing internal relative paths
 * (excluding protocol-relative `//`) or explicit HTTP/HTTPS URLs. Rejects `javascript:`, `data:`, etc.
 */
export const resolveSafeNotificationLink = (raw?: string | null): { valid: boolean; value: string | null } => {
    if (!raw || typeof raw !== 'string') return { valid: true, value: null };
    const trimmed = raw.trim();
    if (!trimmed) return { valid: true, value: null };

    if (trimmed.startsWith('/')) {
        if (trimmed.startsWith('//')) {
            return { valid: false, value: null };
        }
        return { valid: true, value: trimmed };
    }

    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return { valid: true, value: parsed.toString() };
        }
        return { valid: false, value: null };
    } catch {
        return { valid: false, value: null };
    }
};
