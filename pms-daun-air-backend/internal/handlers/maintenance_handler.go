package handlers

import (
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type NullableFlexFloat64 struct {
	Value *float64
}

func (n *NullableFlexFloat64) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	if s == "" || s == "null" {
		n.Value = nil
		return nil
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return err
	}
	n.Value = &v
	return nil
}

type MaintenanceHandler struct {
	DB *sqlx.DB
}

type MaintenanceHistoryRow struct {
	HistoryID   StringID `db:"HistoryId" json:"id"`
	RequestID   int64    `db:"RequestId" json:"-"`
	OldStatus   *string  `db:"OldStatus" json:"oldStatus,omitempty"`
	NewStatus   string   `db:"NewStatus" json:"newStatus"`
	Status      string   `db:"-" json:"status"`
	ChangedBy   int64    `db:"ChangedBy" json:"changedBy"`
	ChangedDate string   `db:"ChangedDate" json:"changedDate"`
	ChangedAt   string   `db:"-" json:"changedAt"`
	Note        string   `db:"-" json:"note"`
}

type MaintenanceRow struct {
	RequestID     StringID                `db:"RequestId" json:"id"`
	TenantID      StringID                `db:"TenantId" json:"tenantId"`
	PropertyID    StringID                `db:"PropertyId" json:"propertyId"`
	PropertyName  string                  `db:"PropertyName" json:"propertyName"`
	UnitID        *StringID               `db:"UnitId" json:"unitId"`
	UnitCode      *string                 `db:"UnitCode" json:"unitCode"`
	FacilityID    *StringID               `db:"FacilityId" json:"facilityId"`
	FacilityName  *string                 `db:"FacilityName" json:"facilityName,omitempty"`
	RequestNumber string                  `db:"RequestNumber" json:"requestNumber"`
	Description   string                  `db:"Description" json:"description"`
	Title         string                  `db:"-" json:"title"`
	Priority      string                  `db:"Priority" json:"priority"`
	Status        string                  `db:"Status" json:"status"`
	EstimatedCost *float64                `db:"EstimatedCost" json:"estimatedCost"`
	ActualCost    *float64                `db:"ActualCost" json:"actualCost"`
	CompletedDate *string                 `db:"CompletedDate" json:"completedDate,omitempty"`
	CreatedDate   string                  `db:"CreatedDate" json:"createdDate"`
	ReportedDate  string                  `db:"-" json:"reportedDate"`
	History       []MaintenanceHistoryRow `db:"-" json:"history"`
}

type MaintenanceRequestPayload struct {
	PropertyID    FlexInt64           `json:"propertyId"`
	UnitID        NullableFlexInt64   `json:"unitId"`
	FacilityID    NullableFlexInt64   `json:"facilityId"`
	Description   string              `json:"description"`
	Title         string              `json:"title"`
	Note          string              `json:"note"`
	Priority      string              `json:"priority"`
	Status        string              `json:"status"`
	EstimatedCost NullableFlexFloat64 `json:"estimatedCost"`
	ActualCost    NullableFlexFloat64 `json:"actualCost"`
}

func normalizeMaintenanceStatus(raw string, defaultVal string) string {
	s := strings.TrimSpace(strings.ToUpper(raw))
	switch s {
	case "":
		return defaultVal
	case "OPEN", "PENDING":
		return "SUBMITTED"
	case "COMPLETED", "DONE":
		return "RESOLVED"
	default:
		return s
	}
}

func formatHistoryNote(oldSt *string, newSt string) string {
	if oldSt != nil && *oldSt != "" {
		return fmt.Sprintf("Transisi status %s -> %s", *oldSt, newSt)
	}
	return fmt.Sprintf("Status ditetapkan ke %s", newSt)
}

