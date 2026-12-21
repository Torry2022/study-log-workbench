ARG NODE_IMAGE=node:22-bookworm-slim
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /build/study-log-web
COPY study-log-web/package.json study-log-web/package-lock.json ./
COPY study-log-web/packages/ui/ ./packages/ui/
RUN npm ci --include=dev --registry=https://registry.npmjs.org

FROM dependencies AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY study-log-web/ ./
COPY ops/instance.mjs ops/ai-settings.mjs ops/welcome-log.md /build/ops/
COPY ops/desktop/security.mjs ops/desktop/windows-system.mjs /build/ops/desktop/
RUN npm run build

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /build/study-log-web/.next-build-cache/standalone ./study-log-web
COPY --from=builder --chown=node:node /build/study-log-web/.next-build-cache/static ./study-log-web/.next-build-cache/static
COPY --from=builder --chown=node:node /build/study-log-web/public ./study-log-web/public
COPY --chown=node:node ops/instance.mjs ops/welcome-log.md ops/welcome-workspace-log.md ops/service.mjs ops/serve.mjs ops/ai-settings.mjs ./ops/
COPY --chown=node:node ops/desktop/security.mjs ops/desktop/windows-system.mjs ./ops/desktop/
COPY --chown=node:node study-log-web/lib/ai-settings-schema.mjs ./study-log-web/lib/ai-settings-schema.mjs
COPY --chown=node:node prompts ./prompts
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=2m --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/study-log/api/ready',{method:'HEAD'}).then(async r=>process.exit(r.status===204&&(await fetch('http://127.0.0.1:3000/study-log')).ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "ops/serve.mjs", "study-log-web/server.js"]
