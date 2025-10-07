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

    private constructor(private readonly brandRelations: BrandRelationsMap) {
      // initialize
    }

    static initialize(brandRelations: BrandRelationsMap): BrandDetectionService {
        return new BrandDetectionService(brandRelations);
    }

    detectBrandFromTitle(title: string) {
        const normalizedTitle: string = this.normalizeTitle(title);
    }

    /** Step 1: Normalize (unicode + custom replacements + whitespace). */
    private normalizeTitle(raw: string): string {
        let normalized = raw.normalize("NFKD");
        for (const [from, to] of Object.entries(this.NORMALIZATION_MAP)) {
            const regex = new RegExp(this.escapeRegex(from), "gi");
            normalized = normalized.replace(regex, to);
        }
        return normalized.replace(/\s+/g, " ").trim();
    }

    private escapeRegex(str: string) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }


}