func (h *MaintenanceHandler) attachMaintenanceHistory(tenantID int64, items []MaintenanceRow) {
	if len(items) == 0 {
		return
	}
	var allHistory []MaintenanceHistoryRow
	_ = h.DB.Select(&allHistory, `
		SELECT HistoryId, RequestId, OldStatus, NewStatus, ChangedBy,
		       CONVERT(VARCHAR(16), ChangedDate, 120) AS ChangedDate
		FROM dbo.MaintenanceStatusHistory
		WHERE TenantId = @p1
		ORDER BY HistoryId ASC
	`, tenantID)

	byReq := make(map[int64][]MaintenanceHistoryRow, len(items))
	for _, row := range allHistory {
		row.Status = row.NewStatus
		row.ChangedAt = row.ChangedDate
		row.Note = formatHistoryNote(row.OldStatus, row.NewStatus)
		byReq[row.RequestID] = append(byReq[row.RequestID], row)
	}

	for i := range items {
		reqID := int64(items[i].RequestID)
		items[i].Title = items[i].Description
		if len(items[i].CreatedDate) >= 10 {
			items[i].ReportedDate = items[i].CreatedDate[:10]
		} else {
			items[i].ReportedDate = items[i].CreatedDate
		}
		initialLog := MaintenanceHistoryRow{
			HistoryID:   StringID(0),
			RequestID:   reqID,
			NewStatus:   "SUBMITTED",
			Status:      "SUBMITTED",
			ChangedDate: items[i].ReportedDate,
			ChangedAt:   items[i].ReportedDate,
			Note:        "Tiket dibuat dengan status awal SUBMITTED",
		}
		if list, ok := byReq[reqID]; ok {
			items[i].History = append([]MaintenanceHistoryRow{initialLog}, list...)
		} else {
			items[i].History = []MaintenanceHistoryRow{initialLog}
		}
	}
}

