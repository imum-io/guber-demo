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

type CanonicalBrandMapping = {
    [brand: string]: string // maps any brand variant to its canonical representative
}

/**
 * Union-Find (Disjoint Set) data structure for brand deduplication
 * This helps identify all connected brand groups and assign a single canonical brand to each group
 */
class UnionFind {
    private parent: Map<string, string>
    private rank: Map<string, number>

    constructor() {
        this.parent = new Map()
        this.rank = new Map()
    }

    find(x: string): string {
        if (!this.parent.has(x)) {
            this.parent.set(x, x)
            this.rank.set(x, 0)
        }

        if (this.parent.get(x) !== x) {
            // Path compression
            this.parent.set(x, this.find(this.parent.get(x)!))
        }

        return this.parent.get(x)!
    }

    union(x: string, y: string): void {
        const rootX = this.find(x)
        const rootY = this.find(y)

        if (rootX === rootY) return

        // Union by rank
        const rankX = this.rank.get(rootX) || 0
        const rankY = this.rank.get(rootY) || 0

        if (rankX < rankY) {
            this.parent.set(rootX, rootY)
        } else if (rankX > rankY) {
            this.parent.set(rootY, rootX)
        } else {
            this.parent.set(rootY, rootX)
            this.rank.set(rootX, rankX + 1)
        }
    }

    getGroups(): Map<string, Set<string>> {
        const groups = new Map<string, Set<string>>()

        for (const [node] of this.parent) {
            const root = this.find(node)
            if (!groups.has(root)) {
                groups.set(root, new Set())
            }
            groups.get(root)!.add(node)
        }

        return groups
    }
}

/**
 * Create canonical brand mapping using Union-Find algorithm
 * This ensures all brands in a connected group resolve to the same canonical brand
 * 
 * Strategy: Choose the shortest brand name as canonical (often the most generic/root brand)
 * Tie-breaker: alphabetically first
 */
