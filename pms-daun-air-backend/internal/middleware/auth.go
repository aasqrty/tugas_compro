package middleware

import (
	"os"
	"strings"
	"sync"
	"time"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/golang-jwt/jwt/v5"
)

type JWTClaims struct {
	UserID   int64    `json:"userId"`
	TenantID int64    `json:"tenantId"`
	Roles    []string `json:"roles"`
	jwt.RegisteredClaims
}

var (
	revokedTokens = make(map[string]time.Time)
	revokeMu      sync.RWMutex
)

func RevokeToken(jti string, exp time.Time) {
	if jti == "" {
		return
	}
	revokeMu.Lock()
	defer revokeMu.Unlock()
	now := time.Now()
	for k, v := range revokedTokens {
		if now.After(v) {
			delete(revokedTokens, k)
		}
	}
	revokedTokens[jti] = exp
}

func IsTokenRevoked(jti string) bool {
	if jti == "" {
		return false
	}
	revokeMu.RLock()
	defer revokeMu.RUnlock()
	exp, exists := revokedTokens[jti]
	if !exists {
		return false
	}
	return time.Now().Before(exp)
}

func AuthRequired() fiber.Handler {
	return func(c fiber.Ctx) error {
		authHeader := c.Get("Authorization")
		if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
			return models.SendError(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "Token autentikasi tidak ditemukan")
		}

		tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		secret := os.Getenv("JWT_SECRET")

		claims := &JWTClaims{}
		token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fiber.ErrUnauthorized
			}
			return []byte(secret), nil
		})

		if err != nil || !token.Valid {
			return models.SendError(c, fiber.StatusUnauthorized, "INVALID_TOKEN", "Token tidak valid atau telah kedaluwarsa")
		}

		if IsTokenRevoked(claims.ID) {
			return models.SendError(c, fiber.StatusUnauthorized, "TOKEN_REVOKED", "Sesi telah berakhir, silakan login kembali")
		}

		// Injeksi konteks tenant & user dari klaim JWT (Defense-in-Depth)
		c.Locals("userId", claims.UserID)
		c.Locals("tenantId", claims.TenantID)
		c.Locals("roles", claims.Roles)
		c.Locals("jti", claims.ID)
		if claims.ExpiresAt != nil {
			c.Locals("tokenExp", claims.ExpiresAt.Time)
		}

		return c.Next()
	}
}

func RequireRoles(allowedRoles ...string) fiber.Handler {
	return func(c fiber.Ctx) error {
		userRoles, ok := c.Locals("roles").([]string)
		if !ok || len(userRoles) == 0 {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Akses ditolak: peran pengguna tidak ditemukan")
		}

		roleSet := make(map[string]bool, len(userRoles))
		for _, r := range userRoles {
			roleSet[r] = true
		}

		for _, allowed := range allowedRoles {
			if roleSet[allowed] {
				return c.Next()
			}
		}

		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Anda tidak memiliki hak akses untuk operasi ini")
	}
}