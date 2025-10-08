export type BrandRelationsMap = Record<string, string[]>;

interface AliasMatch {
    alias: string;
    canonical: string;
    position: number;
    score: number;
}

interface MatchResult {
    brand: string | null;
    meta: {
        normalizedTitle: string;
        matchedAliases: AliasMatch[];
    }
}

export class BrandDetectionService {

    // Rule #1 Babē = Babe
    private readonly NORMALIZATION_MAP: Record<string, string> = { "Babē": "Babe" };

    // Rule #2 Ignore BIO, NEB
    private readonly IGNORED_TOKENS = new Set(["bio", "neb"]);

    // Rule #3: must appear at start of title
    private readonly FRONT_POSITION_BRANDS = new Set([
        "rich", "rff", "flex", "ultra", "gum", "beauty", "orto", "free", "112", "kin", "happy",
    ]);

    // Rule #4: must appear at position 0 or 1
    private readonly FRONT_OR_SECOND_POSITION_BRANDS = new Set(["heel", "contour", "nero", "rsv"]);

    // Rule #6: must match exact case
    private readonly CASE_SENSITIVE_BRANDS = new Set(["HAPPY"]);

    private aliasToCanonicalBrand: Record<string, string> = {};
    private searchableAliases: string[] = [];

    private constructor(private readonly brandRelations: BrandRelationsMap) {
        this.aliasToCanonicalBrand = this.createCanonicalMap(brandRelations);
        this.searchableAliases = this.collectAllAliases(brandRelations);
    }

    static initialize(brandRelations: BrandRelationsMap): BrandDetectionService {
        return new BrandDetectionService(brandRelations);
    }

    detectBrandFromTitle(title: string) {
        const normalizedTitle: string = this.normalizeTitle(title);
        const tokens = this.tokenize(normalizedTitle);
        const filteredTokens = this.filterIgnoredTokens(tokens);

        const matches = this.collectAliasMatches(filteredTokens);
        if (matches.length === 0) {
            return this.buildMatchResult(null, normalizedTitle, []);
        }

        const rankedMatches = this.rankAliasMatches(matches);
        const chosenBrand = this.selectCanonicalBrand(rankedMatches);

        return this.buildMatchResult(chosenBrand, normalizedTitle, rankedMatches);
    }

    // step 1: normalize (unicode + custom replacements + whitespace).
    private normalizeTitle(raw: string): string {
        let normalized = raw.normalize("NFKD");
        for (const [from, to] of Object.entries(this.NORMALIZATION_MAP)) {
            const regex = new RegExp(this.escapeRegex(from), "gi");
            normalized = normalized.replace(regex, to);
        }
        return normalized.replace(/\s+/g, " ").trim();
    }

    // step 2: tokenize into words.
    private tokenize(text: string): string[] {
        return text.split(/\s+/);
    }

    // step 3: remove ignored tokens (case-insensitive)
    private filterIgnoredTokens(tokens: string[]): string[] {
        return tokens.filter((t) => !this.IGNORED_TOKENS.has(t.toLowerCase()));
    }

    // step 4: scan all aliases and collect valid matches with positions and scores
    private collectAliasMatches(tokens: string[]): AliasMatch[] {
        const matches: AliasMatch[] = [];

        for (const alias of this.searchableAliases) {
            const position = this.findAliasStartPosition(tokens, alias);
            if (position === -1) continue;
            if (!this.isAliasPositionAllowed(alias, position)) continue;

            const score = this.scoreAliasMatch(alias, position);
            matches.push({
                alias,
                canonical: this.aliasToCanonicalBrand[alias] ?? alias,
                position,
                score,
            });
        }

        return matches;
    }

    // step 5: Rank matches => beginning wins, then earlier position, then longer alias, then name.
    private rankAliasMatches(matches: AliasMatch[]): AliasMatch[] {
        return [...matches].sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (a.position !== b.position) return a.position - b.position;
            if (b.alias.length !== a.alias.length) return b.alias.length - a.alias.length;

            return a.canonical.localeCompare(b.canonical);
        });
    }

    // step 6: Pick canonical brand from best match. */
    private selectCanonicalBrand(sortedMatches: AliasMatch[]): string {
        return sortedMatches[0].canonical;
    }

    // Step 7: build output payload.
    private buildMatchResult(
        brand: string | null,
        normalizedTitle: string,
        matches: AliasMatch[]
    ): MatchResult {
        return {
            brand,
            meta: {
                normalizedTitle,
                matchedAliases: matches.map((m) => ({
                    alias: m.alias,
                    canonical: m.canonical,
                    position: m.position,
                    score: m.score,
                })),
            },
        };
    }

    // Multi-word alias sequence match over tokens; supports case-sensitive “HAPPY”.
    private findAliasStartPosition(tokens: string[], alias: string): number {
        const aliasParts: string[] = alias.split(/\s+/);
        const exactCase: boolean = this.CASE_SENSITIVE_BRANDS.has(alias);
        const lowerTokens: string[] = tokens.map((t) => t.toLowerCase());
        const lowerAliasParts: string[] = aliasParts.map((a) => a.toLowerCase());

        for (let i: number = 0; i + aliasParts.length <= tokens.length; i++) {
            let allMatch: boolean = true;
            for (let j: number = 0; j < aliasParts.length; j++) {
                const token: string = tokens[i + j];
                const aliasPart: string = aliasParts[j];
                if (exactCase ? token !== aliasPart : lowerTokens[i + j] !== lowerAliasParts[j]) {
                    allMatch = false;
                    break;
                }
            }
            if (allMatch) return i;
        }
        return -1;
    }

    // Positional constraints per rules #3 and #4.
    private isAliasPositionAllowed(alias: string, position: number): boolean {
        const lowerAlias: string = alias.toLowerCase();
        if (this.FRONT_POSITION_BRANDS.has(lowerAlias)) return position === 0;
        if (this.FRONT_OR_SECOND_POSITION_BRANDS.has(lowerAlias)) return position <= 1;

        return true;
    }

    // Simple scoring: beginning > second > anywhere; add small specificity by alias length.
    private scoreAliasMatch(alias: string, position: number): number {
        const base: number = position === 0 ? 100 : position === 1 ? 60 : 30;
        const specificity: number = Math.min(alias.length, 20);

        return base + specificity;
    }

    private createCanonicalMap(relations: BrandRelationsMap): Record<string, string> {
        const visited = new Set<string>();
        const canonicalMap: Record<string, string> = {};

        const allAliases = this.collectAllAliases(relations);

        const dfs = (node: string, root: string) => {
            visited.add(node);
            canonicalMap[node] = root;
            for (const neighbor of relations[node] || []) {
                if (!visited.has(neighbor)) dfs(neighbor, root);
            }
        };

        for (const alias of allAliases) {
            if (!visited.has(alias)) dfs(alias, alias); // first-seen becomes canonical
        }

        return canonicalMap;
    }

    private collectAllAliases(relations: BrandRelationsMap): string[] {
        const set = new Set<string>();
        for (const [key, related] of Object.entries(relations)) {
            set.add(key);
            related.forEach((r) => set.add(r));
        }
        return [...set];
    }

    private escapeRegex(str: string) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
}