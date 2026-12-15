# Web app + reverse proxy image. Build context: the repository root.
FROM node:26-slim AS build
RUN npm install -g pnpm@12.29.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter @game/web...
RUN pnpm --filter @game/web build

FROM nginx:1-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
