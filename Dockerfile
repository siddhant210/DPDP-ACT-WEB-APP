FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# One image runs the website (default), the worker ("npm run worker") and migrations ("npm run migrate").
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/.next ./.next
COPY next.config.ts tsconfig.json ./
COPY public ./public
COPY legal ./legal
COPY db ./db
COPY scripts ./scripts
COPY src ./src
USER node
EXPOSE 3000
CMD ["npm", "start"]
