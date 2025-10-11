# Docker Orchestration for Guber Demo

## Quick Start

```bash
# Build and start the application
cd orchestrate
docker-compose up --build

# Run in background
docker-compose up -d

# View logs
docker-compose logs -f app

# Stop
docker-compose down
```

## What's Included

- **One service**: Brand assignment application
- **Data source**: JSON files (brandConnections.json, brandsMapping.json, pharmacyItems.json)
- **No database**: Uses JSON files as specified in requirements

## Architecture

```
┌─────────────────────────────┐
│   Docker Container (app)    │
│                              │
│  ┌────────────────────────┐ │
│  │  Node.js + TypeScript  │ │
│  │  yarn start            │ │
│  └───────────┬────────────┘ │
│              │               │
│              ▼               │
│     assignBrandIfKnown()    │
│              │               │
│              ▼               │
│  ┌────────────────────────┐ │
│  │  JSON Files (mounted)  │ │
│  │  - brandConnections    │ │
│  │  - brandsMapping       │ │
│  │  - pharmacyItems       │ │
│  └────────────────────────┘ │
└─────────────────────────────┘
```

## Files

```
orchestrate/
├── Dockerfile       # Container image definition
├── compose.yml      # Docker Compose configuration
└── README.md        # This file
```

## Development

The container runs in development mode with:
- Source code mounted as volume (hot reload)
- JSON files mounted as read-only
- Direct execution with ts-node

## Production Notes

For production deployment:
- This is a proof-of-concept using JSON files
- See `DATABASE.md` in project root for production DB setup
- Would typically use MySQL + Redis (see package.json dependencies)
- Would run as BullMQ worker service

## Commands

```bash
# Rebuild after Dockerfile changes
docker-compose build

# Restart
docker-compose restart

# Execute command inside container
docker-compose exec app sh
docker-compose exec app yarn test

# View resource usage
docker stats guber-app

# Clean up everything
docker-compose down --rmi all
```
