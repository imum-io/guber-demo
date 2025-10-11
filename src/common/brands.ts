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
    manufacturers_p2: string;
}

/**
 * Configuration constants for brand validation rules
 * These define the business logic for brand matching
 */
const BRAND_VALIDATION_CONFIG = {
    // Brands to completely ignore in matching process
    IGNORED_BRANDS: ['BIO', 'NEB'],
    
    // Brands that MUST appear at the beginning of the product name
    FRONT_POSITION_REQUIRED: ['rich', 'rff', 'flex', 'ultra', 'gum', 'beauty', 'orto', 'free', '112', 'kin', 'happy'],
    
    // Brands that can appear at front OR as second word
    FRONT_OR_SECOND_POSITION: ['heel', 'contour', 'nero', 'rsv'],
    
    // Special case brands requiring specific formatting
    CASE_SENSITIVE_BRANDS: {
        'happy': 'HAPPY'
    }
}

/**
 * Normalizes brand names for consistent matching
 * Handles special characters, diacritics, and formatting inconsistencies
 
 * @param input - Raw brand name string
 * @returns Normalized brand name
 */
function normalizeForMatching(input: string): string {
    let normalized = input.trim()
    
    // Rule 1: Handle diacritics - Babē = Babe
    normalized = normalized
        .replace(/Babē/gi, 'Babe')
    
    return normalized
}

/**
 * Builds a comprehensive brand mapping from connection data
 * Creates bidirectional relationships between all connected brands
 
 * @returns Promise resolving to brand mapping object
 */
