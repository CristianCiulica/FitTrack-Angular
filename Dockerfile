# syntax=docker/dockerfile:1.4
FROM node:22-alpine AS build-frontend
WORKDIR /app
COPY .npmrc package.json package-lock.json ./
RUN PUPPETEER_SKIP_DOWNLOAD=true npm ci
COPY angular.json ngsw-config.json tsconfig*.json ./
COPY scripts/generate-runtime-config.mjs scripts/
COPY src src
COPY public public
# Public browser configuration only. Admin credentials belong to the runtime.
ARG FIREBASE_API_KEY
ARG FIREBASE_AUTH_DOMAIN
ARG FIREBASE_PROJECT_ID
ARG FIREBASE_STORAGE_BUCKET
ARG FIREBASE_MESSAGING_SENDER_ID
ARG FIREBASE_APP_ID
ARG FIREBASE_APPLE_SIGN_IN_ENABLED=false
ARG API_BASE_URL=/api
RUN npm run build

FROM node:22-alpine AS build-backend
WORKDIR /app/server
COPY server/package*.json server/tsconfig.json ./
RUN npm ci
COPY server/src src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build-backend /app/server/dist ./server/dist
COPY --from=build-backend /app/server/node_modules ./server/node_modules
COPY --from=build-frontend /app/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "server/dist/index.js"]
