FROM node:22-bookworm-slim AS build
WORKDIR /app/server
COPY server/package.json ./
RUN yarn install --non-interactive --production=false
COPY server/ ./
COPY shared/ ../shared/
RUN yarn typecheck && yarn build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=4000
COPY --from=build --chown=node:node /app/server/build/index.js ./index.js
USER node
EXPOSE 4000
CMD ["node", "index.js"]
