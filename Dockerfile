# syntax=docker/dockerfile:1

FROM node:22-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_TELEMETRY_DISABLED=1

RUN corepack enable

FROM base AS dependencies
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY apps/website/package.json apps/website/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile

FROM dependencies AS build
WORKDIR /app

ARG APP_NAME
ARG BACKEND_URL
ARG NEXT_PUBLIC_PUBLISH_WEB_URL
# Chỉ Compose local đặt (rewrite /stats/* của website được Next ghi cứng lúc build); production để trống vì Caddy chuyển tiếp.
ARG UMAMI_URL
ENV BACKEND_URL=$BACKEND_URL
ENV NEXT_PUBLIC_PUBLISH_WEB_URL=$NEXT_PUBLIC_PUBLISH_WEB_URL
ENV UMAMI_URL=$UMAMI_URL

COPY . ./
RUN pnpm --filter @iorder/${APP_NAME} build

# This target deliberately retains the migration tooling and source schema.
# It is run as a one-off Compose service, never exposed to the Internet.
FROM dependencies AS migrations
WORKDIR /app

COPY . ./
CMD ["pnpm", "db:migrate"]

FROM node:22-alpine@sha256:0a7108bf6c7bf5de370ffb1a3ed6be93d405b43ff159f681a8d18c0e2bc2e402 AS runner
WORKDIR /app

ARG APP_NAME
# "1" thêm pg_dump/pg_restore/psql vào ảnh (chỉ Backend ở compose.yaml): CMS tự sao lưu/phục hồi database qua mạng,
# không cần gắn docker.sock. Bản 17 cùng dòng với image postgres của db (pg_dump không được cũ hơn server).
ARG WITH_PG_CLIENT=0

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs nextjs \
  && mkdir -p /data/secrets && chown -R nextjs:nodejs /data && chmod 700 /data/secrets \
  && if [ "$WITH_PG_CLIENT" = "1" ]; then apk add --no-cache postgresql17-client; fi

COPY --from=build --chown=nextjs:nodejs /app/apps/${APP_NAME}/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/apps/${APP_NAME}/.next/static ./apps/${APP_NAME}/.next/static
COPY --from=build --chown=nextjs:nodejs /app/apps/${APP_NAME}/public ./apps/${APP_NAME}/public
# Script sao lưu media mà CMS (Backend) chạy khi bấm "Sao lưu ngay"/"Phục hồi"; dùng @aws-sdk/client-s3 đã có trong node_modules của Backend.
COPY --from=build --chown=nextjs:nodejs /app/scripts/backup-media.mjs ./scripts/backup-media.mjs

# Thư mục cache của Next (ảnh đã tối ưu, cache dữ liệu). Tạo sẵn với đúng chủ sở hữu để volume được mount vào đây thừa hưởng quyền ghi của
# người dùng không đặc quyền (volume rỗng được Docker chép chủ sở hữu từ thư mục trong image); không có volume thì vẫn chạy như cũ.
RUN mkdir -p /app/apps/${APP_NAME}/.next/cache && chown nextjs:nodejs /app/apps/${APP_NAME}/.next/cache

USER nextjs

EXPOSE 3000

WORKDIR /app/apps/${APP_NAME}

CMD ["node", "server.js"]
