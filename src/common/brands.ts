import { Job } from "bullmq"
import { countryCodes } from "../config/enums"
import { ContextType } from "../libs/logger"
import { stringToHash, normalizeBrandName } from "../utils"
import _ from "lodash"
import { sources } from "../sites/sources"
import items from "../data/pharmacyItems.json"
import connections from "../data/brandConnections.json"

type BrandsMapping = {
    [key: string]: string[]
}

// Define possible match types for positional prioritization
// This will help in understanding where the brand is matched in the title
type MatchType = 'none' | 'beginning' | 'second_word' | 'end'

// Validation Rule 2: Brands to ignore
const ignoredBrands = [
    "bio", 
    "neb"
].map(normalizeBrandName)

// Validation Rule 3: Define brands which must be at the front
const frontBrands = [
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
    "happy"
].map(normalizeBrandName)

// Validation Rule 4: Define brands which should be either front or 2nd word
const frontOrSecondWordBrands = [
    "heel", 
    "contour", 
    "nero", 
    "rsv"
].map(normalizeBrandName)

export async function getBrandsMapping(): Promise<BrandsMapping> {

    const brandConnections = connections

    // Create a map to track brand relationships
    const brandMap = new Map<string, Set<string>>()

    brandConnections.forEach(({ manufacturer_p1, manufacturers_p2 }) => {

        const brand1 = normalizeBrandName(manufacturer_p1)
        const brands2 = normalizeBrandName(manufacturers_p2)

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
        }) // end forEach brand2Array
    }) // end forEach brandConnections

    // Use a Set to track visited brands
    const visited = new Set<string>()

    // Iterate through each brand in the map to find connected components
    const canonicalBrands: BrandsMapping = {}
    const brandToCanonical: { [key: string]: string } = {}
    
    for (const brand of brandMap.keys()) {
        if (!visited.has(brand)) {
            const commponent: string[] = []
            const queue: string[] = [brand]
            visited.add(brand)

            let head = 0
            while (head < queue.length) {
                const currentBrand = queue[head++]
                commponent.push(currentBrand)

                const neighbors = brandMap.get(currentBrand)
                if (neighbors) {
                    for (const neighbor of neighbors) {
                        if (!visited.has(neighbor)) {
                            visited.add(neighbor)
                            queue.push(neighbor)
                        }
                    } // end forEach neighbor
                } // end if neighbors
            } // end while

            commponent.sort() // Sort the component to have a consistent canonical brand
            const chosenCanonical = commponent[0] // Use the first brand as the canonical brand

            for (const member of commponent) {
                canonicalBrands[member] = [chosenCanonical]
                brandToCanonical[member] = chosenCanonical // Map each brand to its canonical form
            }

        } // end if !visited.has(brand)
    } //end for brandMap.keys()

    console.log("Improved Output by Cannonical Brands Mapping from the getBrandsMapping() method:");
    console.log("  'baff-bombz':", canonicalBrands[normalizeBrandName('baff-bombz')]);
    console.log("  'zimpli kids':", canonicalBrands[normalizeBrandName('zimpli kids')]);
    console.log("  'babe':", canonicalBrands[normalizeBrandName('babe')]);
    console.log("  'gum':", canonicalBrands[normalizeBrandName('gum')]);
    console.log("  'heel':", canonicalBrands[normalizeBrandName('heel')]);
    console.log("  'labo':", canonicalBrands[normalizeBrandName('labo')]);

    return canonicalBrands
}

async function getPharmacyItems(countryCode: countryCodes, source: sources, versionKey: string, mustExist = true) {
    const finalProducts = items

    return finalProducts
}

