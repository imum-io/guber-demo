/* Edge-case brand validation helpers */

export const IGNORE_BRANDS = ["bio", "neb"];

export const PREFIX_ONLY_BRANDS = [
  "rich",
  "rff",
  "flex",
  "ultra",
  "gum",
  "beauty",
  "orto",
  "free",
  "112",
  "kin",
  "happy",
];

export const PREFIX_OR_SECOND_BRANDS = ["heel", "contour", "nero", "rsv"];

/** Remove accents, punctuation, compress white-space, lowercase */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // diacritics
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ") // punctuation → space
    .replace(/\s+/g, " ")
    .trim();
}

/** Business rules supplied in task description */
export function isEdgeCaseBrandMatch(
  productTitle: string,
  brandCandidate: string,
): boolean {
  const normTitle = normalize(productTitle);
  const normBrand = normalize(brandCandidate);

  if (IGNORE_BRANDS.includes(normBrand)) return false;
  if (normBrand === "happy" && !/\bHAPPY\b/.test(productTitle)) return false;

  const words = normTitle.split(" ");
  const idx = words.indexOf(normBrand);
  if (idx === -1) return false;

  if (PREFIX_ONLY_BRANDS.includes(normBrand)) return idx === 0;
  if (PREFIX_OR_SECOND_BRANDS.includes(normBrand)) return idx <= 1;

  return true;
}
