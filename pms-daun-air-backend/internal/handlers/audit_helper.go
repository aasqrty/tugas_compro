package handlers

import (
	"encoding/json"
	"log"
	"strings"

	"github.com/jmoiron/sqlx"
)

func marshalAuditValue(val any) *string {
	if val == nil {
		return nil
	}
	switch v := val.(type) {
	case string:
		trimmed := strings.TrimSpace(v)
		if trimmed == "" {
			return nil
		}
		if json.Valid([]byte(trimmed)) {
			return &trimmed
		}
	}
	b, err := json.Marshal(val)
	if err != nil || string(b) == "null" {
		return nil
	}
	s := string(b)
	return &s
}

// LogAudit mencatat jejak mutasi penting ke dbo.AuditLog secara non-blocking
// sehingga kegagalan penulisan audit tidak pernah memutus transaksi bisnis utama.
func LogAudit(
	db *sqlx.DB,
	tenantID int64,
	userID *int64,
	entityName string,
	entityID *int64,
	actionType string,
	oldVal any,
	newVal any,
	ip string,
) {
	if db == nil || tenantID <= 0 {
		return
	}

	var validUserID *int64
	if userID != nil && *userID > 0 {
		uid := *userID
		validUserID = &uid
	}

	var recordID int64
	if entityID != nil {
		recordID = *entityID
	}

	tableName := strings.TrimSpace(entityName)
	if tableName == "" {
		tableName = "Unknown"
	}
	if len(tableName) > 100 {
		tableName = tableName[:100]
	}

	act := strings.ToUpper(strings.TrimSpace(actionType))
	if act == "" {
		act = "MUTATE"
	}
	if len(act) > 20 {
		act = act[:20]
	}

	oldJSON := marshalAuditValue(oldVal)
	newJSON := marshalAuditValue(newVal)

	var ipPtr *string
	trimmedIP := strings.TrimSpace(ip)
	if len(trimmedIP) > 64 {
		trimmedIP = trimmedIP[:64]
	}
	if trimmedIP != "" {
		ipPtr = &trimmedIP
	}

	_, err := db.Exec(`
		INSERT INTO dbo.AuditLog (
			TenantId, UserId, TableName, RecordId, ActionType, OldValues, NewValues, IpAddress
		)
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8)
	`, tenantID, validUserID, tableName, recordID, act, oldJSON, newJSON, ipPtr)
	if err != nil {
		_, fallbackErr := db.Exec(`
			INSERT INTO dbo.AuditLog (
				TenantId, UserId, TableName, RecordId, ActionType, OldValues, NewValues
			)
			VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7)
		`, tenantID, validUserID, tableName, recordID, act, oldJSON, newJSON)
		if fallbackErr != nil {
			log.Printf("Peringatan LogAudit (%s/%s): %v", tableName, act, fallbackErr)
		}
	}
}
