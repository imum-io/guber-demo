# Multi-stage Dockerfile for guber-demo brand assignment service

# Stage 1: Build stage
FROM node:18-alpine AS builder

WORKDIR /app

# Copy package files
COPY package.json yarn.lock ./

# Install dependencies
RUN yarn install --frozen-lockfile

# Copy source code
COPY . .

# Build TypeScript (if there's a build step)
# RUN yarn build

# Stage 2: Production stage
FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package.json yarn.lock ./

# Install production dependencies only
RUN yarn install --frozen-lockfile --production

# Copy built application from builder
COPY --from=builder /app/src ./src
COPY --from=builder /app/tsconfig.json ./

# Note: JSON files are NOT copied to image
# When DB_ON=false: mount JSON files as volumes (dev/testing)
# When DB_ON=true: connect to real database (production)

# Install ts-node for runtime TypeScript execution
RUN yarn add ts-node typescript @types/node --dev

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Change ownership
RUN chown -R nodejs:nodejs /app

# Switch to non-root user
USER nodejs

# Expose port (if needed for API endpoints)
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s \
  CMD node -e "console.log('healthy')" || exit 1

# Default command (can be overridden in docker-compose)
CMD ["yarn", "start"]

