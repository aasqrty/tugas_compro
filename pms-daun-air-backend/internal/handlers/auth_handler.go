package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"os"
	"strings"
	"time"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jmoiron/sqlx"
	"golang.org/x/crypto/bcrypt"
)

type AuthHandler struct {
	DB *sqlx.DB
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type dbUserRow struct {
	UserID       int64  `db:"UserId"`
	TenantID     int64  `db:"TenantId"`
	Username     string `db:"Username"`
	Email        string `db:"Email"`
	PasswordHash string `db:"PasswordHash"`
	Status       string `db:"Status"`
	TenantName   string `db:"TenantName"`
}

func generateJTI() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (h *AuthHandler) Login(c fiber.Ctx) error {
	var req LoginRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format payload JSON tidak valid")
	}

	req.Email = strings.TrimSpace(strings.ToLower(req.Email))
	if req.Email == "" || req.Password == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Email dan kata sandi wajib diisi",
			models.ErrorDetail{Field: "email", Message: "Email wajib diisi"},
			models.ErrorDetail{Field: "password", Message: "Kata sandi wajib diisi"},
		)
	}

	var user dbUserRow
	err := h.DB.Get(&user, `
		SELECT u.UserId, u.TenantId, u.Username, u.Email, u.PasswordHash, u.Status, t.TenantName
		FROM dbo.[User] u
		INNER JOIN dbo.Tenant t ON u.TenantId = t.TenantId
		WHERE LOWER(u.Email) = @p1 AND u.IsDeleted = 0 AND t.IsDeleted = 0
	`, req.Email)
	if err != nil || user.Status != "ACTIVE" {
		return models.SendError(c, fiber.StatusUnauthorized, "INVALID_CREDENTIALS", "Email atau kata sandi tidak valid")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		return models.SendError(c, fiber.StatusUnauthorized, "INVALID_CREDENTIALS", "Email atau kata sandi tidak valid")
	}

	var roles []string
	err = h.DB.Select(&roles, `
		SELECT r.RoleCode
		FROM dbo.UserRole ur
		INNER JOIN dbo.Role r ON ur.RoleId = r.RoleId
		WHERE ur.UserId = @p1
	`, user.UserID)
	if err != nil || len(roles) == 0 {
		roles = []string{"STAFF_OPERATIONAL"}
	}

	_, _ = h.DB.Exec(`UPDATE dbo.[User] SET LastLoginDate = SYSDATETIME() WHERE UserId = @p1`, user.UserID)

	now := time.Now()
	exp := now.Add(24 * time.Hour)
	claims := middleware.JWTClaims{
		UserID:   user.UserID,
		TenantID: user.TenantID,
		Roles:    roles,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        generateJTI(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(exp),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signedToken, err := token.SignedString([]byte(os.Getenv("JWT_SECRET")))
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "TOKEN_ERROR", "Gagal menerbitkan token sesi")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Login berhasil", fiber.Map{
		"token":       signedToken,
		"accessToken": signedToken,
		"user": fiber.Map{
			"id":         user.UserID,
			"userId":     user.UserID,
			"tenantId":   user.TenantID,
			"tenantName": user.TenantName,
			"username":   user.Username,
			"name":       user.Username,
			"email":      user.Email,
			"status":     user.Status,
			"roles":      roles,
		},
	}, nil)
}

func (h *AuthHandler) Logout(c fiber.Ctx) error {
	jti, _ := c.Locals("jti").(string)
	exp, ok := c.Locals("tokenExp").(time.Time)
	if !ok {
		exp = time.Now().Add(24 * time.Hour)
	}
	middleware.RevokeToken(jti, exp)
	return models.SendSuccess(c, fiber.StatusOK, "Logout berhasil", nil, nil)
}

func (h *AuthHandler) Me(c fiber.Ctx) error {
	userID, _ := c.Locals("userId").(int64)
	tenantID, _ := c.Locals("tenantId").(int64)
	roles, _ := c.Locals("roles").([]string)

	var user dbUserRow
	err := h.DB.Get(&user, `
		SELECT u.UserId, u.TenantId, u.Username, u.Email, u.PasswordHash, u.Status, t.TenantName
		FROM dbo.[User] u
		INNER JOIN dbo.Tenant t ON u.TenantId = t.TenantId
		WHERE u.UserId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0
	`, userID, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusUnauthorized, "USER_NOT_FOUND", "Sesi pengguna tidak valid")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Profil sesi aktif berhasil dimuat", fiber.Map{
		"id":         user.UserID,
		"userId":     user.UserID,
		"tenantId":   user.TenantID,
		"tenantName": user.TenantName,
		"username":   user.Username,
		"name":       user.Username,
		"email":      user.Email,
		"status":     user.Status,
		"roles":      roles,
	}, nil)
}