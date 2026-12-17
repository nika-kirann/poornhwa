# Production image for Render (or any Docker host).
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=10000
WORKDIR /app

# Install dependencies first so this layer is cached between code changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY public ./public
COPY scripts ./scripts

# Only used if Telegram storage isn't configured (development); Render's disk is wiped on restart.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node

EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "src/server.js"]
