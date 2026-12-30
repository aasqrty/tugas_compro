# ==============================================================================
# Stage 1: Go Binary Builder
# ==============================================================================
FROM golang:1.23-alpine AS builder

ENV GOTOOLCHAIN=auto \
    CGO_ENABLED=0 \
    GOOS=linux

RUN apk add --no-cache ca-certificates tzdata

WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /out/pms-api ./cmd/api

# ==============================================================================
# Stage 2: Minimal Non-Root Runtime
# ==============================================================================
FROM alpine:3.20

RUN apk add --no-cache ca-certificates tzdata wget \
    && addgroup -S appgroup \
    && adduser -S appuser -G appgroup \
    && mkdir -p /app/uploads/complaints \
    && chown -R appuser:appgroup /app

WORKDIR /app

COPY --from=builder --chown=appuser:appgroup /out/pms-api /app/pms-api

USER appuser

ENV APP_PORT=8081 \
    TZ=Asia/Jakarta

EXPOSE 8081

CMD ["/app/pms-api"]
