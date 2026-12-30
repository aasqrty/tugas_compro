package handlers

import (
	"log"
	"strings"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type AuditLogHandler struct {
	DB *sqlx.DB
}

type AuditLogRow struct {
	AuditID    StringID  `db:"AuditId" json:"id"`
	EntityName string    `db:"TableName" json:"entityName"`
	EntityID   *StringID `db:"RecordId" json:"entityId"`
	Action     string    `db:"ActionType" json:"action"`
	ActorName  string    `db:"ActorName" json:"actorName"`
	OldValues  *string   `db:"OldValues" json:"oldValues"`
	NewValues  *string   `db:"NewValues" json:"newValues"`
	IPAddress  *string   `db:"IpAddress" json:"ipAddress"`
	CreatedAt  string    `db:"CreatedAt" json:"createdAt"`
}

func (h *AuditLogHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	entityName := strings.TrimSpace(c.Query("entityName", ""))
	action := strings.TrimSpace(strings.ToUpper(c.Query("action", "")))
	search := strings.TrimSpace(c.Query("search", ""))
	searchLike := "%" + escapeSQLLike(search) + "%"

	var items []AuditLogRow
	err := h.DB.Select(&items, `
		SELECT TOP 200
		       a.AuditId,
		       a.TableName,
		       a.RecordId,
		       a.ActionType,
		       COALESCE(u.Username, 'System') AS ActorName,
		       a.OldValues,
		       a.NewValues,
		       a.IpAddress,
		       CONVERT(VARCHAR(19), a.CreatedDate, 126) AS CreatedAt
		FROM dbo.AuditLog a
		LEFT JOIN dbo.[User] u ON a.UserId = u.UserId
		WHERE a.TenantId = @p1
		  AND (@p2 = '' OR a.TableName = @p2)
		  AND (@p3 = '' OR a.ActionType = @p3)
		  AND (
		      @p4 = ''
		      OR a.TableName LIKE @p5
		      OR a.ActionType LIKE @p5
		      OR COALESCE(u.Username, 'System') LIKE @p5
		      OR COALESCE(a.IpAddress, '') LIKE @p5
		      OR CAST(COALESCE(a.RecordId, 0) AS VARCHAR(30)) LIKE @p5
		  )
		ORDER BY a.AuditId DESC
	`, tenantID, entityName, action, search, searchLike)
	if err != nil {
		log.Println("SQL ERROR AuditLog.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar audit log")
	}
	if items == nil {
		items = []AuditLogRow{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar audit log berhasil dimuat", items, nil)
}