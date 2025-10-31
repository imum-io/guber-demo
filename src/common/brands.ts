import { Job } from "bullmq"
import { countryCodes, dbServers, EngineType } from "../config/enums"
import { ContextType } from "../libs/logger"
import { jsonOrStringForDb, jsonOrStringToJson, stringOrNullForDb, stringToHash } from "../utils"
import _ from "lodash"
import { sources } from "../sites/sources"
import items from "./../../pharmacyItems.json"
import connections from "./../../brandConnections.json"

const ignoredBrands = ["BIO", "NEB"];
const frontOnlyBrands = ["RICH", "RFF", "flex", "ultra", "gum", "orto", "free", "112", "kin", "happy"];
const frontOrSecondBrands = ["heel", "contour", "nero", "rsv"];
const caseSensitiveBrands = ["HAPPY"];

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

async function getPharmacyItems(countryCode: countryCodes, source: sources, versionKey: string, mustExist = true) {
    const finalProducts = items

    return finalProducts
}

export function checkBrandIsSeparateTerm(input: string, brand: string, options: { frontOnly?: boolean; frontOrSecond?: boolean; caseSensitive?: boolean } = {}): boolean {
    // // Escape any special characters in the brand name for use in a regular expression
    // const escapedBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

    // // Check if the brand is at the beginning or end of the string
    // const atBeginningOrEnd = new RegExp(
    //     `^(?:${escapedBrand}\\s|.*\\s${escapedBrand}\\s.*|.*\\s${escapedBrand})$`,
    //     "i"
    // ).test(input)

    // // Check if the brand is a separate term in the string
    // const separateTerm = new RegExp(`\\b${escapedBrand}\\b`, "i").test(input)

    // // The brand should be at the beginning, end, or a separate term
    // return atBeginningOrEnd || separateTerm



    const normalizedInput = options.caseSensitive ? input : input.normalize("NFD").replace(/[̀-ͯ]/g, "");
    const normalizedBrand = options.caseSensitive ? brand : brand.normalize("NFD").replace(/[̀-ͯ]/g, "");

    const escapedBrand = normalizedBrand.replace(/[.*+?^${}()|[\\]/g, "\\$& ");

    let pattern = `\\b${escapedBrand}\\b`;
    let flags = options.caseSensitive ? "" : "i";

    if (options.frontOnly) {
        pattern = `^${pattern}`;
    } else if (options.frontOrSecond) {
        // This regex looks for the brand at the start of the string, or as the second word.
        pattern = `^(\\w+\\s)?${pattern}`;
    }

    const regex = new RegExp(pattern, flags);
    return regex.test(normalizedInput);

}

function createCanonicalMapping(brandsMapping: BrandsMapping): Record<string, string> {
    const canonicalMapping: Record<string, string> = {};
    const visited = new Set<string>();

    for (const brand in brandsMapping) {
        if (visited.has(brand)) {
            continue;
        }

        const group = new Set<string>([brand])
        const stack = [brand]
        visited.add(brand)

        while (stack.length > 0) {
            const current = stack.pop()!
            const neighbors = brandsMapping[current] || []
            for (const neighbor of neighbors) {
                if (!visited.has(neighbor)) {
                    visited.add(neighbor)
                    group.add(neighbor)
                    stack.push(neighbor)
                }
            }
        }
        
        const sortedGroup = Array.from(group).sort();
        const canonicalBrand = sortedGroup[0];
        for (const b of sortedGroup) {
            canonicalMapping[b] = canonicalBrand;
        }
    }
    return canonicalMapping;
}

function createGroupedCanonicalMapping(canonicalMapping: Record<string, string>): Record<string, string[]> {
    const groupedMapping: Record<string, string[]> = {};
    for (const brand in canonicalMapping) {
        const canonical = canonicalMapping[brand];
        if (!groupedMapping[canonical]) {
            groupedMapping[canonical] = [];
        }
        groupedMapping[canonical].push(brand);
    }
    for (const canonical in groupedMapping) {
        groupedMapping[canonical].sort();
    }
    return groupedMapping;
}

export async function assignBrandIfKnown(countryCode: countryCodes, source: sources, job?: Job) {
    const context = { scope: "assignBrandIfKnown" } as ContextType

    const brandsMapping = await getBrandsMapping()
    const canonicalMapping = createCanonicalMapping(brandsMapping);

    const versionKey = "assignBrandIfKnown"
    let products = await getPharmacyItems(countryCode, source, versionKey, false)
    let counter = 0
    const productMatches: Record<string, string[]> = {};

    for (let product of products) {
        counter++

        if (product.m_id) {
            // Already exists in the mapping table, probably no need to update
            continue
        }

        let matchedBrands: { brand: string, index: number }[] = [];
        const allBrandsFromMapping = _.uniq(_.flatten(Object.values(brandsMapping)).concat(Object.keys(brandsMapping)));
        for (const brand of allBrandsFromMapping) {
            const upperCaseBrand = brand.toUpperCase();
            if (ignoredBrands.includes(upperCaseBrand)) {
                continue;
            }

            const isBrandMatch = checkBrandIsSeparateTerm(product.title, brand, {
                frontOnly: frontOnlyBrands.includes(upperCaseBrand),
                frontOrSecond: frontOrSecondBrands.includes(upperCaseBrand),
                caseSensitive: caseSensitiveBrands.includes(brand),
            });

            if (isBrandMatch) {
                const index = product.title.toLowerCase().indexOf(brand.toLowerCase());
                if (!matchedBrands.some(mb => mb.brand === brand)) {
                    matchedBrands.push({ brand, index });
                }
            }
        }
        if (matchedBrands.length > 1) {
            matchedBrands.sort((a, b) => a.index - b.index);
        }

        const finalMatchedBrands = matchedBrands.map(mb => mb.brand);
        const canonicalBrands = _.uniq(finalMatchedBrands.map(b => canonicalMapping[b]).filter(b => b));
        productMatches[product.title]=canonicalBrands; 

        console.log(`${product.title} -> ${canonicalBrands}`)
        const sourceId = product.source_id
        const meta = { matchedBrands: canonicalBrands }
        const brandToAssign = canonicalBrands.length ? canonicalBrands[0] : null
        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)

        // Then brand is inserted into product mapping table
    }

    const fs = require('fs');
    fs.writeFileSync('products_with_brands.json', JSON.stringify(productMatches, null, 4));
    const groupedCanonicalMapping = createGroupedCanonicalMapping(canonicalMapping)
    fs.writeFileSync('final_brands_mapping.json', JSON.stringify(groupedCanonicalMapping, null, 4));
}
