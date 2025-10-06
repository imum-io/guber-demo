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

  private constructor() {}

  detectBrandFromTitle(title: string) {
    // todo detect brand name from product title
  }



}