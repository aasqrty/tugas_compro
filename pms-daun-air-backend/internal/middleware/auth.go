package middleware

import (
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jmoiron/sqlx"
)

type JWTClaims struct {
	UserID             int64    `json:"userId"`
	TenantID           int64    `json:"tenantId"`
	Roles              []string `json:"roles"`
	AssignedPropertyID *int64   `json:"assignedPropertyId,omitempty"`
	jwt.RegisteredClaims
}

var (
	revokedTokens = make(map[string]time.Time)
	revokeMu      sync.RWMutex
	authDB        *sqlx.DB
)

// SetDB menginisialisasi koneksi database pada middleware autentikasi
// agar pencabutan token (RevokedToken) tetap persisten lintas restart server.
func SetDB(db *sqlx.DB) {
	revokeMu.Lock()
	authDB = db
	revokeMu.Unlock()
}

func getAuthDB() *sqlx.DB {
	revokeMu.RLock()
	db := authDB
	revokeMu.RUnlock()
	return db
}

func RevokeToken(jti string, exp time.Time) {
	if jti == "" {
		return
	}

	revokeMu.Lock()
	now := time.Now()
	for k, v := range revokedTokens {
		if now.After(v) {
			delete(revokedTokens, k)
		}
	}
	revokedTokens[jti] = exp
	db := authDB
	revokeMu.Unlock()

	if db != nil {
		nowUTC := now.UTC()
		expUTC := exp.UTC()
		if _, err := db.Exec(`
			DELETE FROM dbo.RevokedToken WHERE ExpiresAt <= @p1;
			IF NOT EXISTS (SELECT 1 FROM dbo.RevokedToken WHERE Jti = @p2)
				INSERT INTO dbo.RevokedToken (Jti, ExpiresAt) VALUES (@p2, @p3);
		`, nowUTC, jti, expUTC); err != nil {
			log.Printf("Peringatan persistensi RevokeToken: %v", err)
		}
	}
}

func IsTokenRevoked(jti string) bool {
	if jti == "" {
		return false
	}

	revokeMu.RLock()
	exp, exists := revokedTokens[jti]
	revokeMu.RUnlock()
	if exists {
		return time.Now().Before(exp)
	}

	db := getAuthDB()
	if db == nil {
		return false
	}

	var expUTC time.Time
	err := db.Get(&expUTC, `
		SELECT ExpiresAt FROM dbo.RevokedToken
		WHERE Jti = @p1 AND ExpiresAt > @p2
	`, jti, time.Now().UTC())
	if err != nil {
		return false
	}

	revokeMu.Lock()
	revokedTokens[jti] = expUTC
	revokeMu.Unlock()
	return true
}

func NormalizeRole(role string) string {
	switch strings.ToUpper(strings.TrimSpace(role)) {
	case "ADMIN", "SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE":
		return "ADMIN"
	case "STAFF", "STAFF_OPERATIONAL", "TECHNICIAN":
		return "STAFF"
	default:
		return strings.ToUpper(strings.TrimSpace(role))
	}
}

func IsAdmin(c fiber.Ctx) bool {
	roles, _ := c.Locals("roles").([]string)
	for _, r := range roles {
		if NormalizeRole(r) == "ADMIN" {
			return true
		}
	}
	return false
}

func IsStaff(c fiber.Ctx) bool {
	if IsAdmin(c) {
		return false
	}
	roles, _ := c.Locals("roles").([]string)
	for _, r := range roles {
		if NormalizeRole(r) == "STAFF" {
			return true
		}
	}
	return false
}

func GetAssignedPropertyID(c fiber.Ctx) (int64, bool) {
	ptr, ok := c.Locals("assignedPropertyId").(*int64)
	if !ok || ptr == nil || *ptr <= 0 {
		return 0, false
	}
	return *ptr, true
}

func AuthRequired() fiber.Handler {
	return func(c fiber.Ctx) error {
		authHeader := c.Get("Authorization")
		if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
			return models.SendError(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "Token autentikasi tidak ditemukan")
		}

		tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		secret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
		if secret == "" {
			return models.SendError(c, fiber.StatusUnauthorized, "INVALID_TOKEN", "Konfigurasi autentikasi server belum lengkap")
		}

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

		assignedPropID := claims.AssignedPropertyID
		if db := getAuthDB(); db != nil {
			var liveUser struct {
				Status                  string `db:"Status"`
				AssignedPropertyID      *int64 `db:"AssignedPropertyId"`
				AssignedPropertyDeleted *bool  `db:"AssignedPropertyDeleted"`
			}
			err := db.Get(&liveUser, `
				SELECT u.Status, u.AssignedPropertyId, p.IsDeleted AS AssignedPropertyDeleted
				FROM dbo.[User] u
				INNER JOIN dbo.Tenant t ON u.TenantId = t.TenantId
				LEFT JOIN dbo.Property p ON u.AssignedPropertyId = p.PropertyId AND p.TenantId = u.TenantId
				WHERE u.UserId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0 AND t.IsDeleted = 0
			`, claims.UserID, claims.TenantID)
			if err != nil || strings.ToUpper(strings.TrimSpace(liveUser.Status)) != "ACTIVE" {
				return models.SendError(c, fiber.StatusUnauthorized, "ACCOUNT_INACTIVE", "Sesi berakhir karena akun telah dinonaktifkan")
			}

			isAdminClaim := false
			for _, r := range claims.Roles {
				if NormalizeRole(r) == "ADMIN" {
					isAdminClaim = true
					break
				}
			}
			if !isAdminClaim {
				if liveUser.AssignedPropertyID == nil || *liveUser.AssignedPropertyID <= 0 || liveUser.AssignedPropertyDeleted == nil {
					return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff tidak terhubung ke properti aktif. Hubungi Admin.")
				}
				if *liveUser.AssignedPropertyDeleted {
					return models.SendError(c, fiber.StatusForbidden, "PROPERTY_TRASHED", "Properti penugasan Anda sedang berada di Tempat Sampah. Hubungi Admin.")
				}
			}
			assignedPropID = liveUser.AssignedPropertyID
		}

		c.Locals("userId", claims.UserID)
		c.Locals("tenantId", claims.TenantID)
		c.Locals("roles", claims.Roles)
		c.Locals("assignedPropertyId", assignedPropID)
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
			roleSet[NormalizeRole(r)] = true
		}

		for _, allowed := range allowedRoles {
			if roleSet[NormalizeRole(allowed)] {
				return c.Next()
			}
		}

		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Anda tidak memiliki hak akses untuk operasi ini")
	}
}