# ==============================================================
# CemLab QC - Production Dockerfile (Pre-built)
# Strategy: Build locally, deploy only static files to Nginx
# Compatible with VPS: 1GB RAM / 1 CPU / 25GB Storage
# ==============================================================

FROM nginx:stable-alpine

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom nginx config
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf

# Copy pre-built static files (run `npm run build` locally first)
COPY dist/ /usr/share/nginx/html

# Expose port
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://localhost/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
