import type {
  SafetyItem,
  SafetyPerspective,
  SafetyResult,
  SafetyTier,
} from '../types';

const TIERS: SafetyTier[] = ['green', 'amber', 'red', 'unknown'];

/** Lower = more cautious (for sorting multi-item lists). */
export function tierSeverity(tier: SafetyTier): number {
  if (tier === 'red') return 0;
  if (tier === 'amber') return 1;
  if (tier === 'unknown') return 2;
  return 3;
}

function asTier(raw: unknown): SafetyTier {
  const s = String(raw ?? '')
    .toLowerCase()
    .trim();
  if (TIERS.includes(s as SafetyTier)) return s as SafetyTier;
  // Free-text labels from models / web paste
  if (/綠|green|safe|lower concern|generally ok|通常較安全|風險較低/.test(s))
    return 'green';
  if (/黃|amber|orange|caution|careful|謹慎|視情況|有限/.test(s)) return 'amber';
  if (/紅|red|avoid|危險|避免|seek care|就醫|不宜/.test(s)) return 'red';
  return 'unknown';
}

/**
 * Models sometimes wrap JSON in HTML/Markdown. Shown as raw tags it also
 * stretches the Ask card (long unwrapped strings in a flex row).
 */
export function plainAskText(raw: unknown, max = 800): string {
  if (raw == null) return '';
  let s = String(raw);
  if (!s) return '';

  s = s.replace(/```[\w-]*\s*/g, '').replace(/```/g, '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
  s = s.replace(/<\s*br\s*\/?>/gi, ' ');
  s = s.replace(/<\s*\/\s*(p|div|h[1-6]|li|tr|blockquote|section|article)\s*>/gi, ' ');
  s = s.replace(/<\/?[a-zA-Z][^>]*>/g, ' ');
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  s = s.replace(/(\*\*|__)(.*?)\1/g, '$2');
  s = s.replace(/`([^`]+)`/g, '$1');
  s = s.replace(/^\s*[-*+]\s+/gm, '');
  s = s.replace(/\s+/g, ' ').trim();
  if (max > 0) s = s.slice(0, max);
  return s;
}

function looksLikeMarkupDump(s: string): boolean {
  const t = s.trimStart().slice(0, 280).toLowerCase();
  if (
    t.startsWith('<!doctype') ||
    t.startsWith('<html') ||
    t.startsWith('<head') ||
    t.startsWith('<body') ||
    t.startsWith('```html') ||
    t.startsWith('<?xml')
  ) {
    return true;
  }
  const sample = s.slice(0, 1000);
  const tags = sample.match(/<\/?[a-zA-Z][^>]*>/g);
  return Boolean(tags && tags.length >= 3);
}

function looksLikeRawPayload(s: string): boolean {
  const t = s.trimStart();
  if (!t) return true;
  if (looksLikeMarkupDump(t)) return true;
  if (t.startsWith('{') || t.startsWith('[') || t.startsWith('<') || t.startsWith('```'))
    return true;
  return /^<\/?[a-z][\s\S]{0,40}>/i.test(t);
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text
    .replace(/```(?:json|html|javascript|js|xml)?\s*/gi, '')
    .replace(/```/g, '');

  const trimmed = cleaned.trim();
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as unknown;
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        return obj as Record<string, unknown>;
      }
    } catch {
      /* scan below */
    }
  }

  const n = cleaned.length;
  for (let i = 0; i < n; i++) {
    if (cleaned[i] !== '{') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < n; j++) {
      const c = cleaned[j];
      if (inStr) {
        if (esc) {
          esc = false;
          continue;
        }
        if (c === '\\') {
          esc = true;
          continue;
        }
        if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') {
        inStr = true;
        continue;
      }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try {
            const obj = JSON.parse(cleaned.slice(i, j + 1)) as unknown;
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
              const rec = obj as Record<string, unknown>;
              if (
                'tier' in rec ||
                'title' in rec ||
                'summary' in rec ||
                'western' in rec ||
                'items' in rec
              ) {
                return rec;
              }
            }
          } catch {
            /* keep scanning */
          }
          break;
        }
      }
    }
  }
  return null;
}

