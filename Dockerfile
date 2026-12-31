FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.server.json tsconfig.server.build.json ./
COPY server ./server
COPY web ./web
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/web/dist ./web/dist

EXPOSE 3001
CMD ["node", "dist-server/index.js"]
