FROM node:20-alpine
WORKDIR /app
COPY package.json manifest.json ./
COPY src ./src
COPY bin ./bin
ENTRYPOINT ["node", "bin/freight-invoice-audit-mcp.js"]