function asPerspective(raw: unknown): SafetyPerspective | undefined {
  if (raw == null) return undefined;
  if (typeof raw === 'string') {
    return { tier: asTier(raw) };
  }
  if (typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const summary = plainAskText(obj.summary ?? obj.note ?? obj.text ?? '', 400);
  return {
    tier: asTier(obj.tier ?? obj.level ?? obj.risk ?? raw),
    summary: summary || undefined,
  };
}

function asItem(raw: unknown): SafetyItem | null {
  if (raw == null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = plainAskText(
    o.name ?? o.title ?? o.item ?? o.ingredient ?? '',
    80
  );
  if (!name) return null;
  const western = asPerspective(o.western ?? o.westernMedicine);
  const tcm = asPerspective(o.tcm ?? o.chineseMedicine ?? o.cm);
  const tier = asTier(
    o.tier ?? o.level ?? o.risk ?? western?.tier ?? tcm?.tier
  );
  const note = plainAskText(o.note ?? o.summary ?? '', 280);
  return {
    name,
    tier,
    western: western ?? { tier },
    tcm: tcm ?? { tier: 'unknown' },
    note: note || undefined,
  };
}

function parseItems(raw: unknown): SafetyItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items = raw
    .map(asItem)
    .filter((x): x is SafetyItem => Boolean(x))
    .slice(0, 12)
    .toSorted((a, b) => tierSeverity(a.tier) - tierSeverity(b.tier));
  return items.length ? items : undefined;
}

/** Clean a result that may already be stored (history) or came from the API. */
export function sanitizeSafetyResult(result: SafetyResult): SafetyResult {
  const title = plainAskText(result.title, 120) || 'Result';
  const summary = plainAskText(result.summary, 800) || title;
  const western = result.western
    ? {
        tier: asTier(result.western.tier),
        summary: plainAskText(result.western.summary, 400) || undefined,
      }
    : undefined;
  const tcm = result.tcm
    ? {
        tier: asTier(result.tcm.tier),
        summary: plainAskText(result.tcm.summary, 400) || undefined,
      }
    : undefined;
  const items = result.items
    ?.map(asItem)
    .filter((x): x is SafetyItem => Boolean(x))
    .slice(0, 12);
  const caveats = result.caveats
    ?.map((c) => plainAskText(c, 200))
    .filter(Boolean)
    .slice(0, 4);
  return {
    ...result,
    title,
    summary,
    western: western ?? result.western,
    tcm: tcm ?? result.tcm,
    items: items?.length ? items : undefined,
    caveats: caveats?.length ? caveats : undefined,
  };
}

/**
 * Extract a structured SafetyResult from model output (JSON preferred).
 * Markup-only dumps (e.g. a full HTML page) return null so the UI can
 * show a parse error instead of raw tags.
 */
export function extractSafetyResult(
  text: string,
  locale: string
): SafetyResult | null {
  if (!text?.trim()) return null;

  const obj = parseJsonObject(text);
  if (obj) {
    const summary = plainAskText(obj.summary ?? obj.description ?? '', 800);
    const title = plainAskText(obj.title ?? obj.name ?? '', 120) || 'Result';
    const western =
      asPerspective(obj.western ?? obj.westernMedicine ?? obj.modern) ??
      undefined;
    const tcm =
      asPerspective(
        obj.tcm ?? obj.chineseMedicine ?? obj.chinese_medical ?? obj.cm
      ) ?? undefined;
    const items = parseItems(
      obj.items ?? obj.ingredients ?? obj.components ?? obj.entries
    );
    let tier = asTier(
      obj.tier ?? obj.level ?? obj.risk ?? western?.tier ?? tcm?.tier
    );
    if (items?.length) {
      const worst = items.reduce(
        (acc, it) =>
          tierSeverity(it.tier) < tierSeverity(acc) ? it.tier : acc,
        tier
      );
      tier = worst;
    }
    if (summary || title !== 'Result' || western || tcm || items?.length) {
      return {
        tier,
        title,
        summary:
          summary ||
          western?.summary ||
          tcm?.summary ||
          title ||
          items?.[0]?.name ||
          '',
        caveats: Array.isArray(obj.caveats)
          ? obj.caveats
              .map((c) => plainAskText(c, 200))
              .filter(Boolean)
              .slice(0, 4)
          : undefined,
        locale,
        western: western ?? { tier },
        tcm: tcm ?? { tier: 'unknown' },
        items,
      };
    }
  }

  if (looksLikeRawPayload(text) || looksLikeMarkupDump(text)) {
    return null;
  }

  const lower = text.toLowerCase();
  let tier: SafetyTier = 'unknown';
  if (
    /\b(tier|risk|level)\s*[:：]?\s*(green|safe)/i.test(text) ||
    /風險[：:]\s*綠/.test(text) ||
    /【綠】|🟢/.test(text)
  ) {
    tier = 'green';
  } else if (
    /\b(tier|risk|level)\s*[:：]?\s*(amber|orange|yellow|caution)/i.test(text) ||
    /風險[：:]\s*黃/.test(text) ||
    /【黃】|🟠|🟡/.test(text)
  ) {
    tier = 'amber';
  } else if (
    /\b(tier|risk|level)\s*[:：]?\s*(red|avoid|danger)/i.test(text) ||
    /風險[：:]\s*紅/.test(text) ||
    /【紅】|🔴/.test(text)
  ) {
    tier = 'red';
  } else if (
    /generally (safe|fine|ok)|lower concern|commonly considered safe/i.test(
      lower
    )
  ) {
    tier = 'green';
  } else if (/avoid|not recommended|should not|contraindicated/i.test(lower)) {
    tier = 'red';
  } else if (/caution|limited data|depends|consult/i.test(lower)) {
    tier = 'amber';
  }

  const cleaned = plainAskText(text, 600);
  if (!cleaned || looksLikeRawPayload(cleaned)) return null;
  const title = cleaned.slice(0, 80);
  return {
    tier,
    title,
    summary: cleaned,
    locale,
    western: { tier },
    tcm: { tier: 'unknown' },
  };
}
