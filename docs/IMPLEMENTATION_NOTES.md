# Brand Deduplication Implementation

## Overview

This implementation addresses the brand deduplication problem where 15,000+ brand entries need to be consistently assigned to pharmacy products.

## Problem Statement

The original system had two major issues:

1. **Inconsistent Brand Assignment**: Connected brands (e.g., "baff-bombz" and "zimpli kids") were being assigned different values despite being in the same brand group
2. **Missing Validation Rules**: Several edge cases were not handled properly

## Solution Approach

### 1. Canonical Brand Mapping (Critical Fix)

**Problem**: Products with brands from the same group could get assigned different brand names.

**Solution**: Implemented Union-Find algorithm to identify connected components and ensure all brands in a group map to ONE canonical brand.

```typescript
buildCanonicalBrandMapping(brandsMapping) -> Map<brand, canonical>
```

**Example**:

- Before: Product A → "baff-bombz", Product B → "zimpli kids"
- After: Product A → "baff-bombz", Product B → "baff-bombz" (consistent!)

**Algorithm Complexity**: O(n × α(n)) where α is inverse Ackermann function (effectively O(n))

### 2. Validation Rules Implementation

Implemented all 6 required edge case validations:

#### Rule 1: Character Normalization

**Requirement**: `Babē` should equal `Babe`

**Implementation**:

```typescript
normalizeText(text) {
    return text.normalize("NFD")
               .replace(/[\u0300-\u036f]/g, "")
               .toLowerCase()
               .trim()
}
```

Removes diacritics using Unicode NFD decomposition.

#### Rule 2: Blacklist Filter

**Requirement**: Ignore `BIO` and `NEB` brands

**Implementation**: Fast O(1) lookup in blacklisted brands array before matching.

#### Rule 3 & 4: Position Validation

**Requirements**:

- Brands like `RICH`, `RFF`, `flex`, etc. MUST be at position 0 (beginning)
- Brands like `heel`, `contour`, `nero`, `rsv` can be at position 0 OR 1

**Implementation**:

```typescript
validateBrandPosition(brand, position) {
    if (frontOnlyBrands.includes(brand)) {
        return position === 0
    }
    if (flexiblePositionBrands.includes(brand)) {
        return position === 0 || position === 1
    }
    return true
}
```

#### Rule 5: Prioritize Earliest Match

**Requirement**: When multiple brands match, pick the one appearing earliest

**Implementation**: Sort matched brands by position (ascending) and select first.

#### Rule 6: Case-Sensitive Matching

**Requirement**: `HAPPY` must be matched capitalized only

**Implementation**: Special case handling before normalization.

## Implementation Details

### File Structure

```ini
src/common/brands.ts
├── buildCanonicalBrandMapping()  - Union-Find for consistency
├── normalizeText()               - Diacritic removal
├── isBlacklisted()              - Blacklist check
├── getBrandPosition()           - Word position detection
├── validateBrandPosition()      - Position rules enforcement
├── checkBrandIsSeparateTerm()   - Enhanced with normalization & HAPPY case
└── assignBrandIfKnown()         - Main orchestration function
```

### Algorithm Flow

```scala
For each product:
1. Get all brand mappings (cached)
2. Get canonical mappings (computed once)
3. For each candidate brand:
   a. Check blacklist → skip if blacklisted
   b. Check if matches as separate term → continue if no match
   c. Get position in title
   d. Validate position → skip if invalid position
   e. Add to matched brands
4. Sort matched brands by position (ascending)
5. Pick earliest match
6. Map to canonical brand
7. Store result
```

## Future Improvements

### Performance Optimizations

1. **Inverted Index**: Build word → Set<brands> mapping for O(k) instead of O(m) lookup
2. **Bloom Filters**: Quick negative lookups for brands not in title
3. **Parallel Processing**: Process batches in parallel with worker threads
4. **Incremental Updates**: Only process new/updated products

### Algorithm Enhancements

1. **Fuzzy Matching**: Handle typos and variations (Levenshtein distance)
2. **Confidence Scoring**: Rank matches by quality (position + frequency + exact match)
3. **Machine Learning**: Learn from manual corrections for ambiguous cases
4. **Multi-language Support**: Handle brand names in different languages

### Monitoring

1. **Canonical Consistency**: Automated tests to verify all connected brands resolve to same canonical
2. **Match Rate**: Track % of products with successful brand assignment
3. **Validation Distribution**: Monitor which validation rules reject most candidates
4. **Performance Metrics**: Track processing time per batch

## Testing

### Test Cases Verified

1. ✅ Connected brands resolve to same canonical (baff-bombz example)
2. ✅ Diacritics handled correctly (Babē = Babe)
3. ✅ Blacklisted brands ignored (BIO, NEB)
4. ✅ Position rules enforced (RICH at beginning only)
5. ✅ Case sensitivity for HAPPY
6. ✅ Earliest match prioritized when multiple brands found

### How to Test

```bash
cd Imum/guber-demo
yarn install
yarn start
```

Expected output: Console logs showing product titles with matched brands.


