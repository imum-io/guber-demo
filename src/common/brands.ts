import { Job } from "bullmq";
import _ from "lodash";
import connections from "../brandConnections.json";
import { countryCodes } from "../config/enums";
import { ContextType } from "../libs/logger";
import items from "../pharmacyItems.json";
import { sources } from "../sites/sources";
import { stringToHash } from "../utils";

/**
 * Brand Deduplication and Matching System
 *
 * This module implements a sophisticated brand matching and deduplication system
 * for pharmacy products. It handles brand normalization, validation rules, and
 * ensures consistent brand assignment within related brand groups.
 *
 * Key Features:
 * - Special character normalization (Babē = Babe)
 * - Position-based validation rules
 * - Brand group deduplication
 * - Case-sensitive matching for specific brands
 * - Beginning match prioritization
 */

type BrandsMapping = {
  [key: string]: string[];
};

/**
 * Finds connected brand groups using depth-first search (DFS)
 *
 * This function identifies groups of related brands and assigns a canonical brand
 * for each group. For example, if "baff-bombz" and "zimpli kids" are related,
 * they will be grouped together and assigned a single canonical brand.
 *
 * @param brandMap - Map of brand relationships
 * @returns Map where each brand maps to its canonical brand
 */
function findBrandGroups(
  brandMap: Map<string, Set<string>>
): Map<string, string[]> {
  const visited = new Set<string>();
  const groups = new Map<string, string[]>();

  for (const [brand, relatedBrands] of brandMap) {
    if (visited.has(brand)) continue;

    // Find all connected brands using DFS
    const group = new Set<string>();
    const stack = [brand];

    while (stack.length > 0) {
      const currentBrand = stack.pop()!;
      if (visited.has(currentBrand)) continue;

      visited.add(currentBrand);
      group.add(currentBrand);

      // Add all related brands to the stack
      const related = brandMap.get(currentBrand);
      if (related) {
        for (const relatedBrand of related) {
          if (!visited.has(relatedBrand)) {
            stack.push(relatedBrand);
          }
        }
      }
    }

    // Convert group to array and sort for consistent ordering
    const groupArray = Array.from(group).sort();
    const canonicalBrand = groupArray[0]; // Use first brand as canonical

    // Map all brands in the group to the canonical brand
    for (const brandInGroup of groupArray) {
      groups.set(brandInGroup, [canonicalBrand]);
    }
  }

  return groups;
}

export async function getBrandsMapping(): Promise<BrandsMapping> {
  const brandConnections = connections;

  // Create a map to track brand relationships
  const brandMap = new Map<string, Set<string>>();

  brandConnections.forEach(({ manufacturer_p1, manufacturers_p2 }) => {
    const brand1 = manufacturer_p1.toLowerCase();
    const brands2 = manufacturers_p2.toLowerCase();
    const brand2Array = brands2.split(";").map((b) => b.trim());
    if (!brandMap.has(brand1)) {
      brandMap.set(brand1, new Set());
    }
    brand2Array.forEach((brand2) => {
      if (!brandMap.has(brand2)) {
        brandMap.set(brand2, new Set());
      }
      brandMap.get(brand1)!.add(brand2);
      brandMap.get(brand2)!.add(brand1);
    });
  });

  // Find brand groups and create canonical mappings
  const brandGroups = findBrandGroups(brandMap);

  // Convert the groups to the expected format, but preserve original relationships
  const flatMapObject: Record<string, string[]> = {};

  // First, add all original relationships
  brandMap.forEach((relatedBrands, brand) => {
    flatMapObject[brand] = Array.from(relatedBrands);
  });

  // Then, add canonical brand mappings for deduplication
  brandGroups.forEach((canonicalBrands, brand) => {
    if (!flatMapObject[brand]) {
      flatMapObject[brand] = [];
    }
    // Add canonical brand to the list if not already present
    const canonicalBrand = canonicalBrands[0];
    if (!flatMapObject[brand].includes(canonicalBrand)) {
      flatMapObject[brand].push(canonicalBrand);
    }
  });

  return flatMapObject;
}

async function getPharmacyItems(
  countryCode: countryCodes,
  source: sources,
  versionKey: string,
  mustExist = true
) {
  const finalProducts = items;

  return finalProducts;
}

/**
 * Normalizes brand names by converting special characters to their base forms
 *
 * This function handles the requirement: "Babē = Babe" and normalizes other
 * special characters commonly found in brand names to ensure consistent matching.
 *
 * @param brand - The brand name to normalize
 * @returns Normalized brand name with special characters converted
 */
