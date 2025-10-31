# Task Completion Details: Brand Deduplication and Mapping

This document outlines the implementation details for the brand deduplication and mapping task, as implemented in `src/common/brands.ts`.

## 1. Core Logic in `assignBrandIfKnown`

The primary logic resides within the `assignBrandIfKnown` function. The process is as follows:
1.  A series of validation rules are applied during brand matching.
2.  Matched brands are resolved to their canonical form.
3.  The results are saved to `products_with_brands.json` and the canonical brand groups are saved to `final_brands_mapping.json`.

## 2. Handling of Edge Cases and Validations

The task specified several validation rules which have been implemented as follows:

### Normalization (e.g., `Babē = Babe`)

Character normalization is handled inside the `checkBrandIsSeparateTerm` function. It uses `normalize("NFD").replace(/[̀-ͯ]/g, "")` to strip diacritics from both the product title and the brand before matching, unless case-sensitive matching is required.


### Ignored Brands

A list of brands to ignore (`BIO`, `NEB`) is defined in the `ignoredBrands` constant. During the matching process, these brands are skipped.

```typescript
const ignoredBrands = ["BIO", "NEB"];

// Inside assignBrandIfKnown:
if (ignoredBrands.includes(upperCaseBrand)) {
    continue;
}
```

### Positional Brand Matching

Special positional rules are handled by `frontOnlyBrands` and `frontOrSecondBrands` arrays.

-   **Front-only brands**: (`RICH`, `RFF`, etc.) are matched only if they appear at the beginning of the product title.
-   **Front-or-second-word brands**: (`heel`, `contour`, etc.) are matched if they are the first or second word.

This logic is implemented in `checkBrandIsSeparateTerm` by modifying the regular expression based on options passed from `assignBrandIfKnown`.


### Prioritizing Matches at the Beginning

When multiple brands are matched in a single product title, the one that appears earliest is prioritized. This is achieved by recording the `index` of each match and sorting the matches based on this index.

### Case-Sensitive Matching

Brands like `HAPPY` that require case-sensitive matching are defined in the `caseSensitiveBrands` array. The `checkBrandIsSeparateTerm` function will perform a case-sensitive comparison for these brands.


## 3. Canonical Brand Assignment

To ensure a single brand is assigned for a group of related brands (e.g., "zimpli kids" and "baff-bombz"), a canonical mapping system is used.

