# Frontend/edge image — builds Angular with Node and serves it with Caddy, which also
# terminates TLS and proxies the API and the OIDC provider (see docker/Caddyfile).
# Backend image is built by Jib: ./mvnw package -Dquarkus.container-image.build=true -pl server -am

# The build output is static JS/CSS, so build on the host platform even for an arm64
# image (no emulated npm build).
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY ui/src/main/webui/package*.json ./
RUN npm ci
COPY ui/src/main/webui/ .
RUN npm run build

# Caddy itself, built from docker/caddy instead of taken from the caddy image: that binary keeps the
# Go version and libraries of its release day, so their security fixes would wait for the next
# Caddy release. The Caddy version is the one in docker/caddy/go.mod; the build tags are those of
# the official build. Cross-compiled on the host platform, like the UI.
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS caddy
WORKDIR /src
COPY docker/caddy/go.mod docker/caddy/go.sum ./
RUN go mod download
COPY docker/caddy/main.go .
ARG TARGETOS TARGETARCH
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -tags=nobadger,nomysql,nopgx -ldflags='-s -w' -o /caddy .

# The caddy image for everything around the binary (directories, certificates, command).
# 2.11 or later: docker/Caddyfile's access log uses roll_at, which older versions reject
FROM caddy:2.11 AS runtime
# Alpine package fixes (e.g. OpenSSL) without waiting for a rebuilt caddy image; CI never
# caches this stage (no-cache-filters), so each build gets the current packages.
# Caddy runs as its own user, not root. It binds ports 80 and 443 without a capability:
# docker-compose.prod.yml lowers net.ipv4.ip_unprivileged_port_start in its network namespace.
# New volumes on /data, /config and /var/log/caddy take this owner from the image; the stack's
# volume-init hands over volumes that root wrote before.
RUN apk upgrade --no-cache     && addgroup -S -g 1001 caddy \
    && adduser -S -D -H -h /data -u 1001 -G caddy caddy \
    && mkdir -p /var/log/caddy \
    && chown -R caddy:caddy /data /config /var/log/caddy
COPY --from=caddy /caddy /usr/bin/caddy
COPY --from=build /app/dist/sam/browser /srv
COPY docker/Caddyfile /etc/caddy/Caddyfile
USER 1001:1001
EXPOSE 80 443
