# Game server image. Build context: the repository root.
FROM node:26-slim AS build
RUN npm install -g pnpm@12.29.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter @game/server...
# Optional: without it the build reads the commit from .git/HEAD (scripts/build-info.ts).
ARG GIT_COMMIT
RUN pnpm --filter @game/server build
# Only the server's npm dependencies plus the bundle (the engine is bundled in).
RUN pnpm --filter @game/server --prod deploy --legacy /out \
 && cp -r apps/server/dist /out/dist

FROM node:26-slim
ENV NODE_ENV=production PORT=2567 DATA_DIR=/data
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.mjs"]
