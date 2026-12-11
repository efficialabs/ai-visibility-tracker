/** Brand matching: whole-word, case-insensitive, one count per answer per brand. */

export interface BrandSpec {
  brand: string;
  isClient: boolean;
  /** Canonical name first, then aliases. */
  terms: string[];
}

export interface MatchResult {
  brand: string;
  isClient: boolean;
  present: boolean;
  matchedTerm: string | null;
  /** True when the match deserves a human look (short alias, or casing differs from the saved term). */
  ambiguous: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRegex = (term: string, flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escape(term.trim())}(?![\\p{L}\\p{N}])`, flags);

export function matchBrands(answer: string, specs: BrandSpec[], ambiguousAliasMaxLength = 4): MatchResult[] {
  return specs.map((spec) => {
    const terms = spec.terms.map((t) => t.trim()).filter(Boolean);
    for (const [index, term] of terms.entries()) {
      if (!wordRegex(term, "iu").test(answer)) continue;
      const exactCase = wordRegex(term, "u").test(answer);
      const isAlias = index > 0;
      const ambiguous = !exactCase || (isAlias && term.length <= ambiguousAliasMaxLength);
      return { brand: spec.brand, isClient: spec.isClient, present: true, matchedTerm: term, ambiguous };
    }
    return { brand: spec.brand, isClient: spec.isClient, present: false, matchedTerm: null, ambiguous: false };
  });
}

/** Normalise a URL or domain to a bare host without "www.". */
export function hostOf(urlOrDomain: string): string {
  const raw = urlOrDomain.trim().toLowerCase();
  try {
    const host = new URL(raw.includes("://") ? raw : `https://${raw}`).hostname;
    return host.replace(/^www\./, "");
  } catch {
    return raw.replace(/^www\./, "").split("/")[0];
  }
}

/** A citation is owned when its host equals a saved domain or is a subdomain of it. */
export function isOwnedDomain(url: string, ownedDomains: string[]): boolean {
  const host = hostOf(url);
  return ownedDomains.map(hostOf).some((d) => d && (host === d || host.endsWith(`.${d}`)));
}