export function checkBrandIsSeparateTerm(title: string, brand: string): { isMatch: boolean, matchType: MatchType } {

    // Normalize the title and brand names to ensure consistent comparison
    const normalizedTitle = normalizeBrandName(title)
    const normalizedBrand = normalizeBrandName(brand)

    // Special handling for "HAPPY" (Rule 6)
    // If the original 'brand' (case-insensitive) is "happy"
    if (brand.toLowerCase() === "happy") {
       
        // Check for the exact capitalization of "HAPPY" in the original title
        if (title.includes("HAPPY")) {

            // Determine the match type based on the capitalization of "HAPPY"
            if (frontBrands.includes(normalizedBrand) && title.startsWith("HAPPY")) {
                return { isMatch: true, matchType: 'beginning' }
            }

            if (frontBrands.includes(normalizedBrand) && !title.startsWith("HAPPY")) {
                return { isMatch: false, matchType: 'none' }
            }

            // If "HAPPY" is not at the front, check if it's the second word or at the end
            if (!frontBrands.includes(normalizedBrand) || title.startsWith("HAPPY")) {
                
                if (title.startsWith("HAPPY")) {
                    return { isMatch: true, matchType: 'beginning' }
                }

                const words = title.split(' ')
                const happyIndex = words.indexOf("HAPPY")
                if (happyIndex === -1) {
                    return { isMatch: true, matchType: 'second_word' }
                }

                if (title.endsWith("HAPPY")) {
                    return { isMatch: true, matchType: 'end' }
                }

                // If found capitalized but not at specific positions, treat as general match
                return { isMatch: true, matchType: 'none' }
            } // end if !frontBrands
        } // end if title.includes("HAPPY")
    } // end if brand.toLowerCase() === "happy" 
    
    // Ends Special handling for "HAPPY" (Rule 6)

    // Ignore specified brands if they are found (Rule 2)
    if (ignoredBrands.includes(normalizedBrand)) {
        return { isMatch: false, matchType: 'none' }
    }

    // Exact match at the beginning of the normalized title
    if (normalizedTitle.startsWith(normalizedBrand)) {

        // Check if the brand is at the beginning of the title (Rule 3)
        if (frontBrands.includes(normalizedBrand)) {
            return { isMatch: true, matchType: 'beginning' }
        }

        // Check if the brand is at the beginning or second word (Rule 4)
        if (frontOrSecondWordBrands.includes(normalizedBrand)) {
            return { isMatch: true, matchType: 'beginning' }
        }

        // If the brand is at the beginning but not in the special lists, treat as a general match
        return { isMatch: true, matchType: 'beginning' }
    } // end if normalizedTitle.startsWith(normalizedBrand)

    // Match as a second word in the title
    const secondWordRegex = new RegExp(`^\\S+\\s+${normalizedBrand}\\b`)
    if (secondWordRegex.test(normalizedTitle)) {

        // If in frontBrands, but not at the beginning, it's not a match
        if (frontBrands.includes(normalizedBrand)) {
            return { isMatch: false, matchType: 'none' }
        }

        // If in frontOrSecondWordBrands, treat as a second word match (Rule 4)
        if (frontOrSecondWordBrands.includes(normalizedBrand)) {
            return { isMatch: true, matchType: 'second_word' }
        }

        // If the brand is not in the special lists, treat as a general second word match
        return { isMatch: true, matchType: 'second_word' }
    } // end if secondWordRegex.test(normalizedTitle)

    // Match at the end of the title
    const endRegex = new RegExp(`${normalizedBrand}$`)
    if (endRegex.test(normalizedTitle)) {

        // If in frontBrands or frontOrSecondWordBrands, but not at beginning or second word, it's not a match
        if (frontBrands.includes(normalizedBrand) || frontOrSecondWordBrands.includes(normalizedBrand)) {
            return { isMatch: false, matchType: 'none' }
        }

        return { isMatch: true, matchType: 'end' }
    } // end if endRegex.test(normalizedTitle)

    // Check if the brand is found as a separate term in the title
    // This is to ensure that the brand is not part of another word (e.g., "SuperBrand" should not match "Brand")
    // We use a word boundary to ensure it's a separate term
    // Note: This is case-insensitive, so it will match "Brand", "brand", "BRAND", etc.
    const separateTerm = new RegExp(`\\b${normalizedBrand}\\b`, 'i')
    const isMatch = separateTerm.test(title)
    if (isMatch) {
        // If the brand is found as a separate term, treat it as a general match
        return { isMatch: true, matchType: 'none' }
    }

    return { isMatch: false, matchType: 'none' }
}

