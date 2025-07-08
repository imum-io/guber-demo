# Brand Assignment and Data Processing Solution

## 1. Project Overview

This project implements a robust brand assignment and data processing solution designed to accurately identify and categorize product brands from various data sources. The core functionality involves intelligently matching product titles against a predefined set of brand rules and relationships, ensuring data consistency and quality for downstream applications.

### 1.1 Data Source

The JSON data files are downloaded and stored under `src/data` directory. So the paths are below:
* `src/data/brandConnections.json`
* `src/data/brandsMapping.json`
* `src/data/pharmacyItems.json`


## 2. Key Accomplishments & Features

This solution successfully addresses all primary requirements of the assignment, incorporating advanced logic for accurate brand identification and data normalization.

### 2.1 Core Brand Assignment Logic

The `assignBrandIfKnown` function is the central point for processing product data and assigning the most appropriate brand. This function meticulously applies a set of validation rules and prioritization logic to ensure precise brand identification.

### 2.2 Validation Rules (Task 1: Rules 1-6)

All six specific validation rules from the assignment were carefully implemented:

* **Rule 1: Babē = Babe:** Handled through the method `normalizeBrandName` that can be found at the bottom of utils.ts, ensuring case-insensitivity and character normalization (e.g., 'Babē' and 'Babe' are consistently treated as 'babe').
* **Rule 2: Ignore BIO, NEB:** Implemented `ignoredBrands` list (`bio`, `neb`) which explicitly prevents these terms from being assigned as brands, regardless of their presence in product titles.
* **Rule 3: Front Brands (RICH, RFF, etc. must be at the beginning):** Brands like 'rich', 'rff', 'flex', 'ultra', 'gum', 'beauty', 'orto', 'free', '112', 'kin', and 'happy' are identified as `frontBrands`. The `checkBrandIsSeparateTerm` logic ensures these are only considered a match if they appear at the very beginning of the product title.
* **Rule 4: Front or Second Word Brands (heel, contour, etc.):** Brands like 'heel', 'contour', 'nero', and 'rsv' are identified as `frontOrSecondWordBrands`. The matching logic allows these to be considered a match if they appear at the beginning or as the second word in the product title.
* **Rule 5: Prioritization of Matched Brands:** When multiple brands are matched for a single product, a clear prioritization strategy is applied:
    1.  `'beginning'` matches (highest priority)
    2.  `'second_word'` matches
    3.  `'end'` matches
    4.  General matches (`'none'`)
    This ensures the most relevant brand is always selected.
* **Rule 6: "HAPPY" matched capitalized:** A dedicated, case-sensitive check for the string "HAPPY" (all caps) has been implemented within `checkBrandIsSeparateTerm`. This ensures that "HAPPY" is specifically recognized when capitalized, while other brands continue to be matched in a case-insensitive manner (after normalization).

* **OUTPUT:** Run `npm start`:
    -  Wait for a few seconds until 4233 products finish processing
    -  Keep scrolling up and see how the validation rules are being applied. For example, check the following product info:
       *Processing product: "BABÉ apsauginė veido emulsija Healthy Aging+ SPF50, 40ml" (Source ID: pmm0247086lt) ---*
       *Prioritized brand for "BABÉ apsauginė veido emulsija Healthy Aging+ SPF50, 40ml" is "babe" (Original Matched: babe, Match Type: beginning)*
       *Product Meta Data: {"assigned_brand":["babe"]}*

### 2.3 Canonical Brand Mapping (Task 2: BFS Approach)

A crucial aspect of this solution is the **canonicalization of related brands**. This ensures that even if multiple names for the same brand group exist in the input data (e.g., "baff-bombz" and "zimpli kids"), only *one* consistent, designated canonical brand is ever assigned to a product.
* **OUTPUT:** Run `npm start`:
    -  Wait for a few seconds until the products finish processing
    -  Scroll up on top of the execution and you'll see like this:
       *Improved Output by Cannonical Brands Mapping from the getBrandsMapping() method:*
        *'baff-bombz': [ 'baff-bombz' ]*
        *'zimpli kids': [ 'baff-bombz' ]*
        *'babe': [ 'babe' ]*
        *'gum': [ 'g-u-m' ]*
        *'heel': [ 'chelidonium-homaccord' ]*
        *'labo': [ 'bio' ]*


#### Technical Approach:

1.  **Graph Construction:** The `brandConnections.json` data is used to build an undirected graph (`brandMap`) where each brand is a node and a connection indicates a relationship between two brand names.
2.  **Connected Components (BFS):** A graph traversal algorithm (effectively a Breadth-First Search) is employed to identify all "connected components" within this graph. Each component represents a group of related brand names.
3.  **Canonical Selection:** For each connected component, a single canonical brand is deterministically chosen (e.g., the alphabetically first brand within the component).
4.  **Canonical Mapping:** A `brandToCanonical` map is generated, linking every brand name (both canonical and its aliases) back to its designated canonical form.

#### Implementation Details:

* This logic is primarily found within the `getBrandsMapping()` and `getBrandToCanonicalMapping()` functions in `common/brands.ts`.
* The `assignBrandIfKnown` function then uses this `brandToCanonical` map to ensure that the `finalBrand` assigned to a product, and stored in its `meta.matched_brands`, is always the single, consistent canonical brand from the identified group.

## 3. How to Run and Verify the Code

To verify the functionality and observe the improvements:

1.  **Clone the repository:**
    ```bash
    git clone <my-fork-repo-link-in-mail>
    cd <repo-name>
    ```
2.  **Install dependencies:**
    ```bash
    npm install
    # or
    yarn install
    ```
3.  **Run the test script:**
    The `main.ts` file contains a `runTest` function that calls `assignBrandIfKnown` with sample data.
    ```bash
    npm start # Or compile and run using ts-node/nodemon if configured
    ```
    You should observe console logs demonstrating the brand assignment, including the prioritization logic and the final canonical brand assigned to each product. The `console.log` statements for "Prioritized brand for..." and "Product Meta Data:" will show the canonical brands. Be informed that some `console.log` statements are disabled so save the execution time

## 4. Potential Improvements & Cleaner Implementation

While the current solution effectively meets all requirements, here are some areas for potential future enhancements and further refactoring:

* **Dynamic Rule Configuration:** The current brand rules (e.g., `frontBrands`, `ignoredBrands`) are hardcoded. These could be moved to a configurable source (e.g., JSON file, database) to allow for easier updates without code changes.
* **Performance for Large Datasets:** For extremely large product datasets, optimizing the `matchedBrands` loop in `assignBrandIfKnown` could offer performance benefits.
* **Comprehensive Unit Testing:** While tested functionally, a comprehensive suite of unit tests for `checkBrandIsSeparateTerm`, `getBrandsMapping`, and edge cases in `assignBrandIfKnown` would further enhance robustness.
* **Error Handling and Logging:** Expand logging detail for debugging and integrate more detailed error handling mechanisms.
* **Clearer `checkBrandIsSeparateTerm` Structure:** The `checkBrandIsSeparateTerm` function could potentially be refactored into smaller, more specialized functions for each rule type (beginning, second word, end, happy), to improve readability and maintainability, though its current form is functional.
* **Type Safety for `meta` Object:** Currently, `meta` is `string | object`. Refining this to a more specific type (e.g., `MetaDataType`) would provide better type safety and clarity.
