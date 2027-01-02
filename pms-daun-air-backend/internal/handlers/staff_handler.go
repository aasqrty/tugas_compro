package handlers

import (
	"log"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
	"golang.org/x/crypto/bcrypt"
)

type StaffHandler struct {
	DB *sqlx.DB
}

type StaffRow struct {
	UserID               StringID   `db:"UserId" json:"id"`
	Username             string     `db:"Username" json:"username"`
	Email                string     `db:"Email" json:"email"`
	Status               string     `db:"Status" json:"status"`
	AssignedPropertyID   *StringID  `db:"AssignedPropertyId" json:"assignedPropertyId"`
	AssignedPropertyName *string    `db:"AssignedPropertyName" json:"assignedPropertyName"`
	LastLoginDate        *time.Time `db:"LastLoginDate" json:"lastLoginDate,omitempty"`
}

type StaffRequest struct {
	Username           string    `json:"username"`
	Email              string    `json:"email"`
	Password           string    `json:"password"`
	Status             string    `json:"status"`
	AssignedPropertyID FlexInt64 `json:"assignedPropertyId"`
}

func (h *StaffHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)

	var items []StaffRow
	err := h.DB.Select(&items, `
		SELECT DISTINCT u.UserId, u.Username, u.Email, u.Status,
		       u.AssignedPropertyId, p.PropertyName AS AssignedPropertyName, u.LastLoginDate
		FROM dbo.[User] u
		INNER JOIN dbo.UserRole ur ON u.UserId = ur.UserId
		INNER JOIN dbo.Role r ON ur.RoleId = r.RoleId
		LEFT JOIN dbo.Property p ON u.AssignedPropertyId = p.PropertyId AND p.IsDeleted = 0
		WHERE u.TenantId = @p1
		  AND u.IsDeleted = 0
		  AND r.RoleCode IN ('STAFF', 'STAFF_OPERATIONAL')
		ORDER BY u.UserId DESC
	`, tenantID)
	if err != nil {
		log.Println("SQL ERROR Staff.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar akun staff")
	}
	if items == nil {
		items = []StaffRow{}
	}
	return models.SendSuccess(c, fiber.StatusOK, "Daftar akun staff berhasil dimuat", items, nil)
}

