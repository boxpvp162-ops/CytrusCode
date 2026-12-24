# CytrusCode Plugin AI — obraz produkcyjny
# Zawiera: Node 24, zbudowany frontend (dist/), JDK 21 (Temurin) i Maven 3.9.
# Dane (SQLite, JAR-y, ZIP-y, przestrzenie kompilacji) trzymane sa w wolumenie /data.

# --- 1. Frontend (React + Vite) ---
FROM node:24-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY client ./client
COPY vite.config.js ./
RUN npm run build

# --- 2. Aplikacja (Node + JDK 21 + Maven) ---
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    JAVA_HOME=/opt/tools/jdk \
    MAVEN_BIN=/opt/tools/maven/bin/mvn \
    PATH=/opt/tools/jdk/bin:/opt/tools/maven/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

ARG MAVEN_VERSION=3.9.11
ARG TARGETARCH

RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends curl ca-certificates; \
    rm -rf /var/lib/apt/lists/*; \
    arch="${TARGETARCH:-$(dpkg --print-architecture)}"; \
    case "$arch" in \
      amd64) jdk_arch=x64 ;; \
      arm64) jdk_arch=aarch64 ;; \
      *) echo "Nieobslugiwana architektura: $arch" >&2; exit 1 ;; \
    esac; \
    mkdir -p /opt/tools/jdk /opt/tools/maven; \
    curl -fsSL "https://api.adoptium.net/v3/binary/latest/21/ga/linux/${jdk_arch}/jdk/hotspot/normal/eclipse" -o /tmp/jdk.tar.gz; \
    tar -xzf /tmp/jdk.tar.gz -C /opt/tools/jdk --strip-components=1; \
    rm /tmp/jdk.tar.gz; \
    curl -fsSL "https://archive.apache.org/dist/maven/maven-3/${MAVEN_VERSION}/binaries/apache-maven-${MAVEN_VERSION}-bin.tar.gz" -o /tmp/maven.tar.gz; \
    tar -xzf /tmp/maven.tar.gz -C /opt/tools/maven --strip-components=1; \
    rm /tmp/maven.tar.gz; \
    java -version; \
    mvn -version

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=frontend /app/dist ./dist
COPY server ./server
RUN mkdir -p /data && chown -R node:node /app /data

USER node
VOLUME ["/data"]
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
