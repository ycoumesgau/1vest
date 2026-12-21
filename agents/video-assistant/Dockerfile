# The image LiveKit Cloud builds and runs (`lk agent create` / `lk agent deploy`, from this folder).
# Its context is this folder alone: the texts and fixtures it needs are generated copies, committed.
FROM node:22.23.5-bookworm-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

FROM node:22.23.5-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
# LiveKit's native client (rtc-node) reads the system's root certificates, which the slim image
# lacks: without them the worker cannot join a room (« no native root CA certificates found »).
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Downloads the voice activity model once, at build, rather than at each cold start.
RUN node dist/agent.js download-files
USER node
CMD ["node", "dist/agent.js", "start"]
