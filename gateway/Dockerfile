FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
USER node
ENV IMAP_PORT=1993 SMTP_PORT=1465 SUBMISSION_PORT=1587
EXPOSE 1993 1465 1587
HEALTHCHECK --interval=60s --timeout=10s --start-period=20s --retries=3 CMD ["node", "src/healthcheck.js"]
CMD ["node", "src/index.js"]
