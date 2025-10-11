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

interface BrandConnection {
  manufacturer_p1: string;
  manufacturers_p2: string; // or string[] if it's a list
}

function normalizeForMatching(input: string): string {
    let brand = input.trim()

    // Rule 1: Babē = Babe
    brand = brand.replace(/Babē/gi, 'Babe');

    return brand
}

export async function getBrandsMapping(): Promise<BrandsMapping> {
    const brandConnections = connections

    // Create a map to track brand relationships
    const brandMap = new Map<string, Set<string>>()

    brandConnections.forEach(({ manufacturer_p1, manufacturers_p2}: BrandConnection) => {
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

async function getPharmacyItems(countryCode: countryCodes, source: sources, versionKey: string, mustExist = true) {
    const finalProducts = items

    return finalProducts
}

export function checkBrandIsSeparateTerm(input: string, brand: string): boolean {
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

function computeCanonicalMap(brandsMapping: BrandsMapping): Record<string, string> {

    // Build canonical mapping from brandsMapping (which is adjacency list)
    const brandGraph = new Map<string, Set<string>>()
    const allNodes = new Set<string>()

    for (const [brand, related] of Object.entries(brandsMapping)) {
        allNodes.add(brand)
        for (const r of related) {
            allNodes.add(r)
        }
    }

    for (const brand of allNodes) {
        brandGraph.set(brand, new Set())
    }

    for (const [brand, related] of Object.entries(brandsMapping)) {
        for (const r of related) {
            brandGraph.get(brand)!.add(r)
            brandGraph.get(r)!.add(brand)
        }
    }

    const visited = new Set<string>()
    const canonicalMap: Record<string, string> = {}

    for (const brand of allNodes) {
        if (visited.has(brand)) continue
        const component: string[] = []
        const queue = [brand]
        visited.add(brand)
        while (queue.length) {
            const cur = queue.shift()!
            component.push(cur)
            const neighbors = brandGraph.get(cur) || new Set()
            for (const nb of neighbors) {
                if (!visited.has(nb)) {
                    visited.add(nb)
                    queue.push(nb)
                }
            }
        }
        const canonical = component.sort()[0] // consistent choice
        for (const b of component) {
            canonicalMap[b] = canonical
        }
    }
    return canonicalMap
}

export async function assignBrandIfKnown(countryCode: countryCodes, source: sources, job?: Job) {
    const context = { scope: "assignBrandIfKnown" } as ContextType

    const brandsMapping = await getBrandsMapping()
    const canonicalMap = computeCanonicalMap(brandsMapping)

    const versionKey = "assignBrandIfKnown"
    let products = await getPharmacyItems(countryCode, source, versionKey, false)
    let counter = 0
    for (let product of products) {
        counter++

        if (product.m_id) {
            // Already exists in the mapping table, probably no need to update
            continue
        }

        let matchedBrands: string[] = [];
        const normalizedTitle = normalizeForMatching(product.title)
        const matchedBrandSet = new Set<string>();

        // Collect all candidate brands that match
        for (const brandKey in brandsMapping) {
            const relatedBrands = brandsMapping[brandKey]
            for (const brand of relatedBrands) {
                if (matchedBrandSet.has(brand)) continue

                // Rule 2: ignore BIO, NEB
                if (['BIO', 'NEB'].includes(brand.trim().toUpperCase())) {
                    continue
                }

                const isBrandMatch = checkBrandIsSeparateTerm(product.title, brand)
                if (isBrandMatch) {
                    matchedBrands.push(brand)
                    matchedBrandSet.add(brand)
                }
            }
        }

        // Rules 3, 4, 6: Apply position-based validation rules
        const prefixWords = ['RICH', 'RFF', 'flex', 'ultra', 'gum', 'beauty', 'orto', 'free', '112', 'kin', 'happy']
        const secondPosWords = ['heel', 'contour', 'nero', 'rsv']

        matchedBrands = matchedBrands.filter(brand => {
            const titleWords = normalizedTitle.split(/\s+/).map(w => w.toLowerCase())
            const brandLower = brand.toLowerCase()

            // Rule 3: prefix words must be first
            if (prefixWords.map(w => w.toLowerCase()).includes(brandLower)) {
                if (brandLower === 'happy') {
                    const firstWord = product.title.trim().split(/\s+/)[0] || ''
                    if (firstWord !== 'HAPPY') {
                        return false
                    }
                }
                return titleWords[0] === brandLower
            }

            // Rule 4: if brand is in secondPosWords, must be in pos 0 or 1
            if (secondPosWords.map(w => w.toLowerCase()).includes(brandLower)) {
                return titleWords[0] === brandLower || titleWords[1] === brandLower
            }

            return true
        })

        // Rule 5: prioritize matches that appear at the beginning of the title
        if (matchedBrands.length > 1) {
            const titleLower = normalizedTitle.toLowerCase()
            matchedBrands.sort((a, b) => {
                const aStarts = titleLower.startsWith(a.toLowerCase())
                const bStarts = titleLower.startsWith(b.toLowerCase())
                if (aStarts && !bStarts) return -1
                if (!aStarts && bStarts) return 1
                return 0 // keep original order if tie
            })
        }

        // Resolve to canonical brand using canonicalMap
        let finalBrand: string | null = null
        if (matchedBrands.length > 0) {
            const firstMatch = matchedBrands[0]
            // Use canonical representative if available
            finalBrand = canonicalMap[firstMatch] || firstMatch
        }

        // console.log(`${product.title} -> ${_.uniq(matchedBrands)}`)
        console.log(`${product.title} -> ${finalBrand} (candidates: ${_.uniq(matchedBrands).join(', ')})`);
        
        const sourceId = product.source_id
        const meta = { matchedBrands }
        const brand = finalBrand ? stringOrNullForDb(finalBrand) : 'NULL'

        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)

        // Then brand is inserted into product mapping table
    }
}
