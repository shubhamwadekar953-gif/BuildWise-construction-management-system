# API for a container host that builds from the repository root, such as Render.
# The web application has its own file: deploy/web.Dockerfile. Vercel builds it without Docker.
FROM node:24-alpine AS build
WORKDIR /app
# The embedded MongoDB is a development tool; its binary is not needed here.
ENV MONGOMS_DISABLE_POSTINSTALL=1
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/tsconfig*.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
# Such a host is reached over HTTPS, through Vercel and the host's own proxy. Its settings can override these.
ENV NODE_ENV=production COOKIE_SECURE=true TRUST_PROXY=2
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node server/package.json ./
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
