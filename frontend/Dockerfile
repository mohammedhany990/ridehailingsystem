# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
ARG GOOGLE_CLIENT_ID=
ARG GATEWAY_URL=
ARG STRIPE_PUBLISHABLE_KEY=
RUN sed -i "s|__GOOGLE_CLIENT_ID__|${GOOGLE_CLIENT_ID}|" src/environments/environment.prod.ts  && sed -i "s|__GATEWAY_URL__|${GATEWAY_URL}|" src/environments/environment.prod.ts  && sed -i "s|__STRIPE_PUBLISHABLE_KEY__|${STRIPE_PUBLISHABLE_KEY}|" src/environments/environment.prod.ts
RUN npx ng build --configuration production

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/frontend/browser /usr/share/nginx/html
EXPOSE 80
