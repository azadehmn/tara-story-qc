FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/qc/package.json packages/qc/
RUN npm install
COPY tsconfig.base.json ./
COPY apps/web ./apps/web
COPY packages ./packages
RUN npm run build -w @story-qc/web

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