func (h *StaffHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	adminID, _ := c.Locals("userId").(int64)

	var req StaffRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	username := strings.TrimSpace(req.Username)
	email := strings.TrimSpace(strings.ToLower(req.Email))
	password := strings.TrimSpace(req.Password)
	propertyID := int64(req.AssignedPropertyID)

	if username == "" || email == "" || len(password) < 6 || propertyID <= 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR",
			"Nama, email, kata sandi (min. 6 karakter), dan properti penugasan wajib diisi")
	}

	var propName string
	if err := h.DB.Get(&propName, `
		SELECT PropertyName FROM dbo.Property
		WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, propertyID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_PROPERTY", "Properti penugasan tidak ditemukan")
	}

	hashBytes, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "HASH_ERROR", "Gagal memproses kata sandi")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	var staffRoleID int64
	if err := tx.Get(&staffRoleID, `
		SELECT TOP 1 RoleId FROM dbo.Role
		WHERE RoleCode IN ('STAFF', 'STAFF_OPERATIONAL')
		ORDER BY CASE WHEN RoleCode = 'STAFF' THEN 0 ELSE 1 END
	`); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "ROLE_MISSING", "Role STAFF belum tersedia di database")
	}

	var newUserID int64
	err = tx.Get(&newUserID, `
		INSERT INTO dbo.[User] (TenantId, Username, Email, PasswordHash, Status, AssignedPropertyId, IsDeleted, CreatedBy)
		OUTPUT INSERTED.UserId
		VALUES (@p1, @p2, @p3, @p4, 'ACTIVE', @p5, 0, @p6)
	`, tenantID, username, email, string(hashBytes), propertyID, adminID)
	if err != nil {
		log.Println("SQL ERROR Staff.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat akun staff (email mungkin sudah terdaftar)")
	}

	if _, err := tx.Exec(`INSERT INTO dbo.UserRole (UserId, RoleId) VALUES (@p1, @p2)`, newUserID, staffRoleID); err != nil {
		log.Println("SQL ERROR Staff.Create UserRole:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menetapkan peran staff")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan akun staff")
	}

	LogAudit(h.DB, tenantID, &adminID, "User", &newUserID, "CREATE_STAFF", nil, fiber.Map{
		"username":           username,
		"email":              email,
		"assignedPropertyId": propertyID,
		"status":             "ACTIVE",
	}, c.IP())

	propIDStr := StringID(propertyID)
	return models.SendSuccess(c, fiber.StatusCreated, "Akun staff berhasil dibuat", StaffRow{
		UserID:               StringID(newUserID),
		Username:             username,
		Email:                email,
		Status:               "ACTIVE",
		AssignedPropertyID:   &propIDStr,
		AssignedPropertyName: &propName,
	}, nil)
}

func (h *StaffHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	adminID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID staff tidak valid")
	}

	var req StaffRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	username := strings.TrimSpace(req.Username)
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	propertyID := int64(req.AssignedPropertyID)

	if status != "" && status != "ACTIVE" && status != "INACTIVE" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Status akun harus ACTIVE atau INACTIVE")
	}

	var validPropID *int64
	if propertyID > 0 {
		var exists int
		if err := h.DB.Get(&exists, `
			SELECT COUNT(1) FROM dbo.Property
			WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, propertyID, tenantID); err != nil || exists == 0 {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_PROPERTY", "Properti penugasan tidak ditemukan")
		}
		validPropID = &propertyID
	}

	var passwordHash *string
	if strings.TrimSpace(req.Password) != "" {
		if len(strings.TrimSpace(req.Password)) < 6 {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Kata sandi minimal 6 karakter")
		}
		hBytes, err := bcrypt.GenerateFromPassword([]byte(strings.TrimSpace(req.Password)), bcrypt.DefaultCost)
		if err != nil {
			return models.SendError(c, fiber.StatusInternalServerError, "HASH_ERROR", "Gagal memproses kata sandi")
		}
		hs := string(hBytes)
		passwordHash = &hs
	}

	if id == adminID {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Akun Admin aktif tidak dapat diubah melalui menu manajemen staff")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.[User]
		SET Username = COALESCE(NULLIF(@p1, ''), Username),
		    Status = COALESCE(NULLIF(@p2, ''), Status),
		    AssignedPropertyId = COALESCE(@p3, AssignedPropertyId),
		    PasswordHash = COALESCE(@p4, PasswordHash),
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p5
		WHERE UserId = @p6 AND TenantId = @p7 AND IsDeleted = 0
		  AND EXISTS (
		      SELECT 1 FROM dbo.UserRole ur
		      INNER JOIN dbo.Role r ON ur.RoleId = r.RoleId
		      WHERE ur.UserId = dbo.[User].UserId AND r.RoleCode IN ('STAFF', 'STAFF_OPERATIONAL')
		  )
		  AND NOT EXISTS (
		      SELECT 1 FROM dbo.UserRole ur2
		      INNER JOIN dbo.Role r2 ON ur2.RoleId = r2.RoleId
		      WHERE ur2.UserId = dbo.[User].UserId AND r2.RoleCode IN ('ADMIN', 'SUPER_ADMIN', 'PROPERTY_ADMIN', 'FINANCE')
		  )
	`, username, status, validPropID, passwordHash, adminID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Staff.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui akun staff")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Akun staff tidak ditemukan")
	}

	action := "UPDATE_STAFF"
	if username == "" && validPropID == nil && passwordHash == nil && status != "" {
		if status == "INACTIVE" {
			action = "DEACTIVATE_STAFF"
		} else {
			action = "ACTIVATE_STAFF"
		}
	}

	LogAudit(h.DB, tenantID, &adminID, "User", &id, action, nil, fiber.Map{
		"username":           username,
		"status":             status,
		"assignedPropertyId": validPropID,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Akun staff berhasil diperbarui", nil, nil)
}

func (h *StaffHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	adminID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID staff tidak valid")
	}
	if id == adminID {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Anda tidak dapat menghapus akun Anda sendiri")
	}

	var target struct {
		Username string `db:"Username"`
		Email    string `db:"Email"`
		Status   string `db:"Status"`
	}
	err = h.DB.Get(&target, `
		SELECT u.Username, u.Email, u.Status
		FROM dbo.[User] u
		WHERE u.UserId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0
		  AND EXISTS (
		      SELECT 1 FROM dbo.UserRole ur
		      INNER JOIN dbo.Role r ON ur.RoleId = r.RoleId
		      WHERE ur.UserId = u.UserId AND r.RoleCode IN ('STAFF', 'STAFF_OPERATIONAL')
		  )
		  AND NOT EXISTS (
		      SELECT 1 FROM dbo.UserRole ur2
		      INNER JOIN dbo.Role r2 ON ur2.RoleId = r2.RoleId
		      WHERE ur2.UserId = u.UserId AND r2.RoleCode IN ('ADMIN', 'SUPER_ADMIN', 'PROPERTY_ADMIN', 'FINANCE')
		  )
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Akun staff tidak ditemukan")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	if _, err := tx.Exec(`DELETE FROM dbo.UserRole WHERE UserId = @p1`, id); err != nil {
		log.Println("SQL ERROR Staff.Delete UserRole:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus relasi peran staff")
	}

	res, err := tx.Exec(`DELETE FROM dbo.[User] WHERE UserId = @p1 AND TenantId = @p2`, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Staff.Delete User:", err)
		errMsg := strings.ToLower(err.Error())
		if strings.Contains(errMsg, "reference constraint") || strings.Contains(errMsg, "foreign key") || strings.Contains(errMsg, "547") {
			return models.SendError(c, fiber.StatusConflict, "HAS_DEPENDENCIES",
				"Akun staff tidak dapat dihapus permanen karena masih memiliki riwayat aktivitas atau relasi data. Gunakan opsi Nonaktifkan.")
		}
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus permanen akun staff")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Akun staff tidak ditemukan")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyelesaikan penghapusan akun staff")
	}

	LogAudit(h.DB, tenantID, &adminID, "User", &id, "PERMANENT_DELETE_STAFF", fiber.Map{
		"username": target.Username,
		"email":    target.Email,
		"status":   target.Status,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Akun staff berhasil dihapus permanen", nil, nil)
}