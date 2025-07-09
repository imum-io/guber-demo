import { countryCodes, dbServers, EngineType } from "../config/enums"
import _ from "lodash"
import { sources } from "../sites/sources"
import { isEdgeCaseBrandMatch } from "./brandValidation"
const itemsUrl = "https://storage.googleapis.com/guber-public/brands-task-files/pharmacyItems.json";
const connectionsUrl = "https://storage.googleapis.com/guber-public/brands-task-files/brandConnections.json";
const mappingsUrl = "https://storage.googleapis.com/guber-public/brands-task-files/brandsMapping.json";


let items: any[] = [];
async function fetchItems() {
    const response = await fetch(itemsUrl);
    if (!response.ok) {
        throw new Error(`Failed to fetch items from ${itemsUrl}`);
    }
    items = await response.json();
}
(async () => {
    await fetchItems();
})();

let connections: Record<string, string[]> = {};

async function fetchConnections() {
    const response = await fetch(connectionsUrl);
    if (!response.ok) {
        throw new Error(`Failed to fetch connections from ${connectionsUrl}`);
    }
    connections = await response.json();
}
(async () => {
    await fetchConnections();
})();

let mappings: any = {};

// type BrandsMapping = {
//     [key: string]: string[]
// }

async function fetchMappings() {
    const response = await fetch(mappingsUrl);
    if (!response.ok) {
        throw new Error(`Failed to fetch mappings from ${mappingsUrl}`);
    }
    mappings = await response.json();
}
(async () => {
    await fetchMappings();
})();

export type BrandsMapping = Record<string, string[]>;

export async function getBrandsMapping(): Promise<BrandsMapping & {
    __canonical__: Record<string, string>;
  }> {
    const flatMapRaw: BrandsMapping = mappings as BrandsMapping;
    const flatMap: BrandsMapping = { ...flatMapRaw }; // shallow copy
  
    /* ---------- canonical map generation ---------- */
    const canonical: Record<string, string> = {};
    const visited = new Set<string>();
  
    const graph: Record<string, string[]> = connections;
  
    for (const brand of Object.keys(graph)) {
      if (visited.has(brand)) continue;
  
      // BFS over the connection graph
      const queue = [brand];
      const component: Set<string> = new Set();
  
      while (queue.length) {
        const current = queue.pop()!;
        if (component.has(current)) continue;
        component.add(current);
        visited.add(current);
        (graph[current] || []).forEach((n) => queue.push(n));
      }
  
      const canonicalName = [...component].sort()[0]; // lexicographically smallest
      component.forEach((b) => (canonical[b] = canonicalName));
    }
  
    // Attach helper map (non-enumerable keeps JSON stringify unaffected)
    Object.defineProperty(flatMap, "__canonical__", {
      value: canonical,
      enumerable: false,
      writable: false,
    });
  
    return flatMap as BrandsMapping & { __canonical__: Record<string, string> };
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

export async function assignBrandIfKnown(lt: countryCodes, APO: sources, product: {
    title: string
}) {
    const brandsMapping = await getBrandsMapping();
    const canonical = brandsMapping.__canonical__;
  
    let matched: string[] = [];
  
    for (const brand of Object.keys(brandsMapping)) {
      if (isEdgeCaseBrandMatch(product.title, brand)) {
        matched.push(canonical[brand] || brand); // resolve to canonical
      }
    }
  
    // De-duplicate and prioritise the earliest occurrence
    matched = _.uniq(matched).sort(
      (a, b) =>
        product.title.toLowerCase().indexOf(a.toLowerCase()) -
        product.title.toLowerCase().indexOf(b.toLowerCase()),
    );
  
    /* Guarantee only one brand in a connected group */
    const chosenBrand = matched[0] ?? null;
  
    return chosenBrand;
  }
