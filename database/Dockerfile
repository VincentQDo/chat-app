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
COPY package.json app.js ./
COPY db ./db
COPY migrations ./migrations
COPY routes ./routes
COPY scripts ./scripts

USER node
EXPOSE 8000
CMD ["node", "app.js"]
