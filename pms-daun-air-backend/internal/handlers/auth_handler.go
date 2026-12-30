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
	UserID                  int64   `db:"UserId"`
	TenantID                int64   `db:"TenantId"`
	Username                string  `db:"Username"`
	Email                   string  `db:"Email"`
	PasswordHash            string  `db:"PasswordHash"`
	Status                  string  `db:"Status"`
	TenantName              string  `db:"TenantName"`
	AssignedPropertyID      *int64  `db:"AssignedPropertyId"`
	AssignedPropertyName    *string `db:"AssignedPropertyName"`
	AssignedPropertyDeleted *bool   `db:"AssignedPropertyDeleted"`
}

func generateJTI() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func normalizeUserRoles(raw []string) []string {
	for _, r := range raw {
		if middleware.NormalizeRole(r) == "ADMIN" {
			return []string{"ADMIN"}
		}
	}
	return []string{"STAFF"}
}

func validateStaffPropertyAccess(user dbUserRow) (string, string) {
	if user.AssignedPropertyID == nil || *user.AssignedPropertyID <= 0 {
		return "UNASSIGNED_PROPERTY", "Akun staff tidak terhubung ke properti aktif (belum ditugaskan atau properti telah dihapus permanen). Hubungi Admin."
	}
	if user.AssignedPropertyDeleted == nil {
		return "PROPERTY_DELETED", "Properti penugasan Anda telah dihapus. Hubungi Admin untuk penugasan ulang."
	}
	if *user.AssignedPropertyDeleted {
		return "PROPERTY_TRASHED", "Properti penugasan Anda sedang dinonaktifkan atau berada di Tempat Sampah. Hubungi Admin."
	}
	return "", ""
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
		SELECT u.UserId, u.TenantId, u.Username, u.Email, u.PasswordHash, u.Status,
		       t.TenantName, u.AssignedPropertyId,
		       p.PropertyName AS AssignedPropertyName,
		       p.IsDeleted AS AssignedPropertyDeleted
		FROM dbo.[User] u
		INNER JOIN dbo.Tenant t ON u.TenantId = t.TenantId
		LEFT JOIN dbo.Property p ON u.AssignedPropertyId = p.PropertyId
		WHERE LOWER(u.Email) = @p1 AND u.IsDeleted = 0 AND t.IsDeleted = 0
	`, req.Email)
	if err != nil {
		return models.SendError(c, fiber.StatusUnauthorized, "INVALID_CREDENTIALS", "Email atau kata sandi tidak valid")
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		return models.SendError(c, fiber.StatusUnauthorized, "INVALID_CREDENTIALS", "Email atau kata sandi tidak valid")
	}

	if user.Status != "ACTIVE" {
		return models.SendError(c, fiber.StatusForbidden, "ACCOUNT_INACTIVE", "Akun Anda telah dinonaktifkan. Hubungi Admin.")
	}

	var rawRoles []string
	_ = h.DB.Select(&rawRoles, `
		SELECT r.RoleCode
		FROM dbo.UserRole ur
		INNER JOIN dbo.Role r ON ur.RoleId = r.RoleId
		WHERE ur.UserId = @p1
	`, user.UserID)
	roles := normalizeUserRoles(rawRoles)

	if roles[0] == "STAFF" {
		if errCode, errMsg := validateStaffPropertyAccess(user); errCode != "" {
			return models.SendError(c, fiber.StatusForbidden, errCode, errMsg)
		}
	}

	_, _ = h.DB.Exec(`UPDATE dbo.[User] SET LastLoginDate = SYSDATETIME() WHERE UserId = @p1`, user.UserID)

	now := time.Now()
	exp := now.Add(24 * time.Hour)
	claims := middleware.JWTClaims{
		UserID:             user.UserID,
		TenantID:           user.TenantID,
		Roles:              roles,
		AssignedPropertyID: user.AssignedPropertyID,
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

	uid := user.UserID
	LogAudit(h.DB, user.TenantID, &uid, "User", &uid, "LOGIN", nil, fiber.Map{
		"email":              user.Email,
		"roles":              roles,
		"assignedPropertyId": user.AssignedPropertyID,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Login berhasil", fiber.Map{
		"token":       signedToken,
		"accessToken": signedToken,
		"user": fiber.Map{
			"id":                   user.UserID,
			"userId":               user.UserID,
			"tenantId":             user.TenantID,
			"tenantName":           user.TenantName,
			"username":             user.Username,
			"name":                 user.Username,
			"email":                user.Email,
			"status":               user.Status,
			"roles":                roles,
			"assignedPropertyId":   formatIDPtr(user.AssignedPropertyID),
			"assignedPropertyName": user.AssignedPropertyName,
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

	var user dbUserRow
	err := h.DB.Get(&user, `
		SELECT u.UserId, u.TenantId, u.Username, u.Email, u.PasswordHash, u.Status,
		       t.TenantName, u.AssignedPropertyId,
		       p.PropertyName AS AssignedPropertyName,
		       p.IsDeleted AS AssignedPropertyDeleted
		FROM dbo.[User] u
		INNER JOIN dbo.Tenant t ON u.TenantId = t.TenantId
		LEFT JOIN dbo.Property p ON u.AssignedPropertyId = p.PropertyId
		WHERE u.UserId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0 AND t.IsDeleted = 0
	`, userID, tenantID)
	if err != nil || user.Status != "ACTIVE" {
		return models.SendError(c, fiber.StatusUnauthorized, "USER_NOT_FOUND", "Sesi pengguna tidak valid atau akun telah dinonaktifkan")
	}

	var rawRoles []string
	_ = h.DB.Select(&rawRoles, `
		SELECT r.RoleCode
		FROM dbo.UserRole ur
		INNER JOIN dbo.Role r ON ur.RoleId = r.RoleId
		WHERE ur.UserId = @p1
	`, user.UserID)
	if len(rawRoles) == 0 {
		if tokenRoles, ok := c.Locals("roles").([]string); ok {
			rawRoles = tokenRoles
		}
	}
	roles := normalizeUserRoles(rawRoles)

	if roles[0] == "STAFF" {
		if errCode, errMsg := validateStaffPropertyAccess(user); errCode != "" {
			return models.SendError(c, fiber.StatusForbidden, errCode, errMsg)
		}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Profil sesi aktif berhasil dimuat", fiber.Map{
		"id":                   user.UserID,
		"userId":               user.UserID,
		"tenantId":             user.TenantID,
		"tenantName":           user.TenantName,
		"username":             user.Username,
		"name":                 user.Username,
		"email":                user.Email,
		"status":               user.Status,
		"roles":                roles,
		"assignedPropertyId":   formatIDPtr(user.AssignedPropertyID),
		"assignedPropertyName": user.AssignedPropertyName,
	}, nil)
}