export interface InvalidEmailToken {
  value: string;
  reason: string;
}

export interface DuplicateEmailEntry {
  email: string;
  count: number;
}

export interface ParsedEmailsResult {
  totalTokens: number;
  valid: string[];
  invalid: InvalidEmailToken[];
  duplicates: DuplicateEmailEntry[];
}

const MAX_EMAIL_TOKENS = 5000;
const EMAIL_REGEX =
  /^[a-z0-9](?:[a-z0-9.!#$%&'*+/=?^_`{|}~-]{0,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function validateEmailSyntax(raw: string): { ok: boolean; reason?: string } {
  const value = raw.trim().toLowerCase();
  if (!value) return { ok: false, reason: 'Empty email' };
  if (value.length > 254) return { ok: false, reason: 'Exceeds 254 characters' };
  if (value.includes(',') || value.includes(';')) {
    return { ok: false, reason: 'Must be whitespace-separated (contains comma or semicolon)' };
  }
  const atIndex = value.indexOf('@');
  if (atIndex === -1) return { ok: false, reason: 'Missing @ symbol' };
  if (value.indexOf('@', atIndex + 1) !== -1) {
    return { ok: false, reason: 'Multiple @ symbols' };
  }
  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);
  if (local.length === 0 || local.length > 64) {
    return { ok: false, reason: 'Local part must be 1–64 characters' };
  }
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { ok: false, reason: 'Invalid dot placement in local part' };
  }
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return { ok: false, reason: 'Invalid domain or missing TLD' };
  }
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  if (tld.length < 2 || !/^[a-z0-9-]+$/i.test(tld)) {
    return { ok: false, reason: 'Invalid top-level domain' };
  }
  if (!EMAIL_REGEX.test(value)) {
    return { ok: false, reason: 'Invalid email syntax' };
  }
  return { ok: true };
}

export function parseEmails(raw: string | undefined | null): ParsedEmailsResult {
  if (!raw || !raw.trim()) {
    return { totalTokens: 0, valid: [], invalid: [], duplicates: [] };
  }

  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length > MAX_EMAIL_TOKENS) {
    throw new Error(`Too many email tokens (${tokens.length}). Maximum allowed is ${MAX_EMAIL_TOKENS}.`);
  }

  const seenCounts = new Map<string, number>();
  const valid: string[] = [];
  const invalid: InvalidEmailToken[] = [];

  for (const token of tokens) {
    const normalized = token.toLowerCase();
    const check = validateEmailSyntax(normalized);
    if (!check.ok) {
      invalid.push({ value: token, reason: check.reason || 'Invalid email syntax' });
      continue;
    }
    const prev = seenCounts.get(normalized) ?? 0;
    seenCounts.set(normalized, prev + 1);
    if (prev === 0) {
      valid.push(normalized);
    }
  }

  const duplicates: DuplicateEmailEntry[] = [];
  for (const [email, count] of seenCounts.entries()) {
    if (count > 1) {
      duplicates.push({ email, count });
    }
  }

  return {
    totalTokens: tokens.length,
    valid,
    invalid,
    duplicates,
  };
}
