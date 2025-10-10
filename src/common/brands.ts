import { Job } from "bullmq"
import { countryCodes, dbServers, EngineType } from "../config/enums"
import { ContextType } from "../libs/logger"
import { jsonOrStringForDb, jsonOrStringToJson, stringOrNullForDb, stringToHash } from "../utils"
import _ from "lodash"
import { sources } from "../sites/sources"
import items from "./../../pharmacyItems.json"
import connections from "./../../brandConnections.json"

type BrandsMapping = {
    [key: string]: string[]
}

export async function getBrandsMapping(): Promise<BrandsMapping> {
    const brandConnections = connections

    // Create a map to track brand relationships
    const brandMap = new Map<string, Set<string>>()

    brandConnections.forEach(({ manufacturer_p1, manufacturers_p2 }) => {
        const brand1 = manufacturer_p1.toLowerCase()
        const brands2 = manufacturers_p2.toLowerCase()
        const brand2Array = brands2.split(";").map((b) => b.trim())
        if (!brandMap.has(brand1)) {
            brandMap.set(brand1, new Set())
        }
        brand2Array.forEach((brand2) => {
            if (!brandMap.has(brand2)) {
                brandMap.set(brand2, new Set())
            }
            brandMap.get(brand1)!.add(brand2)
            brandMap.get(brand2)!.add(brand1)
        })
    })

    // Convert the flat map to an object for easier usage
    const flatMapObject: Record<string, string[]> = {}

    brandMap.forEach((relatedBrands, brand) => {
        flatMapObject[brand] = Array.from(relatedBrands)
    })

    return flatMapObject
}

/**
 * Build canonical brand mapping using Union-Find algorithm
 * Ensures all brands in a connected group map to the same canonical brand
 * This solves the consistency problem where "baff-bombz" and "zimpli kids" should always resolve to the same brand
 */
export function buildCanonicalBrandMapping(brandsMapping: BrandsMapping): Map<string, string> {
    const parent = new Map<string, string>()
    
    // Union-Find helper: Find root with path compression
    function find(brand: string): string {
        if (!parent.has(brand)) {
            parent.set(brand, brand)
        }
        if (parent.get(brand) !== brand) {
            parent.set(brand, find(parent.get(brand)!))
        }
        return parent.get(brand)!
    }
    
    // Union-Find helper: Merge two brand groups
    function union(brand1: string, brand2: string): void {
        const root1 = find(brand1)
        const root2 = find(brand2)
        if (root1 !== root2) {
            // Choose canonical brand: prefer alphabetically first for consistency
            if (root1 < root2) {
                parent.set(root2, root1)
            } else {
                parent.set(root1, root2)
            }
        }
    }
    
    // Build connected components from brand mapping
    for (const [brand, relatedBrands] of Object.entries(brandsMapping)) {
        for (const relatedBrand of relatedBrands) {
            union(brand, relatedBrand)
        }
    }
    
    // Create final mapping: every brand -> its canonical brand
    const canonicalMapping = new Map<string, string>()
    for (const brand of parent.keys()) {
        canonicalMapping.set(brand, find(brand))
    }
    
    return canonicalMapping
}

async function getPharmacyItems(countryCode: countryCodes, source: sources, versionKey: string, mustExist = true) {
    const finalProducts = items

    return finalProducts
}

/**
 * Normalize text for brand matching
 * Removes diacritics and special characters (e.g., Babē -> Babe)
 */
export function normalizeText(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
}

/**
 * Check if brand should be ignored/blacklisted
 * Returns true for brands that should not be matched (BIO, NEB)
 */
export function isBlacklisted(brand: string): boolean {
    const blacklistedBrands = ["bio", "neb"]
    return blacklistedBrands.includes(brand.toLowerCase())
}

/**
 * Get the position of a brand in the title (word-based, 0-indexed)
 * Returns -1 if brand is not found
 * Example: "BIODERMA atoderm cream" -> "atoderm" is at position 1
 */
export function getBrandPosition(title: string, brand: string): number {
    const normalizedTitle = normalizeText(title)
    const normalizedBrand = normalizeText(brand)
    const words = normalizedTitle.split(/\s+/)
    
    // Check single-word match first
    const singleWordIndex = words.indexOf(normalizedBrand)
    if (singleWordIndex !== -1) {
        return singleWordIndex
    }
    
    // Check multi-word brand match
    const brandWords = normalizedBrand.split(/\s+/)
    for (let i = 0; i <= words.length - brandWords.length; i++) {
        const slice = words.slice(i, i + brandWords.length).join(" ")
        if (slice === normalizedBrand) {
            return i
        }
    }
    
    return -1
}

