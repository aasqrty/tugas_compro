# ==============================================================================
# Stage 1: React + Vite Static Asset Builder
# ==============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_APP_NAME="PMS Daun Air Corp"
ARG VITE_API_BASE_URL="/api/v1"
ARG VITE_USE_MOCK="false"

ENV VITE_APP_NAME=${VITE_APP_NAME} \
    VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_USE_MOCK=${VITE_USE_MOCK}

RUN npm run build

# ==============================================================================
# Stage 2: Nginx Reverse Proxy & SPA Server
# ==============================================================================
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