func (h *MaintenanceHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "20"))
	status := strings.TrimSpace(c.Query("status", ""))
	search := strings.TrimSpace(c.Query("search", ""))

	var propertyID int64
	if p := c.Params("id"); p != "" {
		propertyID, _ = strconv.ParseInt(p, 10, 64)
	} else if q := c.Query("propertyId"); q != "" {
		propertyID, _ = strconv.ParseInt(q, 10, 64)
	}

	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}
	offset := (page - 1) * limit
	searchPattern := "%" + search + "%"

	var total int
	_ = h.DB.Get(&total, `
		SELECT COUNT(1)
		FROM dbo.MaintenanceRequest mr
		LEFT JOIN dbo.Unit u ON mr.UnitId = u.UnitId
		WHERE mr.TenantId = @p1
		  AND (@p2 = 0 OR mr.PropertyId = @p2)
		  AND (@p3 = '' OR mr.Status = @p3)
		  AND (@p4 = '' OR mr.RequestNumber LIKE @p5 OR mr.Description LIKE @p5 OR u.UnitCode LIKE @p5)
	`, tenantID, propertyID, status, search, searchPattern)

	var items []MaintenanceRow
	err := h.DB.Select(&items, `
		SELECT mr.RequestId, mr.TenantId, mr.PropertyId, p.PropertyName,
		       COALESCE(mr.UnitId, f.UnitId) AS UnitId,
		       COALESCE(u.UnitCode, fu.UnitCode) AS UnitCode,
		       mr.FacilityId, f.FacilityName,
		       mr.RequestNumber, mr.Description, mr.Priority, mr.Status,
		       mr.EstimatedCost, mr.ActualCost,
		       CASE WHEN mr.CompletedDate IS NOT NULL THEN CONVERT(VARCHAR(10), mr.CompletedDate, 23) END AS CompletedDate,
		       CONVERT(VARCHAR(19), mr.CreatedDate, 120) AS CreatedDate
		FROM dbo.MaintenanceRequest mr
		INNER JOIN dbo.Property p ON mr.PropertyId = p.PropertyId
		LEFT JOIN dbo.Unit u ON mr.UnitId = u.UnitId
		LEFT JOIN dbo.Facility f ON mr.FacilityId = f.FacilityId
		LEFT JOIN dbo.Unit fu ON f.UnitId = fu.UnitId
		WHERE mr.TenantId = @p1
		  AND (@p2 = 0 OR mr.PropertyId = @p2)
		  AND (@p3 = '' OR mr.Status = @p3)
		  AND (@p4 = '' OR mr.RequestNumber LIKE @p5 OR mr.Description LIKE @p5 OR u.UnitCode LIKE @p5)
		ORDER BY mr.RequestId DESC
		OFFSET @p6 ROWS FETCH NEXT @p7 ROWS ONLY
	`, tenantID, propertyID, status, search, searchPattern, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Maintenance.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar maintenance")
	}
	if items == nil {
		items = []MaintenanceRow{}
	}
	h.attachMaintenanceHistory(tenantID, items)

	return models.SendSuccess(c, fiber.StatusOK, "Daftar maintenance berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *MaintenanceHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID maintenance tidak valid")
	}

	var item MaintenanceRow
	err = h.DB.Get(&item, `
		SELECT mr.RequestId, mr.TenantId, mr.PropertyId, p.PropertyName,
		       COALESCE(mr.UnitId, f.UnitId) AS UnitId,
		       COALESCE(u.UnitCode, fu.UnitCode) AS UnitCode,
		       mr.FacilityId, f.FacilityName,
		       mr.RequestNumber, mr.Description, mr.Priority, mr.Status,
		       mr.EstimatedCost, mr.ActualCost,
		       CASE WHEN mr.CompletedDate IS NOT NULL THEN CONVERT(VARCHAR(10), mr.CompletedDate, 23) END AS CompletedDate,
		       CONVERT(VARCHAR(19), mr.CreatedDate, 120) AS CreatedDate
		FROM dbo.MaintenanceRequest mr
		INNER JOIN dbo.Property p ON mr.PropertyId = p.PropertyId
		LEFT JOIN dbo.Unit u ON mr.UnitId = u.UnitId
		LEFT JOIN dbo.Facility f ON mr.FacilityId = f.FacilityId
		LEFT JOIN dbo.Unit fu ON f.UnitId = fu.UnitId
		WHERE mr.RequestId = @p1 AND mr.TenantId = @p2
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tiket maintenance tidak ditemukan")
	}

	rows := []MaintenanceRow{item}
	h.attachMaintenanceHistory(tenantID, rows)

	return models.SendSuccess(c, fiber.StatusOK, "Detail maintenance berhasil dimuat", fiber.Map{
		"request": rows[0],
		"history": rows[0].History,
	}, nil)
}

func (h *MaintenanceHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req MaintenanceRequestPayload
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	propertyID := int64(req.PropertyID)
	if p := c.Params("id"); p != "" {
		propertyID, _ = strconv.ParseInt(p, 10, 64)
	}
	if propertyID == 0 && req.UnitID.Value != nil {
		_ = h.DB.Get(&propertyID, `SELECT PropertyId FROM dbo.Unit WHERE UnitId = @p1 AND TenantId = @p2`, *req.UnitID.Value, tenantID)
	}
	if propertyID == 0 && req.FacilityID.Value != nil {
		_ = h.DB.Get(&propertyID, `SELECT PropertyId FROM dbo.Facility WHERE FacilityId = @p1 AND TenantId = @p2`, *req.FacilityID.Value, tenantID)
	}
	if propertyID == 0 {
		_ = h.DB.Get(&propertyID, `SELECT TOP 1 PropertyId FROM dbo.Property WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY PropertyId ASC`, tenantID)
	}

	var facilityName *string
	var unitCode *string
	unitIDPtr := req.UnitID.Value
	if req.FacilityID.Value != nil && *req.FacilityID.Value > 0 {
		var facInfo struct {
			PropertyID   int64   `db:"PropertyId"`
			UnitID       *int64  `db:"UnitId"`
			UnitCode     *string `db:"UnitCode"`
			FacilityName string  `db:"FacilityName"`
		}
		if err := h.DB.Get(&facInfo, `
			SELECT f.PropertyId, f.UnitId, u.UnitCode, f.FacilityName
			FROM dbo.Facility f
			LEFT JOIN dbo.Unit u ON f.UnitId = u.UnitId
			WHERE f.FacilityId = @p1 AND f.TenantId = @p2 AND f.IsDeleted = 0
		`, *req.FacilityID.Value, tenantID); err != nil || facInfo.PropertyID != propertyID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Fasilitas tidak ditemukan pada properti aktif")
		}
		facilityName = &facInfo.FacilityName
		unitCode = facInfo.UnitCode
		if unitIDPtr == nil {
			unitIDPtr = facInfo.UnitID
		}
	}

	description := strings.TrimSpace(req.Description)
	if description == "" {
		description = strings.TrimSpace(req.Title)
	}
	priority := strings.TrimSpace(strings.ToUpper(req.Priority))
	if priority == "" {
		priority = "MEDIUM"
	}
	status := normalizeMaintenanceStatus(req.Status, "SUBMITTED")

	if propertyID == 0 || description == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Properti dan deskripsi kerusakan wajib diisi")
	}

	var count int
	_ = h.DB.Get(&count, `SELECT COUNT(1) FROM dbo.MaintenanceRequest WHERE TenantId = @p1`, tenantID)
	reqNumber := fmt.Sprintf("MNT-%s-%04d", time.Now().Format("200601"), count+1)

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.MaintenanceRequest (
			TenantId, PropertyId, UnitId, FacilityId, RequestNumber,
			Description, Priority, Status, EstimatedCost, ActualCost, CreatedBy
		)
		OUTPUT INSERTED.RequestId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, @p11)
	`, tenantID, propertyID, unitIDPtr, req.FacilityID.Value, reqNumber,
		description, priority, status, req.EstimatedCost.Value, req.ActualCost.Value, userID)
	if err != nil {
		log.Println("SQL ERROR Maintenance.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat tiket maintenance (pastikan status valid: SUBMITTED/ACKNOWLEDGED/IN_PROGRESS/RESOLVED/REJECTED/CANCELLED)")
	}

	today := time.Now().Format("2006-01-02")
	return models.SendSuccess(c, fiber.StatusCreated, "Tiket maintenance berhasil dibuat", fiber.Map{
		"id":            strconv.FormatInt(newID, 10),
		"propertyId":    strconv.FormatInt(propertyID, 10),
		"unitId":        formatIDPtr(unitIDPtr),
		"unitCode":      unitCode,
		"facilityId":    formatIDPtr(req.FacilityID.Value),
		"facilityName":  facilityName,
		"requestNumber": reqNumber,
		"description":   description,
		"title":         description,
		"priority":      priority,
		"status":        status,
		"reportedDate":  today,
		"estimatedCost": req.EstimatedCost.Value,
		"history": []fiber.Map{
			{
				"id":        "0",
				"status":    status,
				"changedAt": today,
				"note":      "Tiket dibuat dengan status awal " + status,
			},
		},
	}, nil)
}

