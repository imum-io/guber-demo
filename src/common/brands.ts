import { Job } from "bullmq"
import { countryCodes, dbServers, EngineType } from "../config/enums"
import { ContextType } from "../libs/logger"
import { jsonOrStringForDb, jsonOrStringToJson, stringOrNullForDb, stringToHash } from "../utils"
import _ from "lodash"
import { sources } from "../sites/sources"
import items from "./../../pharmacyItems.json"
import connections from "./../../brandConnections.json"
import mapping from "./../../brandsMapping.json"
import { brandsToRemove, firstWord, secondWord } from "../config/variables"

type BrandsMapping = {
    [key: string]: string[]
}

function brandMatchesPosition(productNameParts: string[], brand: string): boolean {
  const brandLower = brand.toLowerCase()

  if (brandsToRemove.has(brandLower)) {
    return false
  }

  if (brand.toUpperCase() === "HAPPY" && !productNameParts.includes("HAPPY")) {
    return false
  }

  if (firstWord.has(brandLower)) {
    return productNameParts[0]?.toLowerCase() === brandLower
  }

  if (secondWord.has(brandLower)) {
    return (
      productNameParts[0]?.toLowerCase() === brandLower ||
      productNameParts[1]?.toLowerCase() === brandLower
    )
  }

  return productNameParts.some(word => word.toLowerCase() === brandLower)
}

export function matchBrandNameInTitle(title: string, brands: string[]): string[] {
  const normalizedTitle = title.trim().replace(/[^\w\s]/g, " ")
  const productNameParts = normalizedTitle.split(/\s+/)

  const matchedBrands: { brand: string; atBeginning: boolean }[] = []

  for (let i = 0; i < brands.length; i++) {
    const originalBrand = brands[i]
    const normalizedBrand = brands[i]

    if (!brandMatchesPosition(productNameParts, originalBrand)) continue

    const atBeginning = productNameParts[0]?.toLowerCase() === normalizedBrand
    matchedBrands.push({ brand: originalBrand, atBeginning })
  }

  matchedBrands.sort((a, b) =>
    a.atBeginning === b.atBeginning ? 0 : a.atBeginning ? -1 : 1
  )

  return [...new Set(matchedBrands.map(m => m.brand))]
}


export function getCanonicalBrand(brand: string): string {
  const lower = brand.toLowerCase()
  return mapping[lower] || brand
}

async function getPharmacyItems(
  countryCode: countryCodes,
  source: sources,
  versionKey: string,
  mustExist = true
) {
  return items
}

export async function assignBrandIfKnown(countryCode: countryCodes, source: sources, job?: Job) {
    const context = { scope: "assignBrandIfKnown" } as ContextType

    const brandsMapping = mapping as BrandsMapping;
    const versionKey = "assignBrandIfKnown"
    let products = await getPharmacyItems(countryCode, source, versionKey, false)
    for (let product of products) {
        if (product.m_id) {
            // Already exists in the mapping table, probably no need to update
            continue
        }
      const allBrands = Object.keys(brandsMapping)
      product.title = product.title.toLowerCase().replace("babē", "babe");
      let matchedBrands = matchBrandNameInTitle(product.title, allBrands)

      if (matchedBrands.length === 0) continue

      const canonicalBrand = getCanonicalBrand(matchedBrands[0])
        console.log(`${product.title} -> ${_.uniq(matchedBrands)}`)
        const sourceId = product.source_id || product.sourceId
        if (!sourceId) continue

        const key = `${source}_${countryCode}_${sourceId}`
        const uuid = stringToHash(key)

        // Then brand is inserted into product mapping table
    }
}
