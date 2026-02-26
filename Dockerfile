# Frontend Dockerfile
# Multi-stage: build React SPA then serve with Nginx

# ── Stage 1: Build ──
FROM node:22-alpine AS builder
WORKDIR /app

# Prevent Out of Memory error during Vite build
ENV NODE_OPTIONS="--max_old_space_size=1536"

# Build args for Vite env
ARG VITE_API_PROVIDER=rest
ARG VITE_API_BASE_URL=/api

# Install deps
COPY package*.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# ── Stage 2: Serve with Nginx ──
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html

# Nginx config will be mounted via docker-compose volume
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
