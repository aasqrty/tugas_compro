package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/middleware"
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
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return fmt.Errorf("angka desimal tidak valid")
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

type CancelMaintenanceRequest struct {
	Reason       string `json:"reason"`
	CancelReason string `json:"cancelReason"`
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
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		if p := c.Params("id"); p != "" {
			if paramID, err := strconv.ParseInt(p, 10, 64); err != nil || paramID != assignedID {
				return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke data pemeliharaan properti lain")
			}
		}
		propertyID = assignedID
	} else if p := c.Params("id"); p != "" {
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
	searchPattern := "%" + escapeSQLLike(search) + "%"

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

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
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
		  AND (@p3 = 0 OR mr.PropertyId = @p3)
	`, id, tenantID, staffPropID)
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
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		propertyID = assignedID
	} else {
		if p := c.Params("id"); p != "" {
			propertyID, _ = strconv.ParseInt(p, 10, 64)
		}
		if propertyID == 0 && req.UnitID.Value != nil && *req.UnitID.Value > 0 {
			_ = h.DB.Get(&propertyID, `SELECT PropertyId FROM dbo.Unit WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, *req.UnitID.Value, tenantID)
		}
		if propertyID == 0 && req.FacilityID.Value != nil && *req.FacilityID.Value > 0 {
			_ = h.DB.Get(&propertyID, `SELECT PropertyId FROM dbo.Facility WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, *req.FacilityID.Value, tenantID)
		}
		if propertyID == 0 {
			_ = h.DB.Get(&propertyID, `SELECT TOP 1 PropertyId FROM dbo.Property WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY PropertyId ASC`, tenantID)
		}
	}

	var facilityName *string
	var unitCode *string
	unitIDPtr := req.UnitID.Value
	if unitIDPtr != nil && *unitIDPtr == 0 {
		unitIDPtr = nil
	}
	facilityIDPtr := req.FacilityID.Value
	if facilityIDPtr != nil && *facilityIDPtr == 0 {
		facilityIDPtr = nil
	}

	// Validasi lintas-hierarki: Unit harus milik PropertyId yang sama
	if unitIDPtr != nil {
		var unitInfo struct {
			PropertyID int64  `db:"PropertyId"`
			UnitCode   string `db:"UnitCode"`
		}
		if err := h.DB.Get(&unitInfo, `
			SELECT PropertyId, UnitCode
			FROM dbo.Unit
			WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, *unitIDPtr, tenantID); err != nil || unitInfo.PropertyID != propertyID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak termasuk dalam properti aktif")
		}
		unitCode = &unitInfo.UnitCode
	}

	// Validasi lintas-hierarki: Facility harus milik PropertyId yang sama,
	// dan bila UnitId juga diisi maka Facility.UnitId harus NULL atau sama dengan UnitId
	if facilityIDPtr != nil {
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
		`, *facilityIDPtr, tenantID); err != nil || facInfo.PropertyID != propertyID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Fasilitas tidak ditemukan pada properti aktif")
		}
		if unitIDPtr != nil && facInfo.UnitID != nil && *facInfo.UnitID != *unitIDPtr {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Fasilitas yang dipilih terikat pada unit lain dan tidak sesuai dengan unit yang dipilih")
		}
		facilityName = &facInfo.FacilityName
		if unitIDPtr == nil {
			unitIDPtr = facInfo.UnitID
			unitCode = facInfo.UnitCode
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

	var maxReqID int64
	_ = h.DB.Get(&maxReqID, `SELECT COALESCE(MAX(RequestId), 0) FROM dbo.MaintenanceRequest WHERE TenantId = @p1`, tenantID)
	reqNumber := nextUniqueCode(
		h.DB,
		`SELECT COUNT(1) FROM dbo.MaintenanceRequest WHERE TenantId = @p1 AND RequestNumber = @p2`,
		tenantID,
		fmt.Sprintf("MNT-%s-", time.Now().Format("200601")),
		4,
		maxReqID,
	)

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.MaintenanceRequest (
			TenantId, PropertyId, UnitId, FacilityId, RequestNumber,
			Description, Priority, Status, EstimatedCost, ActualCost, CreatedBy
		)
		OUTPUT INSERTED.RequestId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, @p11)
	`, tenantID, propertyID, unitIDPtr, facilityIDPtr, reqNumber,
		description, priority, status, req.EstimatedCost.Value, req.ActualCost.Value, userID)
	if err != nil {
		log.Println("SQL ERROR Maintenance.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat tiket pemeliharaan. Periksa kembali status dan data lokasi yang dipilih.")
	}

	today := time.Now().Format("2006-01-02")
	return models.SendSuccess(c, fiber.StatusCreated, "Tiket maintenance berhasil dibuat", fiber.Map{
		"id":            strconv.FormatInt(newID, 10),
		"propertyId":    strconv.FormatInt(propertyID, 10),
		"unitId":        formatIDPtr(unitIDPtr),
		"unitCode":      unitCode,
		"facilityId":    formatIDPtr(facilityIDPtr),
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

	var rawMap map[string]any
	_ = json.Unmarshal(c.Body(), &rawMap)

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

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
	}

	var existing struct {
		PropertyID int64  `db:"PropertyId"`
		UnitID     *int64 `db:"UnitId"`
		FacilityID *int64 `db:"FacilityId"`
		Status     string `db:"Status"`
	}
	if err := h.DB.Get(&existing, `
		SELECT PropertyId, UnitId, FacilityId, Status
		FROM dbo.MaintenanceRequest
		WHERE RequestId = @p1 AND TenantId = @p2
		  AND (@p3 = 0 OR PropertyId = @p3)
	`, id, tenantID, staffPropID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tiket maintenance tidak ditemukan")
	}

	upperExisting := strings.ToUpper(strings.TrimSpace(existing.Status))
	if upperExisting == "RESOLVED" || upperExisting == "CLOSED" || upperExisting == "CANCELLED" {
		return models.SendError(c, fiber.StatusConflict, "INVALID_STATUS_TRANSITION", "Tiket pemeliharaan yang sudah selesai atau dibatalkan tidak dapat diubah lagi")
	}

	if int64(req.PropertyID) > 0 && int64(req.PropertyID) != existing.PropertyID {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Properti tiket maintenance tidak sesuai")
	}

	effectiveUnitID := existing.UnitID
	effectiveFacilityID := existing.FacilityID
	_, hasUnitKey := rawMap["unitId"]
	_, hasFacilityKey := rawMap["facilityId"]

	if hasUnitKey {
		if req.UnitID.Value == nil || *req.UnitID.Value == 0 {
			effectiveUnitID = nil
		} else {
			var unitPropID int64
			if err := h.DB.Get(&unitPropID, `
				SELECT PropertyId FROM dbo.Unit
				WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0
			`, *req.UnitID.Value, tenantID); err != nil || unitPropID != existing.PropertyID {
				return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak termasuk dalam properti tiket ini")
			}
			effectiveUnitID = req.UnitID.Value
		}
	}

	if hasFacilityKey {
		if req.FacilityID.Value == nil || *req.FacilityID.Value == 0 {
			effectiveFacilityID = nil
		} else {
			var facInfo struct {
				PropertyID int64  `db:"PropertyId"`
				UnitID     *int64 `db:"UnitId"`
			}
			if err := h.DB.Get(&facInfo, `
				SELECT PropertyId, UnitId FROM dbo.Facility
				WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 0
			`, *req.FacilityID.Value, tenantID); err != nil || facInfo.PropertyID != existing.PropertyID {
				return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Fasilitas yang dipilih tidak termasuk dalam properti tiket ini")
			}
			effectiveFacilityID = req.FacilityID.Value
			if !hasUnitKey && effectiveUnitID == nil && facInfo.UnitID != nil {
				effectiveUnitID = facInfo.UnitID
			}
		}
	}

	if (hasUnitKey || hasFacilityKey) && effectiveUnitID != nil && effectiveFacilityID != nil {
		var facInfo struct {
			PropertyID int64  `db:"PropertyId"`
			UnitID     *int64 `db:"UnitId"`
		}
		if err := h.DB.Get(&facInfo, `
			SELECT PropertyId, UnitId FROM dbo.Facility
			WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, *effectiveFacilityID, tenantID); err != nil || facInfo.PropertyID != existing.PropertyID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Fasilitas tidak ditemukan pada properti tiket ini")
		}
		if facInfo.UnitID != nil && *facInfo.UnitID != *effectiveUnitID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Fasilitas yang dipilih terikat pada unit lain dan tidak sesuai dengan unit tiket ini")
		}
	}

	// Perubahan Status akan otomatis dicatat oleh trigger trg_MaintenanceRequest_LogStatusChange
	res, err := h.DB.Exec(`
		UPDATE dbo.MaintenanceRequest
		SET Description = COALESCE(NULLIF(@p1, ''), Description),
		    Priority = COALESCE(NULLIF(@p2, ''), Priority),
		    Status = COALESCE(NULLIF(@p3, ''), Status),
		    EstimatedCost = COALESCE(@p4, EstimatedCost),
		    ActualCost = COALESCE(@p5, ActualCost),
		    UnitId = @p6,
		    FacilityId = @p7,
		    CompletedDate = CASE
		        WHEN COALESCE(NULLIF(@p3, ''), Status) = 'RESOLVED' THEN COALESCE(CompletedDate, SYSDATETIME())
		        ELSE CompletedDate
		    END,
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p8
		WHERE RequestId = @p9 AND TenantId = @p10
		  AND (@p11 = 0 OR PropertyId = @p11)
	`, description, priority, status, req.EstimatedCost.Value, req.ActualCost.Value, effectiveUnitID, effectiveFacilityID, userID, id, tenantID, staffPropID)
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

func (h *MaintenanceHandler) Cancel(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tiket pemeliharaan tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat membatalkan tiket pemeliharaan")
	}

	var req CancelMaintenanceRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = strings.TrimSpace(req.CancelReason)
	}
	if len([]rune(reason)) < 3 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Alasan pembatalan wajib diisi minimal 3 karakter")
	}

	var meta struct {
		RequestNumber string `db:"RequestNumber"`
		PropertyID    int64  `db:"PropertyId"`
		UnitID        *int64 `db:"UnitId"`
		FacilityID    *int64 `db:"FacilityId"`
		Description   string `db:"Description"`
		Status        string `db:"Status"`
	}
	if err := h.DB.Get(&meta, `
		SELECT RequestNumber, PropertyId, UnitId, FacilityId, COALESCE(Description, '') AS Description, Status
		FROM dbo.MaintenanceRequest
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tiket pemeliharaan tidak ditemukan")
	}

	upperStatus := strings.ToUpper(strings.TrimSpace(meta.Status))
	if upperStatus == "RESOLVED" || upperStatus == "CLOSED" || upperStatus == "CANCELLED" {
		return models.SendError(c, fiber.StatusConflict, "INVALID_STATUS_TRANSITION", "Tiket pemeliharaan yang sudah selesai atau dibatalkan tidak dapat dibatalkan lagi")
	}

	updatedDesc := strings.TrimSpace(meta.Description)
	if updatedDesc != "" {
		updatedDesc = fmt.Sprintf("%s [BATAL: %s]", updatedDesc, reason)
	} else {
		updatedDesc = fmt.Sprintf("[BATAL: %s]", reason)
	}

	// Perubahan Status ke CANCELLED akan otomatis dicatat oleh trigger trg_MaintenanceRequest_LogStatusChange
	if _, err := h.DB.Exec(`
		UPDATE dbo.MaintenanceRequest
		SET Status = 'CANCELLED',
		    Description = @p1,
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p2
		WHERE RequestId = @p3 AND TenantId = @p4
	`, updatedDesc, userID, id, tenantID); err != nil {
		log.Println("SQL ERROR Maintenance.Cancel:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membatalkan tiket pemeliharaan (pastikan constraint Status mendukung 'CANCELLED')")
	}

	LogAudit(h.DB, tenantID, &userID, "MaintenanceRequest", &id, "CANCEL", fiber.Map{
		"requestNumber": meta.RequestNumber,
		"propertyId":    meta.PropertyID,
		"unitId":        meta.UnitID,
		"facilityId":    meta.FacilityID,
		"description":   meta.Description,
		"status":        meta.Status,
	}, fiber.Map{
		"requestNumber": meta.RequestNumber,
		"propertyId":    meta.PropertyID,
		"unitId":        meta.UnitID,
		"facilityId":    meta.FacilityID,
		"description":   updatedDesc,
		"status":        "CANCELLED",
		"cancelReason":  reason,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Tiket pemeliharaan berhasil dibatalkan (CANCELLED)", fiber.Map{
		"id":          strconv.FormatInt(id, 10),
		"status":      "CANCELLED",
		"description": updatedDesc,
	}, nil)
}

func (h *MaintenanceHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tiket pemeliharaan tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat menghapus tiket pemeliharaan")
	}

	var meta struct {
		RequestNumber string `db:"RequestNumber"`
		PropertyID    int64  `db:"PropertyId"`
		UnitID        *int64 `db:"UnitId"`
		FacilityID    *int64 `db:"FacilityId"`
		Status        string `db:"Status"`
	}
	if err := h.DB.Get(&meta, `
		SELECT RequestNumber, PropertyId, UnitId, FacilityId, Status
		FROM dbo.MaintenanceRequest
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tiket pemeliharaan tidak ditemukan")
	}

	upperStatus := strings.ToUpper(strings.TrimSpace(meta.Status))
	if upperStatus != "RESOLVED" && upperStatus != "CLOSED" && upperStatus != "CANCELLED" {
		return models.SendError(c, fiber.StatusConflict, "MAINTENANCE_ACTIVE", "Tiket pemeliharaan masih berjalan. Selesaikan (RESOLVED) atau batalkan (CANCELLED) terlebih dahulu sebelum menghapus.")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi hapus tiket pemeliharaan")
	}
	defer tx.Rollback()

	if _, err := tx.Exec(`
		DELETE FROM dbo.MaintenanceStatusHistory
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		log.Println("SQL ERROR Maintenance.Delete history:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Gagal menghapus riwayat status tiket pemeliharaan.")
	}

	if _, err := tx.Exec(`
		DELETE FROM dbo.MaintenanceRequest
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		log.Println("SQL ERROR Maintenance.Delete request:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Tiket pemeliharaan tidak dapat dihapus karena masih terhubung dengan data lain.")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyelesaikan penghapusan tiket pemeliharaan")
	}

	LogAudit(h.DB, tenantID, &userID, "MaintenanceRequest", &id, "HARD_DELETE", fiber.Map{
		"requestNumber": meta.RequestNumber,
		"propertyId":    meta.PropertyID,
		"unitId":        meta.UnitID,
		"facilityId":    meta.FacilityID,
		"status":        meta.Status,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Tiket pemeliharaan beserta riwayat statusnya berhasil dihapus permanen", nil, nil)
}