# Stage 1: instala as dependências e builda a API
FROM node:24-alpine3.22 AS builder

RUN apk upgrade --no-cache && npm install -g npm@12.2.2 && npm config set allow-remote true

WORKDIR /usr/src/api

COPY package*.json ./
RUN npm ci

COPY . .

# Prisma v7 removeu o postinstall automático: precisa gerar o client antes do build
RUN npx prisma generate

RUN npm run build

# Stage 2: imagem de produção
FROM node:24-alpine3.22 AS runner

# O container roda só com node. O npm global não é usado em runtime e traz o
# tar vulnerável embutido, então sai da imagem.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

WORKDIR /usr/src/api

COPY --from=builder /usr/src/api ./

EXPOSE 3000

# Roda sem root. Os arquivos da imagem continuam do root, então o processo não
# consegue reescrever o próprio código nem o Prisma Client gerado no build.
USER node

# CMD final: aplica migrations, roda o seed e sobe a app, sem npm nem npx.
# Equivale a "prisma migrate deploy", ao seed de prisma.config.ts e a "npm run start:prod".
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && node node_modules/ts-node/dist/bin.js prisma/seed.ts && node dist/src/main"]