function createCanonicalMapping(brandConnections: any[]): CanonicalBrandMapping {
    const uf = new UnionFind()

    // Build the union-find structure
    brandConnections.forEach(({ manufacturer_p1, manufacturers_p2 }) => {
        const brand1 = manufacturer_p1.toLowerCase().trim()
        const brands2 = manufacturers_p2.toLowerCase()
        const brand2Array = brands2.split(";").map((b) => b.trim())

        brand2Array.forEach((brand2) => {
            uf.union(brand1, brand2)
        })
    })

    // Get all groups and select canonical brand for each
    const groups = uf.getGroups()
    const canonicalMapping: CanonicalBrandMapping = {}

    groups.forEach((brandSet, _root) => {
        // Convert to array and choose canonical brand
        const brands = Array.from(brandSet)
        
        // Strategy: shortest name, then alphabetically first
        const canonical = brands.reduce((best, current) => {
            if (current.length < best.length) return current
            if (current.length === best.length && current < best) return current
            return best
        })

        // Map all brands in group to canonical
        brands.forEach((brand) => {
            canonicalMapping[brand] = canonical
        })
    })

    return canonicalMapping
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
 * Get canonical brand mapping - ensures brand groups always resolve to same representative
 */
export async function getCanonicalBrandMapping(): Promise<CanonicalBrandMapping> {
    return createCanonicalMapping(connections)
}

async function getPharmacyItems(countryCode: countryCodes, source: sources, versionKey: string, mustExist = true) {
    const finalProducts = items

    return finalProducts
}

/**
 * Brand names that should be ignored when they appear standalone
 * These are too generic and cause false matches
 */
const IGNORED_BRANDS = new Set(["bio", "neb"])

/**
 * Brands that must appear at the beginning of the title to be considered valid
 */
const MUST_BE_AT_FRONT = new Set([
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
])

/**
 * Brands that must appear at the beginning or as the second word
 */
const FRONT_OR_SECOND_WORD = new Set(["heel", "contour", "nero", "rsv"])

/**
 * Brands that require case-sensitive matching
 */
const CASE_SENSITIVE_BRANDS = new Set(["happy"]) // HAPPY must be uppercase

/**
 * Special brand normalizations (e.g., accented characters)
 * Maps from variant to normalized form
 */
const BRAND_NORMALIZATIONS: { [key: string]: string } = {
    "babē": "babe",
}

/**
 * Normalize brand name for comparison
 */
function normalizeBrand(brand: string): string {
    const lower = brand.toLowerCase()
    return BRAND_NORMALIZATIONS[lower] || lower
}

/**
 * Check if a brand appears at the beginning of the title
 */
function isBrandAtFront(title: string, brand: string): boolean {
    const escapedBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const regex = new RegExp(`^${escapedBrand}\\b`, "i")
    return regex.test(title)
}

/**
 * Check if a brand appears as the first or second word
 */
function isBrandAtFrontOrSecond(title: string, brand: string): boolean {
    const words = title.split(/\s+/)
    if (words.length < 1) return false

    const normalizedBrand = brand.toLowerCase()
    const firstWord = words[0]?.toLowerCase()
    const secondWord = words[1]?.toLowerCase()

    return firstWord === normalizedBrand || secondWord === normalizedBrand
}

/**
 * Validate brand match based on special rules
 * Returns true if the brand match is valid, false if it should be ignored
 */
function validateBrandMatch(title: string, brand: string): boolean {
    const normalizedBrand = normalizeBrand(brand)

    // Rule 1: Ignore certain generic brands
    if (IGNORED_BRANDS.has(normalizedBrand)) {
        return false
    }

    // Rule 2: Check case-sensitive brands
    if (CASE_SENSITIVE_BRANDS.has(normalizedBrand)) {
        // For HAPPY, it must appear in uppercase
        if (!title.includes(brand.toUpperCase())) {
            return false
        }
    }

    // Rule 3: Brands that must be at the front
    if (MUST_BE_AT_FRONT.has(normalizedBrand)) {
        if (!isBrandAtFront(title, brand)) {
            return false
        }
    }

    // Rule 4: Brands that must be at front or second position
    if (FRONT_OR_SECOND_WORD.has(normalizedBrand)) {
        if (!isBrandAtFrontOrSecond(title, brand)) {
            return false
        }
    }

    return true
}

export function checkBrandIsSeparateTerm(input: string, brand: string): boolean {
    // First check if this brand match should be validated according to special rules
    if (!validateBrandMatch(input, brand)) {
        return false
    }

    // Escape any special characters in the brand name for use in a regular expression
    const escapedBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

    // Check if the brand is at the beginning or end of the string
    const atBeginningOrEnd = new RegExp(
        `^(?:${escapedBrand}\\s|.*\\s${escapedBrand}\\s.*|.*\\s${escapedBrand})$`,
        "i"
    ).test(input)

    // Check if the brand is a separate term in the string
    const separateTerm = new RegExp(`\\b${escapedBrand}\\b`, "i").test(input)

    // The brand should be at the beginning, end, or a separate term
    return atBeginningOrEnd || separateTerm
}

/**
 * Score a brand match based on position in title
 * Higher score = better match
 * Prioritizes matches at the beginning of the title
 */
function scoreBrandMatch(title: string, brand: string): number {
    const lowerTitle = title.toLowerCase()
    const lowerBrand = brand.toLowerCase()

    const index = lowerTitle.indexOf(lowerBrand)
    if (index === -1) return 0

    // Highest score for matches at the very beginning
    if (index === 0) return 1000

    // High score for matches in the first 20 characters
    if (index < 20) return 500 - index * 10

    // Lower score for matches later in the title
    return 100 - index
}

/**
 * Select the best brand from multiple matches
 * Priority: 
 * 1. Position in title (earlier is better)
 * 2. Shorter brand names (more specific)
 * 3. Alphabetically first (tie-breaker)
 */
function selectBestBrand(title: string, matchedBrands: string[]): string {
    if (matchedBrands.length === 0) return null
    if (matchedBrands.length === 1) return matchedBrands[0]

    // Score and sort matches
    const scoredBrands = matchedBrands.map((brand) => ({
        brand,
        score: scoreBrandMatch(title, brand),
        length: brand.length,
    }))

    scoredBrands.sort((a, b) => {
        // First: prioritize by position score (higher is better)
        if (a.score !== b.score) return b.score - a.score

        // Second: prefer shorter names (more generic/root brand)
        if (a.length !== b.length) return a.length - b.length

        // Third: alphabetically
        return a.brand.localeCompare(b.brand)
    })

    return scoredBrands[0].brand
}

/**
 * Main function to assign brands to products
 * Now with deduplication: all brands in a group resolve to the same canonical brand
 * 
 * TODO improvements:
 * - Consider using fuzzy matching for typos in product titles
 * - Machine learning model to learn from manual corrections
 * - Confidence scores for brand matches
 * - Handle multi-brand products (collaborations)
 */
export async function assignBrandIfKnown(countryCode: countryCodes, source: sources, job?: Job) {
    const context = { scope: "assignBrandIfKnown" } as ContextType

    const brandsMapping = await getBrandsMapping()
    const canonicalMapping = await getCanonicalBrandMapping()

    console.log(`Canonical brand groups: ${new Set(Object.values(canonicalMapping)).size}`)
    console.log(`Total brand variants: ${Object.keys(canonicalMapping).length}`)

    const versionKey = "assignBrandIfKnown"
    let products = await getPharmacyItems(countryCode, source, versionKey, false)
    let counter = 0
    let matchStats = {
        noMatch: 0,
        singleMatch: 0,
        multiMatch: 0,
        deduplicated: 0,
    }

    for (let product of products) {
        counter++

        if (product.m_id) {
            // Already exists in the mapping table, probably no need to update
            continue
        }

        let matchedBrands: string[] = []
        let matchedCanonicalBrands = new Set<string>()

        // Find all matching brands
        for (const brandKey in brandsMapping) {
            const relatedBrands = brandsMapping[brandKey]
            for (const brand of relatedBrands) {
                // Skip if we already matched this specific brand
                if (matchedBrands.includes(brand)) {
                    continue
                }

                const isBrandMatch = checkBrandIsSeparateTerm(product.title, brand)
                if (isBrandMatch) {
                    matchedBrands.push(brand)
                    // Track canonical form
                    const canonical = canonicalMapping[brand.toLowerCase()] || brand.toLowerCase()
                    matchedCanonicalBrands.add(canonical)
                }
            }
        }

        // Deduplicate: if multiple matched brands resolve to same canonical, use canonical
        const uniqueCanonicalBrands = Array.from(matchedCanonicalBrands)

        if (uniqueCanonicalBrands.length < matchedBrands.length) {
            matchStats.deduplicated++
        }

        // Select best brand from canonical brands
        const bestBrand = selectBestBrand(product.title, uniqueCanonicalBrands)

        // Update stats
        if (matchedBrands.length === 0) {
            matchStats.noMatch++
        } else if (uniqueCanonicalBrands.length === 1) {
            matchStats.singleMatch++
        } else {
            matchStats.multiMatch++
        }

        // Log for debugging
        if (matchedBrands.length > 0) {
            const dedupInfo =
                uniqueCanonicalBrands.length < matchedBrands.length
                    ? ` [DEDUPED: ${matchedBrands.length} -> ${uniqueCanonicalBrands.length}]`
                    : ""
            console.log(
                `${product.title} -> ${uniqueCanonicalBrands.join(", ")} (selected: ${bestBrand})${dedupInfo}`
            )
        }

        const sourceId = product.source_id
        const meta = {
            matchedBrands: uniqueCanonicalBrands,
            allMatchedVariants: matchedBrands,
            selectedBrand: bestBrand,
        }
        const brand = bestBrand

        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)

        // Then brand is inserted into product mapping table
    }

    // Print statistics
    console.log("\n=== Brand Assignment Statistics ===")
    console.log(`Total products processed: ${counter}`)
    console.log(`No brand match: ${matchStats.noMatch}`)
    console.log(`Single brand match: ${matchStats.singleMatch}`)
    console.log(`Multiple brands (after dedup): ${matchStats.multiMatch}`)
    console.log(`Deduplicated cases: ${matchStats.deduplicated}`)
    console.log("====================================\n")
}
