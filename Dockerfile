# ==============================================================
# CemLab QC - Multi-stage Dockerfile
# Optimized for VPS: 1GB RAM / 1 CPU / 25GB Storage
# ==============================================================

# --- Stage 1: Build ---
FROM node:20-alpine AS build

WORKDIR /app

# Prevent Out of Memory error during Vite build on 1GB VPS
ENV NODE_OPTIONS="--max-old-space-size=768 --max-semi-space-size=64"

# Copy package files first (leverages Docker cache)
COPY package.json package-lock.json ./

# Install dependencies
RUN npm ci --no-audit --no-fund

# Copy source code
COPY . .

# Build for production (Vite inlines VITE_* env vars at build time)
# Use single-threaded build to reduce memory usage
RUN node --max-old-space-size=768 ./node_modules/.bin/vite build

# --- Stage 2: Production (Nginx) ---
FROM nginx:stable-alpine AS production

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom nginx config
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf

# Copy built static files from build stage
COPY --from=build /app/dist /usr/share/nginx/html

# Expose port
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://localhost/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
