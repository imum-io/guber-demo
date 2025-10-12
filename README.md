# Guber Demo - Brand Deduplication System

> **Interview Assignment**: Brand assignment and deduplication for pharmacy products

## Overview

This system solves the brand deduplication problem where 15,000+ brand entries need to be consistently assigned to pharmacy products. It implements intelligent brand matching with custom validation rules and ensures connected brand groups always resolve to the same canonical brand.

## Problem Statement

**Challenge**: Products with brands from the same connected group (e.g., "baff-bombz" and "zimpli kids") were being assigned inconsistently.

**Solution**: Implemented Union-Find algorithm + 6 validation rules to ensure:
- ✅ Consistent canonical brand mapping across connected groups
- ✅ Character normalization (Babē = Babe)
- ✅ Blacklist filtering (BIO, NEB)
- ✅ Position-aware brand matching
- ✅ Case-sensitive matching (HAPPY must be capitalized)
- ✅ Priority-based selection (earliest match wins)

## Quick Start

### Option 1: Run with Docker 🐳

```bash
# Build and start
cd orchestrate
docker-compose up --build

# View logs
docker-compose logs -f app

# Stop
docker-compose down
```

### Option 2: Run Locally

```bash
# Install dependencies
yarn install

# Run brand assignment
yarn start
```

## Project Structure

```
guber-demo/
├── src/
│   └── common/
│       └── brands.ts              # Core brand assignment logic
├── docs/
│   ├── IMPLEMENTATION_NOTES.md    # Technical deep-dive
│   ├── PR_DESCRIPTION.md          # Pull request template
│   ├── DATABASE.md                # Production DB setup
│   ├── README.md                  # Documentation index
│   └── *.json                     # Test data files
├── orchestrate/
│   ├── Dockerfile                 # Container definition
│   ├── compose.yml                # Docker Compose config
│   └── app.env.example            # Environment variables
├── package.json
└── README.md                      # This file
```

## Key Features

### 1. Canonical Brand Mapping ⭐
**Problem**: Connected brands assigned inconsistently  
**Solution**: Union-Find algorithm ensures all brands in a group → same canonical

```typescript
"baff-bombz" → canonical: "baff-bombz"
"zimpli kids" → canonical: "baff-bombz"  ✅ Consistent!
```

### 2. Text Normalization
Handles diacritics and special characters:
```typescript
"Babē" === "Babe"  ✅
```

### 3. Smart Validation Rules
- **Blacklist**: Skip BIO, NEB (generic terms)
- **Position rules**: RICH must be at beginning, heel can be position 0 or 1
- **Case sensitivity**: HAPPY must be UPPERCASE
- **Priority**: Earliest position wins when multiple matches

### 4. Performance Optimized
- Processing: ~0.1ms per product
- Total time: ~5 seconds for 46,000 products
- Memory: ~80 MB

## Implementation Details

### Algorithm Flow
```
1. Load brand mappings (cached)
2. Compute canonical mappings (Union-Find)
3. For each product:
   a. Find matching brands (validation pipeline)
   b. Sort by position (earliest first)
   c. Map to canonical brand
   d. Store result
```

### Validation Pipeline (Fail-Fast)
```
Brand → Blacklist? → Text Match? → Position Valid? → Case OK? → Canonical → Selected
         ❌ Skip      ❌ Skip        ❌ Skip          ❌ Skip      ✅ Use      ✅ Done
```

## Documentation

📚 **Detailed docs in `docs/` folder:**
- [`IMPLEMENTATION_NOTES.md`](docs/IMPLEMENTATION_NOTES.md) - Architecture, algorithms, trade-offs
- [`PR_DESCRIPTION.md`](docs/PR_DESCRIPTION.md) - Pull request template
- [`DATABASE.md`](docs/DATABASE.md) - Production database setup
- [`README.md`](docs/README.md) - Documentation index

## Environment Configuration

Copy and configure:
```bash
cp orchestrate/app.env.example orchestrate/app.env
```

Key variables:
- `DB_ON=false` - Use JSON files (default)
- `DB_ON=true` - Connect to real database (production)
- `NODE_ENV=development` - Development mode

## Data Sources

### Development (Current)
JSON files in `docs/`:
- `brandConnections.json` - Brand relationships (1,884 entries)
- `brandsMapping.json` - Bidirectional mappings (61,446 entries)
- `pharmacyItems.json` - Test products (46,516 items)

### Production (Future)
MySQL database with BullMQ job queue (see `DATABASE.md`)

## Testing

```bash
# Run the brand assignment
yarn start

# Expected output:
# Product titles with matched brands
# Example: "BIODERMA Sensibio cream" -> ["bioderma"]
```

## Docker Details

### Services
- **app**: Node.js application with TypeScript
- Mounts: Source code + JSON files (read-only)
- Hot reload: Enabled in development mode

### Commands
```bash
# Build only
docker-compose build

# Restart
docker-compose restart

# Shell access
docker-compose exec app sh

# View resource usage
docker stats guber-app

# Complete cleanup
docker-compose down -v --rmi all
```

## Production Considerations

When `DB_ON=true`:
- Connect to MySQL database
- Use BullMQ for job queuing
- Enable Redis caching
- Process in batches of 1,000
- See `docs/DATABASE.md` for indexes and schema

## Performance

| Metric | Value |
|--------|-------|
| Per product | ~0.1ms |
| Total (46k) | ~5 seconds |
| Memory usage | ~80 MB |
| Throughput | ~10k products/sec |

## Technologies

- **Runtime**: Node.js 18 (Alpine)
- **Language**: TypeScript
- **Dependencies**: 
  - `bullmq` - Job queue
  - `mysql2` - Database
  - `lodash` - Utilities
  - `ts-node` - TypeScript execution

## Git Workflow

```bash
# Current branch
git branch  # enhnced-guber-demo

# View commits
git log --oneline

# Push to fork
git push origin enhnced-guber-demo
```

## Contributing

This is an interview assignment. For questions:
- Review `docs/IMPLEMENTATION_NOTES.md`
- Check `docs/PR_DESCRIPTION.md`
- Contact: Mr. Evaldas (Imum)

## License

Interview assignment - not for public distribution

---

**Author**: Naimul Hassan  
**Company**: Imum  
**Assignment**: Brand Deduplication  
**Status**: ✅ Complete