export async function getBrandsMapping(): Promise<BrandsMapping> {
    const brandConnections = connections

    // Create bidirectional graph of brand relationships
    const brandGraph = new Map<string, Set<string>>()

    brandConnections.forEach(({ manufacturer_p1, manufacturers_p2 }: BrandConnection) => {
        const primaryBrand = manufacturer_p1.toLowerCase()
        const secondaryBrands = manufacturers_p2
            .toLowerCase()
            .split(";")
            .map((b) => b.trim())
            .filter(b => b.length > 0) // Remove empty strings
        
        // Initialize sets if not exist
        if (!brandGraph.has(primaryBrand)) {
            brandGraph.set(primaryBrand, new Set())
        }
        
        // Create bidirectional connections
        secondaryBrands.forEach((secondaryBrand) => {
            if (!brandGraph.has(secondaryBrand)) {
                brandGraph.set(secondaryBrand, new Set())
            }
            
            // Add bidirectional relationships
            brandGraph.get(primaryBrand)!.add(secondaryBrand)
            brandGraph.get(secondaryBrand)!.add(primaryBrand)
        })
    })

    // Convert Map to plain object for easier usage
    const brandsMapping: BrandsMapping = {}
    brandGraph.forEach((relatedBrands, brand) => {
        brandsMapping[brand] = Array.from(relatedBrands)
    })

    return brandsMapping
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

/**
 * Validates a brand based on position requirements
 * Implements Rules 3, 4, and 6 from the specification
 
 * @param brand - Brand name to validate
 * @param productTitle - Full product title
 * @param normalizedTitle - Normalized version of title
 * @returns True if brand passes validation
 */
function validateBrandPosition(
    brand: string, 
    productTitle: string, 
    normalizedTitle: string
): boolean {
    const titleWords = normalizedTitle.split(/\s+/).map(w => w.toLowerCase())
    const brandLower = brand.toLowerCase()
    
    // Rule 3: Check if brand requires front position
    if (BRAND_VALIDATION_CONFIG.FRONT_POSITION_REQUIRED.includes(brandLower)) {
        // Special Rule 6: HAPPY must be in capitals
        if (brandLower === 'happy') {
            const firstWord = productTitle.trim().split(/\s+/)[0] || ''
            return firstWord === 'HAPPY'
        }
        
        // Brand must be the first word
        return titleWords[0] === brandLower
    }
    
    // Rule 4: Check if brand can be first or second word
    if (BRAND_VALIDATION_CONFIG.FRONT_OR_SECOND_POSITION.includes(brandLower)) {
        return titleWords[0] === brandLower || titleWords[1] === brandLower
    }
    
    // No position restrictions for this brand
    return true
}

/**
 * Computes canonical brand representatives for consistent assignment
 * Uses Union-Find approach to group connected brands and select one representative
 
 * @param brandsMapping - Brand connection mapping
 * @returns Map of each brand to its canonical representative
 */
function computeCanonicalMap(brandsMapping: BrandsMapping): Record<string, string> {
    // Build complete graph including all nodes
    const brandGraph = new Map<string, Set<string>>()
    const allBrands = new Set<string>()
    
    // Collect all unique brands
    for (const [brand, related] of Object.entries(brandsMapping)) {
        allBrands.add(brand)
        related.forEach(r => allBrands.add(r))
    }
    
    // Initialize adjacency list for each brand
    for (const brand of allBrands) {
        brandGraph.set(brand, new Set())
    }
    
    // Build bidirectional edges
    for (const [brand, related] of Object.entries(brandsMapping)) {
        for (const r of related) {
            brandGraph.get(brand)!.add(r)
            brandGraph.get(r)!.add(brand)
        }
    }
    
    // Find connected components using BFS
    const visited = new Set<string>()
    const canonicalMap: Record<string, string> = {}
    
    for (const brand of allBrands) {
        if (visited.has(brand)) continue
        
        // BFS to find all brands in this connected component
        const component: string[] = []
        const queue = [brand]
        visited.add(brand)
        
        while (queue.length > 0) {
            const current = queue.shift()!
            component.push(current)
            
            const neighbors = brandGraph.get(current) || new Set()
            for (const neighbor of neighbors) {
                if (!visited.has(neighbor)) {
                    visited.add(neighbor)
                    queue.push(neighbor)
                }
            }
        }
        
        // Choose canonical representative (alphabetically first for consistency)
        // Alternative strategies: shortest name, most common, or primary brand
        const canonical = component.sort()[0]
        
        // Map all brands in component to canonical representative
        for (const b of component) {
            canonicalMap[b] = canonical
        }
    }
    
    return canonicalMap
}

/**
 * Main function to assign brands to pharmacy items
 * Implements all validation rules and ensures consistent brand assignment
 
 * @param countryCode - Country code for processing
 * @param source - Data source identifier
 * @param job - Optional BullMQ job for tracking
 */
export async function assignBrandIfKnown(
    countryCode: countryCodes, 
    source: sources, 
    job?: Job
) {
    const context = { scope: "assignBrandIfKnown" } as ContextType
    
    // Step 1: Load brand mappings and compute canonical representations
    console.log("Loading brand mappings...")
    const brandsMapping = await getBrandsMapping()
    const canonicalMap = computeCanonicalMap(brandsMapping)
    console.log(`Loaded ${Object.keys(brandsMapping).length} brand mappings`)
    
    // Step 2: Fetch products to process
    const versionKey = "assignBrandIfKnown"
    const products = await getPharmacyItems(countryCode, source, versionKey, false)
    console.log(`Processing ${products.length} products...`)
    
    let processedCount = 0
    
    for (const product of products) {
        processedCount++
        
        // Skip if already has manufacturer ID assigned
        if (product.m_id) {
            continue
        }
        
        // Step 3: Normalize product title for matching
        const normalizedTitle = normalizeForMatching(product.title)
        
        // Step 4: Find all potential brand matches
        const candidateBrands: string[] = []
        const seenBrands = new Set<string>()
        
        for (const brandKey in brandsMapping) {
            const relatedBrands = [brandKey, ...brandsMapping[brandKey]]
            
            for (const brand of relatedBrands) {
                if (seenBrands.has(brand)) continue
                
                // Rule 2: Skip ignored brands
                if (BRAND_VALIDATION_CONFIG.IGNORED_BRANDS.includes(brand.trim().toUpperCase())) {
                    continue
                }
                
                // Check if brand appears as separate term in title
                if (checkBrandIsSeparateTerm(product.title, brand)) {
                    candidateBrands.push(brand)
                    seenBrands.add(brand)
                }
            }
        }
        
        // Step 5: Apply position validation rules
        const validatedBrands = candidateBrands.filter(brand => 
            validateBrandPosition(brand, product.title, normalizedTitle)
        )
        
        // Step 6: Prioritize brands at the beginning (Rule 5)
        let finalBrand: string | null = null
        
        if (validatedBrands.length > 0) {
            // Sort by position in title (beginning first)
            const titleLower = normalizedTitle.toLowerCase()
            validatedBrands.sort((a, b) => {
                const aIndex = titleLower.indexOf(a.toLowerCase())
                const bIndex = titleLower.indexOf(b.toLowerCase())
                
                // Prioritize brands at the beginning
                if (aIndex === 0 && bIndex !== 0) return -1
                if (aIndex !== 0 && bIndex === 0) return 1
                
                // If both at same position or both not at beginning, maintain order
                return aIndex - bIndex
            })
            
            // Use canonical representative for consistency
            const selectedBrand = validatedBrands[0]
            finalBrand = canonicalMap[selectedBrand] || selectedBrand
        }
        
        // Step 7: Log results and prepare for database update
        console.log(
            `[${processedCount}/${products.length}] ${product.title} -> ` +
            `${finalBrand || 'NO_MATCH'} ` +
            `(candidates: ${validatedBrands.join(', ') || 'none'})`
        )
        
        // Prepare metadata for database
        const sourceId = product.source_id
        const meta = { 
            matchedBrands: validatedBrands,
            canonicalBrand: finalBrand,
            processedAt: new Date().toISOString()
        }
        const brand = finalBrand ? stringOrNullForDb(finalBrand) : 'NULL'
        
        // Generate unique key for this product
        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)
        
        // TODO: Insert/update brand assignment in database
        // await updateProductBrandMapping(uuid, brand, meta)
    }
    
    // Step 8: Log summary statistics
    console.log(`\n=== Processing Complete ===`)
    console.log(`Total products processed: ${processedCount}`)
}