/**
 * Validate brand position according to business rules
 * - Some brands MUST be at the beginning (position 0)
 * - Some brands can be at beginning OR 2nd word (position 0 or 1)
 * - All other brands can be anywhere
 */
export function validateBrandPosition(brand: string, position: number): boolean {
    if (position === -1) {
        return false
    }
    
    const normalizedBrand = normalizeText(brand)
    
    // Brands that MUST be at the beginning (position 0 only)
    const frontOnlyBrands = ["rich", "rff", "flex", "ultra", "gum", "beauty", "orto", "free", "112", "kin", "happy"]
    if (frontOnlyBrands.includes(normalizedBrand)) {
        return position === 0
    }
    
    // Brands that can be at front OR 2nd word (position 0 or 1)
    const flexiblePositionBrands = ["heel", "contour", "nero", "rsv"]
    if (flexiblePositionBrands.includes(normalizedBrand)) {
        return position === 0 || position === 1
    }
    
    // All other brands can be at any position
    return true
}

export function checkBrandIsSeparateTerm(input: string, brand: string): boolean {
    // Special case: HAPPY must be matched capitalized (case-sensitive)
    if (brand.toLowerCase() === "happy") {
        const escapedBrand = "HAPPY".replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        const caseSensitiveMatch = new RegExp(`\\b${escapedBrand}\\b`).test(input)
        return caseSensitiveMatch
    }
    
    // Normalize both input and brand for consistent matching (handles diacritics)
    const normalizedInput = normalizeText(input)
    const normalizedBrand = normalizeText(brand)
    
    // Escape any special characters in the brand name for use in a regular expression
    const escapedBrand = normalizedBrand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

    // Check if the brand is at the beginning or end of the string
    const atBeginningOrEnd = new RegExp(
        `^(?:${escapedBrand}\\s|.*\\s${escapedBrand}\\s.*|.*\\s${escapedBrand})$`,
        "i"
    ).test(normalizedInput)

    // Check if the brand is a separate term in the string
    const separateTerm = new RegExp(`\\b${escapedBrand}\\b`, "i").test(normalizedInput)

    // The brand should be at the beginning, end, or a separate term
    return atBeginningOrEnd || separateTerm
}

export async function assignBrandIfKnown(countryCode: countryCodes, source: sources, job?: Job) {
    const context = { scope: "assignBrandIfKnown" } as ContextType

    const brandsMapping = await getBrandsMapping()
    const canonicalMapping = buildCanonicalBrandMapping(brandsMapping)

    const versionKey = "assignBrandIfKnown"
    let products = await getPharmacyItems(countryCode, source, versionKey, false)
    let counter = 0
    for (let product of products) {
        counter++

        if (product.m_id) {
            // Already exists in the mapping table, probably no need to update
            continue
        }

        let matchedBrands = []
        for (const brandKey in brandsMapping) {
            const relatedBrands = brandsMapping[brandKey]
            for (const brand of relatedBrands) {
                if (matchedBrands.includes(brand)) {
                    continue
                }
                // Skip blacklisted brands (BIO, NEB)
                if (isBlacklisted(brand)) {
                    continue
                }
                const isBrandMatch = checkBrandIsSeparateTerm(product.title, brand)
                if (isBrandMatch) {
                    // Validate brand position (some brands must be at beginning)
                    const position = getBrandPosition(product.title, brand)
                    if (validateBrandPosition(brand, position)) {
                        matchedBrands.push(brand)
                    }
                }
            }
        }
        console.log(`${product.title} -> ${_.uniq(matchedBrands)}`)
        const sourceId = product.source_id
        const meta = { matchedBrands }
        
        // Prioritize brands by position (earliest in title wins)
        let bestBrand = null
        if (matchedBrands.length > 0) {
            const brandsWithPositions = matchedBrands.map(b => ({
                brand: b,
                position: getBrandPosition(product.title, b)
            }))
            // Sort by position (ascending) and pick the first
            brandsWithPositions.sort((a, b) => a.position - b.position)
            bestBrand = brandsWithPositions[0].brand
        }
        
        // Map to canonical brand for consistency
        const brand = bestBrand ? (canonicalMapping.get(bestBrand) || bestBrand) : null

        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)

        // Then brand is inserted into product mapping table
    }
}