func (h *MaintenanceHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID maintenance tidak valid")
	}

	var req MaintenanceRequestPayload
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	description := strings.TrimSpace(req.Description)
	if description == "" {
		description = strings.TrimSpace(req.Title)
	}
	priority := strings.TrimSpace(strings.ToUpper(req.Priority))
	status := normalizeMaintenanceStatus(req.Status, "")

	// Perubahan Status akan otomatis dicatat oleh trigger trg_MaintenanceRequest_LogStatusChange
	res, err := h.DB.Exec(`
		UPDATE dbo.MaintenanceRequest
		SET Description = COALESCE(NULLIF(@p1, ''), Description),
		    Priority = COALESCE(NULLIF(@p2, ''), Priority),
		    Status = COALESCE(NULLIF(@p3, ''), Status),
		    EstimatedCost = COALESCE(@p4, EstimatedCost),
		    ActualCost = COALESCE(@p5, ActualCost),
		    CompletedDate = CASE
		        WHEN COALESCE(NULLIF(@p3, ''), Status) = 'RESOLVED' THEN COALESCE(CompletedDate, SYSDATETIME())
		        ELSE CompletedDate
		    END,
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p6
		WHERE RequestId = @p7 AND TenantId = @p8
	`, description, priority, status, req.EstimatedCost.Value, req.ActualCost.Value, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Maintenance.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui tiket maintenance")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tiket maintenance tidak ditemukan")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Tiket maintenance berhasil diperbarui", fiber.Map{"id": strconv.FormatInt(id, 10), "status": status}, nil)
}