export async function assignBrandIfKnown(countryCode: countryCodes, source: sources, job?: Job) {

    const context = { scope: "assignBrandIfKnown" } as ContextType

    const brandsMapping = await getBrandsMapping()

    // Build a mapping of canonical brands to their related brands
    // This will help in quickly finding the canonical brand for any related brand
    const brandToCanonical = await getBrandToCanonicalMapping()

    console.log("Output from the assignBrandIfKnown() method:");

    const versionKey = "assignBrandIfKnown"
    let products = await getPharmacyItems(countryCode, source, versionKey, false)
    let counter = 0
    for (let product of products) {
        counter++

        if (product.m_id) {
            // Already exists in the mapping table, probably no need to update
            continue
        }

        let matchedBrands: { brand: string, matchType: MatchType }[] = []

        console.log(`\n--- Processing product: "${product.title}" (Source ID: ${product.source_id}) ---`)

        for (const brandKey in brandsMapping) {
            const relatedBrands = brandsMapping[brandKey]

            for (const brand of relatedBrands) {

                // Check if the brand is already matched in order to avoid duplicates
                if (matchedBrands.some(m => normalizeBrandName(m.brand) === normalizeBrandName(brand))) {
                    continue // Skip if already matched
                }

                const { isMatch, matchType } = checkBrandIsSeparateTerm(product.title, brand)

                if (isMatch) {
                    matchedBrands.push({ brand: brand, matchType: matchType })
                    //console.log(`  Matched brand "${brand}" with type "${matchType}" for product "${product.title}"`)
                } else {
                    //console.log(`  No match for brand "${brand}" in product "${product.title}"`)
                }
            }

        }

        // Sort matched brands by their match type priority
        matchedBrands.sort((a, b) => {
            const getPriority = (type: MatchType) => {
                switch (type) {
                    case 'beginning': return 1; // Highest priority
                    case 'second_word': return 2; // Medium priority
                    case 'end': return 3; // Lowest priority
                    default: return 4; // Should not happen, but safe fallback
                }
            }
            return getPriority(a.matchType) - getPriority(b.matchType)
        })

        let finalBrand: string | null = null

        if (matchedBrands.length > 0) {

            finalBrand = brandToCanonical[normalizeBrandName(matchedBrands[0].brand)] || matchedBrands[0].brand
            console.log(`Prioritized brand for "${product.title}" is "${finalBrand}" (Original Matched: ${matchedBrands[0].brand}, Match Type: ${matchedBrands[0].matchType})`)
        }

        const sourceId = product.source_id

        // Store matched brands in meta for later use
        const meta = { assigned_brand: _.uniq(matchedBrands.map(info => brandToCanonical[normalizeBrandName(info.brand)] || info.brand))}

        // Use the first matched brand as the primary brand
        const brand = finalBrand

        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)

        //console.log(`  Assigned Brand for the Product "${product.title}": "${brand || "None"}"`)
        //console.log(`Product UUID: ${uuid}`)
        console.log(`Product Meta Data: ${JSON.stringify(meta)}`)

        // Then brand is inserted into product mapping table
    } //end for products

    console.log(`\n--- Finished processing ${counter} products ---`)
}

async function getBrandToCanonicalMapping(): Promise<{ [key: string]: string }> {

    const brandConnections = connections
    const brandMap = new Map<string, Set<string>>()

    brandConnections.forEach(({ manufacturer_p1, manufacturers_p2 }) => {
        const brand1 = normalizeBrandName(manufacturer_p1)
        const brands2 = normalizeBrandName(manufacturers_p2)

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

    // Use a Set to track visited brands
    const visited = new Set<string>()
    const brandToCanonical: { [key: string]: string } = {}

    for (const brand of brandMap.keys()) {
        if (!visited.has(brand)) {
            const component: string[] = []
            const queue: string[] = [brand]
            visited.add(brand)

            let head = 0
            while (head < queue.length) {
                const currentBrand = queue[head++]
                component.push(currentBrand)

                const neighbors = brandMap.get(currentBrand)
                if (neighbors) {
                    for (const neighbor of neighbors) {
                        if (!visited.has(neighbor)) {
                            visited.add(neighbor)
                            queue.push(neighbor)
                        }
                    }
                }
            }

            component.sort() // Sort the component to have a consistent canonical brand
            const chosenCanonical = component[0] // Use the first brand as the canonical brand

            for (const member of component) {
                brandToCanonical[member] = chosenCanonical // Map each brand to its canonical form
            }
        }
    }

    return brandToCanonical
}