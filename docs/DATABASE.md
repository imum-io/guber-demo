# Database Indexes for Production

## Recommended Indexes

These indexes should be created in production for optimal performance when using a real RDBMS instead of JSON files.

### pharmacy_items table

```sql
-- For efficiently filtering unassigned items (most common query)
CREATE INDEX idx_items_unassigned 
ON pharmacy_items(source, country_code, assigned_brand_id) 
WHERE assigned_brand_id IS NULL;

-- For lookups by assigned brand
CREATE INDEX idx_items_brand 
ON pharmacy_items(assigned_brand_id);

-- For tracking processing status
CREATE INDEX idx_items_processed 
ON pharmacy_items(processed_at) 
WHERE processed_at IS NOT NULL;
```

### brands table

```sql
-- For brand name lookups (case-insensitive)
CREATE INDEX idx_brands_name_lower 
ON brands(LOWER(name));

-- For canonical brand resolution
CREATE INDEX idx_brands_canonical 
ON brands(canonical_brand_id);

-- For normalized text matching
CREATE INDEX idx_brands_normalized 
ON brands(normalized_name);
```

### brand_connections table

```sql
-- For traversing brand relationships (bidirectional)
CREATE INDEX idx_connections_brand1 
ON brand_connections(brand_id_1);

CREATE INDEX idx_connections_brand2 
ON brand_connections(brand_id_2);
```

## Optional Performance Indexes

### Full-text search (database-specific)

**PostgreSQL:**
```sql
-- GIN index for fast text token matching
CREATE INDEX idx_items_title_gin 
ON pharmacy_items USING GIN(to_tsvector('english', title));

-- For array operations on brand tokens
CREATE INDEX idx_brands_tokens 
ON brands USING GIN(string_to_array(LOWER(name), ' '));
```

**MySQL:**
```sql
-- Full-text index for title search
CREATE FULLTEXT INDEX idx_items_title_fulltext 
ON pharmacy_items(title);
```

## Performance Expectations

With these indexes in place:
- Fetching unassigned items: ~10-50ms for batches of 1,000
- Brand lookups: ~1-5ms per query
- Bulk updates: ~50-100ms for batches of 1,000
- Total processing: ~3-5 seconds for 46,000 items

## Maintenance

```sql
-- Refresh statistics after bulk operations (PostgreSQL)
ANALYZE pharmacy_items;
ANALYZE brands;

-- Rebuild indexes if fragmented (MySQL)
OPTIMIZE TABLE pharmacy_items;
```