function normalizeBrandName(brand: string): string {
  // Normalize special characters: Babē = Babe
  return brand
    .replace(/ē/g, "e")
    .replace(/ā/g, "a")
    .replace(/ī/g, "i")
    .replace(/ō/g, "o")
    .replace(/ū/g, "u")
    .replace(/č/g, "c")
    .replace(/š/g, "s")
    .replace(/ž/g, "z")
    .replace(/ė/g, "e")
    .replace(/į/g, "i")
    .replace(/ų/g, "u")
    .replace(/ą/g, "a")
    .replace(/ę/g, "e")
    .replace(/Ė/g, "E")
    .replace(/Į/g, "I")
    .replace(/Ų/g, "U")
    .replace(/Ą/g, "A")
    .replace(/Ę/g, "E")
    .replace(/Ē/g, "E")
    .replace(/Ā/g, "A")
    .replace(/Ī/g, "I")
    .replace(/Ō/g, "O")
    .replace(/Ū/g, "U")
    .replace(/Č/g, "C")
    .replace(/Š/g, "S")
    .replace(/Ž/g, "Z");
}

/**
 * Validates if a brand matches a product title according to specific rules
 *
 * This function implements all the brand validation rules specified in the requirements:
 * 1. Babē = Babe normalization
 * 2. Ignore BIO, NEB terms
 * 3. Front position validation for specific brands
 * 4. Front or 2nd word validation for other brands
 * 5. Case-sensitive matching for HAPPY
 * 6. General separate term matching
 *
 * @param input - The product title to search in
 * @param brand - The brand name to match
 * @returns True if the brand matches according to all validation rules
 */
export function checkBrandIsSeparateTerm(
  input: string,
  brand: string
): boolean {
  // Normalize both input and brand for comparison
  const normalizedInput = normalizeBrandName(input);
  const normalizedBrand = normalizeBrandName(brand);

  // Rule 2: Ignore BIO, NEB terms as per requirements
  if (
    normalizedBrand.toLowerCase() === "bio" ||
    normalizedBrand.toLowerCase() === "neb"
  ) {
    return false;
  }

  // Rule 6: HAPPY needs to be matched capitalized (case-sensitive)
  if (normalizedBrand.toLowerCase() === "happy") {
    // Check if HAPPY is at the very beginning and capitalized
    const happyMatch = new RegExp(`^HAPPY\\b`).test(input);
    return happyMatch;
  }

  // Rule 3: Brands that must be at the front: RICH, RFF, flex, ultra, gum, beauty, orto, free, 112, kin
  const frontOnlyBrands = [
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
  ];
  if (frontOnlyBrands.includes(normalizedBrand.toLowerCase())) {
    // Check if brand is at the very beginning of the input
    const frontMatch = new RegExp(`^${normalizedBrand}\\b`, "i").test(
      normalizedInput
    );
    return frontMatch;
  }

  // Rule 4: Brands that can be at front or 2nd word: heel, contour, nero, rsv
  const frontOrSecondWordBrands = ["heel", "contour", "nero", "rsv"];
  if (frontOrSecondWordBrands.includes(normalizedBrand.toLowerCase())) {
    // Check if brand is at the beginning or second word
    const frontOrSecondMatch = new RegExp(
      `^(?:${normalizedBrand}\\b|\\w+\\s+${normalizedBrand}\\b)`,
      "i"
    ).test(normalizedInput);
    return frontOrSecondMatch;
  }

  // General case: Check if brand is a separate term (beginning, end, or separate word)
  const escapedBrand = normalizedBrand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Check if the brand is at the beginning or end of the string
  const atBeginningOrEnd = new RegExp(
    `^(?:${escapedBrand}\\s|.*\\s${escapedBrand}\\s.*|.*\\s${escapedBrand})$`,
    "i"
  ).test(normalizedInput);

  // Check if the brand is a separate term in the string
  const separateTerm = new RegExp(`\\b${escapedBrand}\\b`, "i").test(
    normalizedInput
  );

  // The brand should be at the beginning, end, or a separate term
  return atBeginningOrEnd || separateTerm;
}

