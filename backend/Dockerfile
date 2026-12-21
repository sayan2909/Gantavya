FROM node:20-slim

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

COPY src ./src
COPY db ./db

RUN chown -R node:node /app

USER node

EXPOSE 8000

CMD ["node", "src/server.js"]
