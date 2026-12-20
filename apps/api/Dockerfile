FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/qc/package.json packages/qc/
RUN npm install
COPY tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
ENV NODE_ENV=production
ENV DATA_DIR=/data/archive
ENV HOST=0.0.0.0
ENV PORT=8765
ENV WEB_ROOT=/app/apps/web/dist
EXPOSE 8765
WORKDIR /app/apps/api
CMD ["npx", "tsx", "src/index.ts"]
