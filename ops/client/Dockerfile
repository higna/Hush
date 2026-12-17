FROM node:22-alpine AS build
WORKDIR /app

ARG VITE_API_URL=http://localhost:5500
ARG VITE_GOOGLE_CALLBACK_URL=http://localhost:5500/api/auth/google
ARG VITE_GOOGLE_CLIENT_ID=
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_GOOGLE_CALLBACK_URL=${VITE_GOOGLE_CALLBACK_URL}
ENV VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID}

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/client/package.json apps/client/package.json
RUN npm ci

COPY apps/client apps/client
RUN npm run build:client

FROM nginx:alpine AS runtime
COPY ops/client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/client/dist /usr/share/nginx/html

EXPOSE 8080