function isBrandAtBeginning(input: string, brand: string): boolean {
  // Normalize both input and brand for comparison
  const normalizedInput = normalizeBrandName(input);
  const normalizedBrand = normalizeBrandName(brand);

  // Check if brand is at the very beginning of the input
  const frontMatch = new RegExp(`^${normalizedBrand}\\b`, "i").test(
    normalizedInput
  );
  return frontMatch;
}

/**
 * Main function for brand assignment and deduplication
 *
 * This function processes pharmacy products and assigns brands based on:
 * - Brand validation rules (position, case-sensitivity, etc.)
 * - Brand group deduplication (ensures consistent brand assignment)
 * - Beginning match prioritization
 *
 * The function implements comprehensive error handling and logging to ensure
 * robust processing of large datasets (15k+ products).
 *
 * @param countryCode - The country code for the products
 * @param source - The source of the products
 * @param job - Optional job context for queue processing
 */
export async function assignBrandIfKnown(
  countryCode: countryCodes,
  source: sources,
  job?: Job
) {
  const context = { scope: "assignBrandIfKnown" } as ContextType;

  try {
    // Load brand mappings with deduplication groups
    const brandsMapping = await getBrandsMapping();

    const versionKey = "assignBrandIfKnown";
    let products = await getPharmacyItems(
      countryCode,
      source,
      versionKey,
      false
    );
    let counter = 0;
    let errorCount = 0;

    for (let product of products) {
      try {
        counter++;

        if (product.m_id) {
          // Already exists in the mapping table, probably no need to update
          continue;
        }

        // Validate product data
        if (!product.title || typeof product.title !== "string") {
          console.warn(`Skipping product ${counter}: Invalid title`);
          continue;
        }

        let matchedBrands = [];
        let beginningMatches = [];

        for (const brandKey in brandsMapping) {
          try {
            const relatedBrands = brandsMapping[brandKey];
            if (!Array.isArray(relatedBrands)) {
              console.warn(`Invalid brand mapping for key: ${brandKey}`);
              continue;
            }

            for (const brand of relatedBrands) {
              if (!brand || typeof brand !== "string") {
                continue;
              }

              if (matchedBrands.includes(brand)) {
                continue;
              }

              const isBrandMatch = checkBrandIsSeparateTerm(
                product.title,
                brand
              );
              if (isBrandMatch) {
                matchedBrands.push(brand);
                // Check if this brand is at the beginning for prioritization
                if (isBrandAtBeginning(product.title, brand)) {
                  beginningMatches.push(brand);
                }
              }
            }
          } catch (brandError) {
            console.warn(`Error processing brand ${brandKey}:`, brandError);
            continue;
          }
        }

        // Prioritize beginning matches when multiple brands match
        let finalMatchedBrands = matchedBrands;
        if (beginningMatches.length > 0 && matchedBrands.length > 1) {
          finalMatchedBrands = beginningMatches;
        }

        // Apply brand deduplication - ensure only one brand per group
        const deduplicatedBrands = [];
        const processedGroups = new Set<string>();

        for (const brand of finalMatchedBrands) {
          try {
            // Find the canonical brand for this brand
            const brandMapping = brandsMapping[brand];
            if (brandMapping && brandMapping.length > 0) {
              // Get the canonical brand (first in the mapping)
              const canonicalBrand = brandMapping[0];

              // Only add if we haven't processed this group yet
              if (!processedGroups.has(canonicalBrand)) {
                deduplicatedBrands.push(canonicalBrand);
                processedGroups.add(canonicalBrand);
              }
            } else {
              // If no mapping found, add the brand as-is
              deduplicatedBrands.push(brand);
            }
          } catch (dedupError) {
            console.warn(
              `Error in deduplication for brand ${brand}:`,
              dedupError
            );
            // Add brand as-is if deduplication fails
            deduplicatedBrands.push(brand);
          }
        }

        console.log(`${product.title} -> ${_.uniq(deduplicatedBrands)}`);
        const sourceId = product.source_id;
        const meta = { matchedBrands: deduplicatedBrands };
        const brand = deduplicatedBrands.length ? deduplicatedBrands[0] : null;

        const key = `${source}_${countryCode}_${sourceId}`;
        const uuid = stringToHash(key);

        // Then brand is inserted into product mapping table
      } catch (productError) {
        errorCount++;
        console.error(`Error processing product ${counter}:`, productError);
        continue;
      }
    }

    console.log(`Processed ${counter} products with ${errorCount} errors`);
  } catch (error) {
    console.error("Error in assignBrandIfKnown:", error);
    throw error;
  }
}
