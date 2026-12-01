FROM node:24.15.0-bookworm-slim AS dependencies

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24.15.0-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8000 DB_DIR=/data

RUN install -d -o node -g node /data
COPY --from=dependencies /app/node_modules ./node_modules
COPY --chown=node:node package.json app.js ./
COPY --chown=node:node db ./db
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node routes ./routes
COPY --chown=node:node scripts ./scripts

USER node
EXPOSE 8000
CMD ["node", "app.js"]
