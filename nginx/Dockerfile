FROM nginx:alpine

# Install certbot and additional tools
RUN apk add --no-cache \
    certbot \
    certbot-nginx \
    openssl

# Create log directory
RUN mkdir -p /var/log/nginx

# Copy main NGINX configuration
COPY nginx.conf /etc/nginx/nginx.conf

# Copy domain-specific configurations
COPY conf.d/ /etc/nginx/conf.d/

# Create self-signed certificates for initial start (will be replaced by Let's Encrypt)
RUN mkdir -p /etc/letsencrypt/live/api.wapsell.com \
    && mkdir -p /etc/letsencrypt/live/wapsell.com \
    && mkdir -p /etc/letsencrypt/live/admin.wapsell.com

# Certificates and private keys must be supplied at runtime through the
# /etc/letsencrypt volume. Never bake private key material into image layers.

# Expose ports
EXPOSE 80 443

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://localhost/health || exit 1

# Run NGINX in foreground
CMD ["nginx", "-g", "daemon off;"]
