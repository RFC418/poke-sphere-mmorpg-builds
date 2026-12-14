FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    libfontconfig1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server.js server.x86_64 server.pck ./
COPY public ./public

RUN chmod +x /app/server.x86_64

EXPOSE 10000
CMD ["node", "--max-old-space-size=128", "server.js"]
