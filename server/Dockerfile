# Backend API Dockerfile
# Multi-stage build for smaller image

# ── Stage 1: Build ──
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production && cp -R node_modules /prod_modules
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
RUN npx tsc

# ── Stage 2: Production ──
FROM node:22-alpine
WORKDIR /app

# Copy only production dependencies and compiled code
COPY --from=builder /prod_modules ./node_modules
COPY --from=builder /app/dist ./dist

# Non-root user for security
RUN addgroup -g 1001 -S appgroup && \
    adduser -S appuser -u 1001 -G appgroup
USER appuser

EXPOSE 3001

CMD ["node", "dist/index.js"]
