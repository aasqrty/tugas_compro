package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"
	"pms-daun-air-backend/internal/storage"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type StaffRequestHandler struct {
	DB *sqlx.DB
}

type StaffRequestRow struct {
	RequestID      StringID  `db:"RequestId" json:"id"`
	TenantID       StringID  `db:"TenantId" json:"tenantId"`
	PropertyID     StringID  `db:"PropertyId" json:"propertyId"`
	PropertyName   string    `db:"PropertyName" json:"propertyName"`
	RequestedBy    StringID  `db:"RequestedBy" json:"requestedBy"`
	RequesterName  string    `db:"RequesterName" json:"requesterName"`
	EntityType     string    `db:"EntityType" json:"entityType"`
	ActionType     string    `db:"ActionType" json:"actionType"`
	TargetEntityID *StringID `db:"TargetEntityId" json:"targetEntityId,omitempty"`
	Summary        string    `db:"Summary" json:"summary"`
	PayloadJson    string    `db:"PayloadJson" json:"payloadJson"`
	Status         string    `db:"Status" json:"status"`
	ReviewedBy     *StringID `db:"ReviewedBy" json:"reviewedBy,omitempty"`
	ReviewerName   *string   `db:"ReviewerName" json:"reviewerName,omitempty"`
	ReviewedDate   *string   `db:"ReviewedDate" json:"reviewedDate,omitempty"`
	ReviewNote     *string   `db:"ReviewNote" json:"reviewNote,omitempty"`
	CreatedDate    string    `db:"CreatedDate" json:"createdDate"`
}

type CreateStaffRequestPayload struct {
	PropertyID     FlexInt64       `json:"propertyId"`
	EntityType     string          `json:"entityType"`
	ActionType     string          `json:"actionType"`
	TargetEntityID *FlexInt64      `json:"targetEntityId"`
	Summary        string          `json:"summary"`
	Payload        json.RawMessage `json:"payload"`
}

type ReviewStaffRequestPayload struct {
	Decision   string `json:"decision"` // ACCEPTED | REJECTED
	ReviewNote string `json:"reviewNote"`
}

type staffMaintenancePayload struct {
	MaintenanceRequestPayload
	ID        FlexInt64 `json:"id"`
	RequestID FlexInt64 `json:"requestId"`
}

func (h *StaffRequestHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	status := strings.TrimSpace(strings.ToUpper(c.Query("status", "")))
	entityType := strings.TrimSpace(strings.ToUpper(c.Query("entityType", "")))

	var propertyID int64
	var requesterFilter int64

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		propertyID = assignedID
		requesterFilter = userID
	} else if q := c.Query("propertyId"); q != "" {
		propertyID, _ = strconv.ParseInt(q, 10, 64)
	}

	var items []StaffRequestRow
	err := h.DB.Select(&items, `
		SELECT sr.RequestId, sr.TenantId, sr.PropertyId, p.PropertyName,
		       sr.RequestedBy, uReq.Username AS RequesterName,
		       sr.EntityType, sr.ActionType, sr.TargetEntityId,
		       sr.Summary, sr.PayloadJson, sr.Status,
		       sr.ReviewedBy, uRev.Username AS ReviewerName,
		       CASE WHEN sr.ReviewedDate IS NOT NULL THEN CONVERT(VARCHAR(19), sr.ReviewedDate, 120) END AS ReviewedDate,
		       sr.ReviewNote,
		       CONVERT(VARCHAR(19), sr.CreatedDate, 120) AS CreatedDate
		FROM dbo.StaffRequest sr
		INNER JOIN dbo.Property p ON sr.PropertyId = p.PropertyId
		INNER JOIN dbo.[User] uReq ON sr.RequestedBy = uReq.UserId
		LEFT JOIN dbo.[User] uRev ON sr.ReviewedBy = uRev.UserId
		WHERE sr.TenantId = @p1
		  AND (@p2 = 0 OR sr.PropertyId = @p2)
		  AND (@p3 = 0 OR sr.RequestedBy = @p3)
		  AND (@p4 = '' OR sr.Status = @p4)
		  AND (@p5 = '' OR sr.EntityType = @p5)
		ORDER BY CASE WHEN sr.Status = 'PENDING' THEN 0 ELSE 1 END, sr.RequestId DESC
	`, tenantID, propertyID, requesterFilter, status, entityType)
	if err != nil {
		log.Println("SQL ERROR StaffRequest.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar request")
	}
	if items == nil {
		items = []StaffRequestRow{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar request berhasil dimuat", items, nil)
}

func (h *StaffRequestHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req CreateStaffRequestPayload
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	entityType := strings.TrimSpace(strings.ToUpper(req.EntityType))
	actionType := strings.TrimSpace(strings.ToUpper(req.ActionType))
	if actionType == "" {
		actionType = "CREATE"
	}
	switch actionType {
	case "CREATE", "UPDATE", "RESOLVE":
	default:
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "ActionType tidak didukung")
	}

	summary := strings.TrimSpace(req.Summary)
	payloadStr := strings.TrimSpace(string(req.Payload))

	switch entityType {
	case "CUSTOMER", "CONTRACT", "STAY_CHECKIN", "STAY_CHECKOUT", "COMPLAINT", "MAINTENANCE":
	default:
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "EntityType tidak didukung")
	}

	if summary == "" || payloadStr == "" || payloadStr == "null" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Ringkasan (summary) dan data payload wajib diisi")
	}

	propertyID := int64(req.PropertyID)
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		propertyID = assignedID
	}
	if propertyID <= 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "PropertyId wajib diisi")
	}

	var propExists int
	if err := h.DB.Get(&propExists, `
		SELECT COUNT(1) FROM dbo.Property
		WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, propertyID, tenantID); err != nil || propExists == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_PROPERTY", "Properti pengajuan tidak ditemukan")
	}

	var targetID *int64
	if req.TargetEntityID != nil && int64(*req.TargetEntityID) > 0 {
		v := int64(*req.TargetEntityID)
		targetID = &v
	}

	if err := h.validateRequestPropertyScope(tenantID, propertyID, entityType, actionType, targetID, payloadStr); err != nil {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", err.Error())
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.StaffRequest (
			TenantId, PropertyId, RequestedBy, EntityType, ActionType,
			TargetEntityId, Summary, PayloadJson, Status
		)
		OUTPUT INSERTED.RequestId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, 'PENDING')
	`, tenantID, propertyID, userID, entityType, actionType, targetID, summary, payloadStr)
	if err != nil {
		log.Println("SQL ERROR StaffRequest.Create:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mengajukan request")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Request berhasil diajukan dan menunggu persetujuan Admin", fiber.Map{
		"id":         strconv.FormatInt(newID, 10),
		"propertyId": strconv.FormatInt(propertyID, 10),
		"entityType": entityType,
		"actionType": actionType,
		"summary":    summary,
		"status":     "PENDING",
	}, nil)
}

func (h *StaffRequestHandler) validateRequestPropertyScope(
	tenantID, propertyID int64,
	entityType, actionType string,
	targetID *int64,
	payloadJSON string,
) error {
	switch entityType {
	case "CONTRACT":
		var req ContractRequest
		if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
			return fmt.Errorf("payload kontrak tidak valid")
		}
		var unitPropID int64
		if err := h.DB.Get(&unitPropID, `
			SELECT PropertyId FROM dbo.Unit
			WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, int64(req.UnitID), tenantID); err != nil || unitPropID != propertyID {
			return fmt.Errorf("unit yang diajukan tidak termasuk dalam properti Anda")
		}

	case "STAY_CHECKIN":
		var req StayCheckInRequest
		if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
			return fmt.Errorf("payload check-in tidak valid")
		}
		var contractPropID int64
		if err := h.DB.Get(&contractPropID, `
			SELECT PropertyId FROM dbo.RentalContract
			WHERE ContractId = @p1 AND TenantId = @p2
		`, int64(req.ContractID), tenantID); err != nil || contractPropID != propertyID {
			return fmt.Errorf("kontrak check-in tidak termasuk dalam properti Anda")
		}

	case "STAY_CHECKOUT":
		var req struct {
			StayID FlexInt64 `json:"stayId"`
		}
		_ = json.Unmarshal([]byte(payloadJSON), &req)
		stayID := int64(req.StayID)
		if stayID == 0 && targetID != nil {
			stayID = *targetID
		}
		var stayPropID int64
		err := h.DB.Get(&stayPropID, `
			SELECT rc.PropertyId
			FROM dbo.Stay s
			INNER JOIN dbo.RentalContract rc ON s.ContractId = rc.ContractId
			WHERE s.StayId = @p1 AND s.TenantId = @p2
		`, stayID, tenantID)
		if err != nil || stayPropID != propertyID {
			return fmt.Errorf("data masa inap tidak termasuk dalam properti Anda")
		}

	case "COMPLAINT":
		if (actionType == "RESOLVE" || actionType == "UPDATE") && targetID != nil {
			var compPropID int64
			if err := h.DB.Get(&compPropID, `
				SELECT PropertyId FROM dbo.Complaint
				WHERE ComplaintId = @p1 AND TenantId = @p2
			`, *targetID, tenantID); err != nil || compPropID != propertyID {
				return fmt.Errorf("keluhan target tidak termasuk dalam properti Anda")
			}
		}

	case "MAINTENANCE":
		var req staffMaintenancePayload
		if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
			return fmt.Errorf("payload maintenance tidak valid")
		}
		if actionType == "UPDATE" || actionType == "RESOLVE" {
			maintID := int64(req.RequestID)
			if maintID == 0 {
				maintID = int64(req.ID)
			}
			if maintID == 0 && targetID != nil {
				maintID = *targetID
			}
			var maintPropID int64
			if err := h.DB.Get(&maintPropID, `
				SELECT PropertyId FROM dbo.MaintenanceRequest
				WHERE RequestId = @p1 AND TenantId = @p2
			`, maintID, tenantID); err != nil || maintPropID != propertyID {
				return fmt.Errorf("tiket maintenance tidak termasuk dalam properti Anda")
			}
		} else {
			var facUnitID *int64
			if req.FacilityID.Value != nil && *req.FacilityID.Value > 0 {
				var facInfo struct {
					PropertyID int64  `db:"PropertyId"`
					UnitID     *int64 `db:"UnitId"`
				}
				if err := h.DB.Get(&facInfo, `
					SELECT PropertyId, UnitId FROM dbo.Facility
					WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 0
				`, *req.FacilityID.Value, tenantID); err != nil || facInfo.PropertyID != propertyID {
					return fmt.Errorf("fasilitas yang dipilih tidak termasuk dalam properti Anda")
				}
				facUnitID = facInfo.UnitID
			}
			if req.UnitID.Value != nil && *req.UnitID.Value > 0 {
				var unitPropID int64
				if err := h.DB.Get(&unitPropID, `
					SELECT PropertyId FROM dbo.Unit
					WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0
				`, *req.UnitID.Value, tenantID); err != nil || unitPropID != propertyID {
					return fmt.Errorf("unit yang dipilih tidak termasuk dalam properti Anda")
				}
				if facUnitID != nil && *facUnitID != *req.UnitID.Value {
					return fmt.Errorf("fasilitas yang dipilih tidak sesuai dengan unit yang dipilih")
				}
			}
		}
	}
	return nil
}

func (h *StaffRequestHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID request tidak valid")
	}

	var meta struct {
		PropertyID  int64  `db:"PropertyId"`
		RequestedBy int64  `db:"RequestedBy"`
		EntityType  string `db:"EntityType"`
		ActionType  string `db:"ActionType"`
		Summary     string `db:"Summary"`
		Status      string `db:"Status"`
	}
	if err := h.DB.Get(&meta, `
		SELECT PropertyId, RequestedBy, EntityType, ActionType, Summary, Status
		FROM dbo.StaffRequest
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Request tidak ditemukan")
	}

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok || meta.PropertyID != assignedID || meta.RequestedBy != userID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Anda hanya dapat menghapus request milik Anda sendiri")
		}
		if meta.Status != "PENDING" {
			return models.SendError(c, fiber.StatusConflict, "ALREADY_PROCESSED", "Request yang sudah disetujui atau ditolak Admin tidak dapat dihapus")
		}
	}

	res, err := h.DB.Exec(`
		DELETE FROM dbo.StaffRequest
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR StaffRequest.Delete:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus request")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Request tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "StaffRequest", &id, "HARD_DELETE", fiber.Map{
		"propertyId": meta.PropertyID,
		"entityType": meta.EntityType,
		"actionType": meta.ActionType,
		"summary":    meta.Summary,
		"status":     meta.Status,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Riwayat pengajuan staff berhasil dihapus permanen", nil, nil)
}

func (h *StaffRequestHandler) Review(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	adminID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID request tidak valid")
	}

	var body ReviewStaffRequestPayload
	if err := c.Bind().Body(&body); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	decision := strings.TrimSpace(strings.ToUpper(body.Decision))
	if decision != "ACCEPTED" && decision != "REJECTED" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Decision harus ACCEPTED atau REJECTED")
	}
	reviewNote := strings.TrimSpace(body.ReviewNote)

	var sr struct {
		RequestID      int64  `db:"RequestId"`
		PropertyID     int64  `db:"PropertyId"`
		RequestedBy    int64  `db:"RequestedBy"`
		EntityType     string `db:"EntityType"`
		ActionType     string `db:"ActionType"`
		TargetEntityID *int64 `db:"TargetEntityId"`
		PayloadJson    string `db:"PayloadJson"`
		Status         string `db:"Status"`
	}
	if err := h.DB.Get(&sr, `
		SELECT RequestId, PropertyId, RequestedBy, EntityType, ActionType, TargetEntityId, PayloadJson, Status
		FROM dbo.StaffRequest
		WHERE RequestId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Request tidak ditemukan")
	}

	if sr.Status != "PENDING" {
		return models.SendError(c, fiber.StatusConflict, "ALREADY_REVIEWED", "Request ini sudah direview sebelumnya")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi review")
	}
	defer tx.Rollback()

	if decision == "ACCEPTED" {
		if err := h.executeApprovedRequest(tx, tenantID, adminID, sr.PropertyID, sr.EntityType, sr.ActionType, sr.TargetEntityID, sr.PayloadJson); err != nil {
			log.Println("EXEC ERROR StaffRequest.Review:", err)
			return models.SendError(c, fiber.StatusConflict, "EXECUTION_FAILED", err.Error())
		}
	}

	_, err = tx.Exec(`
		UPDATE dbo.StaffRequest
		SET Status = @p1,
		    ReviewedBy = @p2,
		    ReviewedDate = SYSDATETIME(),
		    ReviewNote = NULLIF(@p3, '')
		WHERE RequestId = @p4 AND TenantId = @p5
	`, decision, adminID, reviewNote, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR StaffRequest.Review Update:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan hasil review")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyelesaikan transaksi review")
	}

	LogAudit(h.DB, tenantID, &adminID, "StaffRequest", &id, "REVIEW_"+decision, fiber.Map{
		"status":     sr.Status,
		"propertyId": sr.PropertyID,
		"entityType": sr.EntityType,
		"actionType": sr.ActionType,
	}, fiber.Map{
		"status":     decision,
		"propertyId": sr.PropertyID,
		"entityType": sr.EntityType,
		"actionType": sr.ActionType,
		"reviewNote": reviewNote,
	}, c.IP())

	msg := "Request berhasil ditolak (REJECTED)"
	if decision == "ACCEPTED" {
		msg = "Request berhasil disetujui (ACCEPTED) dan data utama telah diperbarui"
	}

	return models.SendSuccess(c, fiber.StatusOK, msg, fiber.Map{
		"id":         strconv.FormatInt(id, 10),
		"status":     decision,
		"reviewNote": reviewNote,
	}, nil)
}

func (h *StaffRequestHandler) executeApprovedRequest(
	tx *sqlx.Tx,
	tenantID, adminID, propertyID int64,
	entityType, actionType string,
	targetID *int64,
	payloadJSON string,
) error {
	switch entityType {
	case "CUSTOMER":
		return h.execCustomer(tx, tenantID, adminID, payloadJSON)
	case "CONTRACT":
		return h.execContract(tx, tenantID, adminID, propertyID, payloadJSON)
	case "STAY_CHECKIN":
		return h.execStayCheckIn(tx, tenantID, adminID, propertyID, payloadJSON)
	case "STAY_CHECKOUT":
		return h.execStayCheckOut(tx, tenantID, adminID, propertyID, targetID, payloadJSON)
	case "COMPLAINT":
		return h.execComplaint(tx, tenantID, adminID, propertyID, actionType, targetID, payloadJSON)
	case "MAINTENANCE":
		return h.execMaintenance(tx, tenantID, adminID, propertyID, actionType, targetID, payloadJSON)
	default:
		return fmt.Errorf("tipe entitas %s tidak dikenal", entityType)
	}
}

func nextUniqueCustomerCode(tx *sqlx.Tx, tenantID int64, seqHint *int64) string {
	code := nextUniqueCode(
		tx,
		`SELECT COUNT(1) FROM dbo.Customer WHERE TenantId = @p1 AND CustomerCode = @p2`,
		tenantID,
		"CUST-",
		4,
		*seqHint,
	)
	*seqHint++
	return code
}

func (h *StaffRequestHandler) execCustomer(tx *sqlx.Tx, tenantID, adminID int64, payloadJSON string) error {
	var req CustomerRequest
	if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
		return fmt.Errorf("payload penghuni tidak valid")
	}

	fullName := strings.TrimSpace(req.FullName)
	if fullName == "" {
		fullName = strings.TrimSpace(req.Name)
	}
	phone := strings.TrimSpace(req.Phone)
	if phone == "" {
		phone = strings.TrimSpace(req.PhoneNumber)
	}
	idType := strings.TrimSpace(strings.ToUpper(req.IdentityType))
	if idType == "" {
		idType = strings.TrimSpace(strings.ToUpper(req.IDType))
	}
	if idType == "" {
		idType = "KTP"
	}
	idNumber := strings.TrimSpace(req.IdentityNumber)
	if idNumber == "" {
		idNumber = strings.TrimSpace(req.IDNumber)
	}
	if fullName == "" || phone == "" || idNumber == "" {
		return fmt.Errorf("nama, telepon, dan nomor identitas wajib diisi")
	}

	code := strings.TrimSpace(req.CustomerCode)
	if code == "" {
		code = strings.TrimSpace(req.Code)
	}
	if code == "" {
		var maxSeq int64
		_ = tx.Get(&maxSeq, `SELECT COALESCE(MAX(CustomerId), 0) FROM dbo.Customer WHERE TenantId = @p1`, tenantID)
		code = nextUniqueCustomerCode(tx, tenantID, &maxSeq)
	}

	var newID int64
	err := tx.Get(&newID, `
		INSERT INTO dbo.Customer (TenantId, CustomerCode, FullName, IdentityType, IdentityNumber, Email, Phone, Address, CustomerType, Status, IsDeleted, CreatedBy)
		OUTPUT INSERTED.CustomerId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, 'INDIVIDUAL', 'ACTIVE', 0, @p9)
	`, tenantID, code, fullName, idType, idNumber, req.Email, phone, req.Address, adminID)
	if err != nil {
		return fmt.Errorf("gagal menyimpan data penghuni (kode atau nomor identitas mungkin sudah terdaftar)")
	}

	if strings.TrimSpace(req.EmergencyContactName) != "" && strings.TrimSpace(req.EmergencyContactPhone) != "" {
		rel := strings.TrimSpace(req.EmergencyContactRelation)
		if rel == "" {
			rel = "Keluarga"
		}
		if _, err := tx.Exec(`
			INSERT INTO dbo.EmergencyContact (TenantId, CustomerId, ContactName, Relationship, Phone, Priority, IsActive)
			VALUES (@p1, @p2, @p3, @p4, @p5, 1, 1)
		`, tenantID, newID, strings.TrimSpace(req.EmergencyContactName), rel, strings.TrimSpace(req.EmergencyContactPhone)); err != nil {
			return fmt.Errorf("gagal menyimpan kontak darurat penghuni")
		}
	}
	return nil
}

func (h *StaffRequestHandler) execContract(tx *sqlx.Tx, tenantID, adminID, propertyID int64, payloadJSON string) error {
	var req ContractRequest
	if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
		return fmt.Errorf("payload kontrak tidak valid")
	}

	unitID := int64(req.UnitID)
	startDate := strings.TrimSpace(req.StartDate)
	endDate := strings.TrimSpace(req.EndDate)
	if len(startDate) >= 10 {
		startDate = startDate[:10]
	}
	if len(endDate) >= 10 {
		endDate = endDate[:10]
	}
	if unitID == 0 || startDate == "" || endDate == "" || endDate < startDate {
		return fmt.Errorf("data unit atau rentang tanggal kontrak tidak valid")
	}

	var unitInfo struct {
		PropertyID       int64   `db:"PropertyId"`
		PropertyName     string  `db:"PropertyName"`
		PropertyDeleted  bool    `db:"PropertyDeleted"`
		BuildingDeleted  bool    `db:"BuildingDeleted"`
		PropertyTypeCode string  `db:"PropertyTypeCode"`
		PropertyTypeName string  `db:"PropertyTypeName"`
		UnitStatus       string  `db:"UnitStatus"`
		BaseRent         float64 `db:"BaseRent"`
	}
	if err := tx.Get(&unitInfo, `
		SELECT u.PropertyId, p.PropertyName,
		       p.IsDeleted AS PropertyDeleted,
		       CAST(CASE WHEN b.IsDeleted = 1 THEN 1 ELSE 0 END AS BIT) AS BuildingDeleted,
		       COALESCE(pt.PropertyTypeCode, '') AS PropertyTypeCode,
		       COALESCE(pt.PropertyTypeName, '') AS PropertyTypeName,
		       u.Status AS UnitStatus, u.BaseRent
		FROM dbo.Unit u
		INNER JOIN dbo.Property p ON u.PropertyId = p.PropertyId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		LEFT JOIN dbo.PropertyType pt ON p.PropertyTypeId = pt.PropertyTypeId
		WHERE u.UnitId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0
	`, unitID, tenantID); err != nil {
		return fmt.Errorf("unit tidak ditemukan")
	}
	if unitInfo.PropertyID != propertyID {
		return fmt.Errorf("unit tidak termasuk dalam properti pada request ini")
	}
	if unitInfo.PropertyDeleted || unitInfo.BuildingDeleted {
		return fmt.Errorf("unit berada pada properti atau gedung yang sedang berada di Tempat Sampah")
	}
	if strings.EqualFold(unitInfo.UnitStatus, "OCCUPIED") {
		return fmt.Errorf("kamar sedang dihuni oleh kontrak aktif lain")
	}
	if strings.EqualFold(unitInfo.UnitStatus, "MAINTENANCE") {
		return fmt.Errorf("kamar sedang dalam pemeliharaan (Maintenance) dan belum dapat disewakan")
	}

	isVilla := isVillaPropertyType(unitInfo.PropertyTypeCode, unitInfo.PropertyTypeName, unitInfo.PropertyName)
	freq := strings.TrimSpace(strings.ToUpper(req.PaymentFrequency))
	if isVilla {
		if freq == "" {
			freq = "DAILY"
		}
		if freq != "DAILY" {
			return fmt.Errorf("properti tipe Villa hanya mendukung periode kontrak Harian (DAILY)")
		}
	} else {
		if freq == "" {
			freq = "MONTHLY"
		}
		if freq != "MONTHLY" && freq != "YEARLY" {
			return fmt.Errorf("properti tipe Guest House / Kos hanya mendukung periode kontrak Bulanan (MONTHLY) atau Tahunan (YEARLY)")
		}
	}

	rentAmount := float64(req.RentAmount)
	if rentAmount <= 0 {
		rentAmount = float64(req.MonthlyRent)
	}
	if rentAmount <= 0 {
		rentAmount = unitInfo.BaseRent
	}
	depositAmount := float64(req.DepositAmount)
	if depositAmount < 0 {
		depositAmount = 0
	}

	type occResolved struct {
		CustomerID int64
		IsPrimary  bool
	}
	var resolved []occResolved
	seen := make(map[int64]bool)

	var maxCustSeq int64
	_ = tx.Get(&maxCustSeq, `SELECT COALESCE(MAX(CustomerId), 0) FROM dbo.Customer WHERE TenantId = @p1`, tenantID)

	if len(req.Occupants) > 0 {
		for idx, occ := range req.Occupants {
			cid := int64(occ.CustomerID)
			if cid > 0 {
				var exists int
				if err := tx.Get(&exists, `
					SELECT COUNT(1) FROM dbo.Customer
					WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0
				`, cid, tenantID); err != nil || exists == 0 {
					return fmt.Errorf("data penghuni ke-%d tidak ditemukan", idx+1)
				}
			} else {
				fullName := strings.TrimSpace(occ.FullName)
				phone := strings.TrimSpace(occ.PhoneNumber)
				if phone == "" {
					phone = strings.TrimSpace(occ.Phone)
				}
				idType := strings.TrimSpace(strings.ToUpper(occ.IdentityType))
				if idType == "" {
					idType = "KTP"
				}
				idNumber := strings.TrimSpace(occ.IdentityNumber)
				if fullName == "" || phone == "" || idNumber == "" {
					return fmt.Errorf("penghuni ke-%d: nama lengkap, nomor telepon, dan nomor identitas wajib diisi", idx+1)
				}

				custCode := nextUniqueCustomerCode(tx, tenantID, &maxCustSeq)
				if err := tx.Get(&cid, `
					INSERT INTO dbo.Customer (TenantId, CustomerCode, FullName, IdentityType, IdentityNumber, Email, Phone, CustomerType, Status, IsDeleted, CreatedBy)
					OUTPUT INSERTED.CustomerId
					VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, 'INDIVIDUAL', 'ACTIVE', 0, @p8)
				`, tenantID, custCode, fullName, idType, idNumber, occ.Email, phone, adminID); err != nil {
					return fmt.Errorf("gagal membuat data penghuni ke-%d (identitas mungkin sudah terdaftar)", idx+1)
				}
			}
			if !seen[cid] {
				seen[cid] = true
				resolved = append(resolved, occResolved{CustomerID: cid, IsPrimary: idx == 0})
			}
		}
	} else if int64(req.PrimaryCustomerID) > 0 {
		primaryID := int64(req.PrimaryCustomerID)
		var exists int
		if err := tx.Get(&exists, `
			SELECT COUNT(1) FROM dbo.Customer
			WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, primaryID, tenantID); err != nil || exists == 0 {
			return fmt.Errorf("pelanggan utama tidak ditemukan")
		}
		resolved = append(resolved, occResolved{CustomerID: primaryID, IsPrimary: true})
	}

	if len(resolved) == 0 {
		return fmt.Errorf("minimal 1 penghuni wajib ada pada kontrak")
	}

	var maxContractID int64
	_ = tx.Get(&maxContractID, `SELECT COALESCE(MAX(ContractId), 0) FROM dbo.RentalContract WHERE TenantId = @p1`, tenantID)
	contractNumber := nextUniqueCode(
		tx,
		`SELECT COUNT(1) FROM dbo.RentalContract WHERE TenantId = @p1 AND ContractNumber = @p2`,
		tenantID,
		fmt.Sprintf("CTR-%s-", time.Now().Format("200601")),
		4,
		maxContractID,
	)

	var contractID int64
	if err := tx.Get(&contractID, `
		DECLARE @Inserted TABLE (ContractId BIGINT);
		INSERT INTO dbo.RentalContract (
			TenantId, PropertyId, UnitId, ContractNumber, StartDate, EndDate,
			RentAmount, DepositAmount, PaymentFrequency, PaymentDueDay, Status, CreatedBy
		)
		OUTPUT INSERTED.ContractId INTO @Inserted
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, 5, 'ACTIVE', @p10);
		SELECT ContractId FROM @Inserted;
	`, tenantID, propertyID, unitID, contractNumber, startDate, endDate, rentAmount, depositAmount, freq, adminID); err != nil {
		return fmt.Errorf("gagal menerbitkan kontrak (kamar mungkin sudah terisi pada tanggal tersebut)")
	}

	for _, r := range resolved {
		bit := 0
		if r.IsPrimary {
			bit = 1
		}
		if _, err := tx.Exec(`
			INSERT INTO dbo.ContractCustomer (ContractId, CustomerId, TenantId, IsPrimary, JoinedDate)
			VALUES (@p1, @p2, @p3, @p4, @p5)
		`, contractID, r.CustomerID, tenantID, bit, startDate); err != nil {
			return fmt.Errorf("gagal menautkan penghuni ke kontrak")
		}
	}

	if _, err := tx.Exec(`
		UPDATE dbo.Unit
		SET Status = 'OCCUPIED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3
	`, adminID, unitID, tenantID); err != nil {
		return fmt.Errorf("gagal memperbarui status ketersediaan unit")
	}

	if _, err := tx.Exec(`
		INSERT INTO dbo.Stay (TenantId, ContractId, CustomerId, UnitId, CheckInDate, Status, CreatedBy)
		VALUES (@p1, @p2, @p3, @p4, @p5, 'ACTIVE', @p6)
	`, tenantID, contractID, resolved[0].CustomerID, unitID, startDate, adminID); err != nil {
		return fmt.Errorf("gagal mencatat masa inap awal kontrak")
	}

	return nil
}

func (h *StaffRequestHandler) execStayCheckIn(tx *sqlx.Tx, tenantID, adminID, propertyID int64, payloadJSON string) error {
	var req StayCheckInRequest
	if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
		return fmt.Errorf("payload check-in tidak valid")
	}
	contractID := int64(req.ContractID)
	customerID := int64(req.CustomerID)
	checkInDate := strings.TrimSpace(req.CheckInDate)
	if len(checkInDate) >= 10 {
		checkInDate = checkInDate[:10]
	}
	if checkInDate == "" {
		checkInDate = time.Now().Format("2006-01-02")
	}
	if contractID == 0 || customerID == 0 {
		return fmt.Errorf("ID kontrak dan penghuni check-in wajib diisi")
	}

	var contractMeta struct {
		UnitID     int64 `db:"UnitId"`
		PropertyID int64 `db:"PropertyId"`
	}
	if err := tx.Get(&contractMeta, `
		SELECT UnitId, PropertyId
		FROM dbo.RentalContract
		WHERE ContractId = @p1 AND TenantId = @p2
	`, contractID, tenantID); err != nil {
		return fmt.Errorf("kontrak tidak ditemukan")
	}
	if contractMeta.PropertyID != propertyID {
		return fmt.Errorf("kontrak tidak termasuk dalam properti pada request ini")
	}

	var memberExists int
	_ = tx.Get(&memberExists, `
		SELECT COUNT(1) FROM dbo.ContractCustomer
		WHERE ContractId = @p1 AND CustomerId = @p2 AND TenantId = @p3
	`, contractID, customerID, tenantID)
	if memberExists == 0 {
		return fmt.Errorf("penghuni tidak terdaftar pada kontrak sewa ini")
	}

	var existingStayID int64
	_ = tx.Get(&existingStayID, `
		SELECT TOP 1 StayId FROM dbo.Stay
		WHERE ContractId = @p1 AND CustomerId = @p2 AND TenantId = @p3 AND CheckOutDate IS NULL AND Status = 'ACTIVE'
		ORDER BY StayId DESC
	`, contractID, customerID, tenantID)

	if existingStayID > 0 {
		if _, err := tx.Exec(`
			UPDATE dbo.Stay
			SET CheckInDate = @p1, Status = 'ACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p2
			WHERE StayId = @p3 AND TenantId = @p4
		`, checkInDate, adminID, existingStayID, tenantID); err != nil {
			return fmt.Errorf("gagal memperbarui tanggal Check-In")
		}
	} else {
		if _, err := tx.Exec(`
			INSERT INTO dbo.Stay (TenantId, ContractId, CustomerId, UnitId, CheckInDate, Status, CreatedBy)
			VALUES (@p1, @p2, @p3, @p4, @p5, 'ACTIVE', @p6)
		`, tenantID, contractID, customerID, contractMeta.UnitID, checkInDate, adminID); err != nil {
			return fmt.Errorf("gagal mencatat Check-In")
		}
	}

	if _, err := tx.Exec(`
		UPDATE dbo.Unit
		SET Status = 'OCCUPIED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3
	`, adminID, contractMeta.UnitID, tenantID); err != nil {
		return fmt.Errorf("gagal memperbarui status unit menjadi OCCUPIED")
	}

	if _, err := tx.Exec(`
		UPDATE dbo.RentalContract
		SET Status = 'ACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE ContractId = @p2 AND TenantId = @p3 AND Status = 'DRAFT'
	`, adminID, contractID, tenantID); err != nil {
		return fmt.Errorf("gagal mengaktifkan status kontrak")
	}

	return nil
}

func (h *StaffRequestHandler) execStayCheckOut(tx *sqlx.Tx, tenantID, adminID, propertyID int64, targetID *int64, payloadJSON string) error {
	var req struct {
		StayID       FlexInt64 `json:"stayId"`
		CheckOutDate string    `json:"checkOutDate"`
	}
	if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
		return fmt.Errorf("payload check-out tidak valid")
	}
	stayID := int64(req.StayID)
	if stayID == 0 && targetID != nil {
		stayID = *targetID
	}
	checkOutDate := strings.TrimSpace(req.CheckOutDate)
	if len(checkOutDate) >= 10 {
		checkOutDate = checkOutDate[:10]
	}
	if checkOutDate == "" {
		checkOutDate = time.Now().Format("2006-01-02")
	}

	var info struct {
		StayID      int64  `db:"StayId"`
		ContractID  int64  `db:"ContractId"`
		PropertyID  int64  `db:"PropertyId"`
		UnitID      int64  `db:"UnitId"`
		CheckInDate string `db:"CheckInDate"`
	}
	err := tx.Get(&info, `
		SELECT s.StayId, s.ContractId, rc.PropertyId, s.UnitId,
		       CONVERT(VARCHAR(10), s.CheckInDate, 23) AS CheckInDate
		FROM dbo.Stay s
		INNER JOIN dbo.RentalContract rc ON s.ContractId = rc.ContractId
		WHERE s.StayId = @p1 AND s.TenantId = @p2
	`, stayID, tenantID)
	if err != nil {
		return fmt.Errorf("data masa inap tidak ditemukan")
	}
	if info.PropertyID != propertyID {
		return fmt.Errorf("data masa inap tidak termasuk dalam properti pada request ini")
	}
	if checkOutDate < info.CheckInDate {
		return fmt.Errorf("tanggal keluar tidak boleh mendahului tanggal masuk")
	}

	if _, err := tx.Exec(`
		UPDATE dbo.Stay
		SET CheckOutDate = @p1, Status = 'CHECKED_OUT', ModifiedDate = SYSDATETIME(), ModifiedBy = @p2
		WHERE StayId = @p3 AND TenantId = @p4
	`, checkOutDate+" 23:59:59", adminID, info.StayID, tenantID); err != nil {
		return fmt.Errorf("gagal mencatat Check-Out")
	}

	var remainingActive int
	_ = tx.Get(&remainingActive, `
		SELECT COUNT(1) FROM dbo.Stay
		WHERE ContractId = @p1 AND TenantId = @p2 AND CheckOutDate IS NULL AND Status = 'ACTIVE'
	`, info.ContractID, tenantID)

	if remainingActive == 0 {
		if _, err := tx.Exec(`
			UPDATE dbo.RentalContract
			SET Status = 'TERMINATED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
			WHERE ContractId = @p2 AND TenantId = @p3
		`, adminID, info.ContractID, tenantID); err != nil {
			return fmt.Errorf("gagal memperbarui status kontrak pasca Check-Out")
		}
		if _, err := tx.Exec(`
			UPDATE dbo.Unit
			SET Status = 'AVAILABLE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
			WHERE UnitId = @p2 AND TenantId = @p3
		`, adminID, info.UnitID, tenantID); err != nil {
			return fmt.Errorf("gagal mengembalikan status unit menjadi AVAILABLE")
		}
	}
	return nil
}

func (h *StaffRequestHandler) execComplaint(tx *sqlx.Tx, tenantID, adminID, propertyID int64, actionType string, targetID *int64, payloadJSON string) error {
	var req ComplaintRequest
	if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
		return fmt.Errorf("payload keluhan tidak valid")
	}

	if actionType == "RESOLVE" || actionType == "UPDATE" {
		if targetID == nil || *targetID <= 0 {
			return fmt.Errorf("ID keluhan target wajib diisi")
		}
		summary := ""
		if req.ResolutionSummary != nil {
			summary = strings.TrimSpace(*req.ResolutionSummary)
		}
		if actionType == "RESOLVE" && summary == "" {
			return fmt.Errorf("rangkuman solusi (resolutionSummary) wajib diisi")
		}

		res, err := tx.Exec(`
			UPDATE dbo.Complaint
			SET Status = 'RESOLVED',
			    InvestigationNotes = COALESCE(@p1, InvestigationNotes),
			    ResolutionSummary = COALESCE(NULLIF(@p2, ''), ResolutionSummary),
			    ResolvedDate = COALESCE(ResolvedDate, SYSDATETIME()),
			    ModifiedDate = SYSDATETIME(),
			    ModifiedBy = @p3
			WHERE ComplaintId = @p4 AND TenantId = @p5 AND PropertyId = @p6
		`, req.InvestigationNotes, summary, adminID, *targetID, tenantID, propertyID)
		if err != nil {
			return fmt.Errorf("gagal memperbarui penyelesaian keluhan")
		}
		if rows, _ := res.RowsAffected(); rows == 0 {
			return fmt.Errorf("keluhan target tidak ditemukan pada properti ini")
		}
		return nil
	}

	categoryID := int64(req.ComplaintCategoryID)
	if categoryID == 0 {
		categoryID = int64(req.CategoryID)
	}
	if categoryID == 0 && strings.TrimSpace(req.CategoryName) != "" {
		_ = tx.Get(&categoryID, `
			SELECT TOP 1 ComplaintCategoryId FROM dbo.ComplaintCategory
			WHERE CategoryName = @p1 OR CategoryName LIKE @p2
			ORDER BY ComplaintCategoryId ASC
		`, strings.TrimSpace(req.CategoryName), "%"+strings.TrimSpace(req.CategoryName)+"%")
	}
	if categoryID == 0 {
		_ = tx.Get(&categoryID, `SELECT TOP 1 ComplaintCategoryId FROM dbo.ComplaintCategory ORDER BY ComplaintCategoryId ASC`)
	}

	customerID := int64(req.ReporterCustomerID)
	if customerID == 0 {
		customerID = int64(req.CustomerID)
	}
	if customerID == 0 && strings.TrimSpace(req.ReporterName) != "" {
		_ = tx.Get(&customerID, `
			SELECT TOP 1 CustomerId FROM dbo.Customer
			WHERE TenantId = @p1 AND IsDeleted = 0 AND FullName LIKE @p2
			ORDER BY CustomerId ASC
		`, tenantID, "%"+strings.TrimSpace(req.ReporterName)+"%")
	}
	if customerID == 0 && strings.TrimSpace(req.UnitCode) != "" {
		_ = tx.Get(&customerID, `
			SELECT TOP 1 cc.CustomerId
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE rc.TenantId = @p1 AND rc.PropertyId = @p2 AND u.UnitCode = @p3
			ORDER BY rc.ContractId DESC, cc.IsPrimary DESC
		`, tenantID, propertyID, strings.TrimSpace(req.UnitCode))
	}
	if customerID == 0 {
		_ = tx.Get(&customerID, `SELECT TOP 1 CustomerId FROM dbo.Customer WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY CustomerId ASC`, tenantID)
	}

	description := strings.TrimSpace(req.Description)
	if description == "" || categoryID == 0 || customerID == 0 {
		return fmt.Errorf("deskripsi keluhan wajib diisi dan minimal 1 penghuni sudah terdaftar")
	}

	severity := strings.TrimSpace(strings.ToUpper(req.Severity))
	if severity == "" {
		severity = strings.TrimSpace(strings.ToUpper(req.Priority))
	}
	if severity == "" {
		severity = "MEDIUM"
	}

	subject := strings.TrimSpace(req.Subject)
	if subject == "" {
		subject = strings.TrimSpace(req.CategoryName)
		if strings.TrimSpace(req.UnitCode) != "" {
			subject = fmt.Sprintf("%s - Unit %s", subject, strings.TrimSpace(req.UnitCode))
		}
	}
	if subject == "" {
		subject = description
		if len(subject) > 100 {
			subject = subject[:100]
		}
	}

	var imageURL *string
	if req.ImageURL != nil {
		trimmed := strings.TrimSpace(*req.ImageURL)
		if storage.IsAllowedComplaintImageURL(trimmed) {
			imageURL = &trimmed
		}
	}

	var maxCompID int64
	_ = tx.Get(&maxCompID, `SELECT COALESCE(MAX(ComplaintId), 0) FROM dbo.Complaint WHERE TenantId = @p1`, tenantID)
	compNumber := nextUniqueCode(
		tx,
		`SELECT COUNT(1) FROM dbo.Complaint WHERE TenantId = @p1 AND ComplaintNumber = @p2`,
		tenantID,
		fmt.Sprintf("CMP-%s-", time.Now().Format("200601")),
		4,
		maxCompID,
	)

	_, err := tx.Exec(`
		INSERT INTO dbo.Complaint (
			TenantId, PropertyId, ComplaintCategoryId, ReporterCustomerId,
			ComplaintNumber, Subject, Description, Severity, Status, ImageUrl, CreatedBy
		)
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, 'OPEN', @p9, @p10)
	`, tenantID, propertyID, categoryID, customerID, compNumber, subject, description, severity, imageURL, adminID)
	if err != nil {
		log.Println("SQL ERROR StaffRequest.execComplaint:", err)
		return fmt.Errorf("gagal menyimpan keluhan ke tabel utama")
	}
	return nil
}

func (h *StaffRequestHandler) execMaintenance(
	tx *sqlx.Tx,
	tenantID, adminID, propertyID int64,
	actionType string,
	targetID *int64,
	payloadJSON string,
) error {
	var req staffMaintenancePayload
	if err := json.Unmarshal([]byte(payloadJSON), &req); err != nil {
		return fmt.Errorf("payload maintenance tidak valid")
	}

	if actionType == "UPDATE" || actionType == "RESOLVE" {
		maintID := int64(req.RequestID)
		if maintID == 0 {
			maintID = int64(req.ID)
		}
		if maintID == 0 && targetID != nil {
			maintID = *targetID
		}
		if maintID <= 0 {
			return fmt.Errorf("ID tiket maintenance target wajib diisi")
		}

		description := strings.TrimSpace(req.Description)
		if description == "" {
			description = strings.TrimSpace(req.Title)
		}
		priority := strings.TrimSpace(strings.ToUpper(req.Priority))
		status := normalizeMaintenanceStatus(req.Status, "")
		if status == "" && actionType == "RESOLVE" {
			status = "RESOLVED"
		}

		res, err := tx.Exec(`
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
			WHERE RequestId = @p7 AND TenantId = @p8 AND PropertyId = @p9
		`, description, priority, status, req.EstimatedCost.Value, req.ActualCost.Value, adminID, maintID, tenantID, propertyID)
		if err != nil {
			return fmt.Errorf("gagal memperbarui status tiket maintenance")
		}
		if rows, _ := res.RowsAffected(); rows == 0 {
			return fmt.Errorf("tiket maintenance tidak ditemukan pada properti ini")
		}
		return nil
	}

	unitIDPtr := req.UnitID.Value
	if unitIDPtr != nil && *unitIDPtr > 0 {
		var unitPropID int64
		if err := tx.Get(&unitPropID, `
			SELECT PropertyId FROM dbo.Unit
			WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, *unitIDPtr, tenantID); err != nil || unitPropID != propertyID {
			return fmt.Errorf("unit tidak ditemukan pada properti ini")
		}
	}

	if req.FacilityID.Value != nil && *req.FacilityID.Value > 0 {
		var facInfo struct {
			PropertyID int64  `db:"PropertyId"`
			UnitID     *int64 `db:"UnitId"`
		}
		if err := tx.Get(&facInfo, `
			SELECT PropertyId, UnitId
			FROM dbo.Facility
			WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, *req.FacilityID.Value, tenantID); err != nil || facInfo.PropertyID != propertyID {
			return fmt.Errorf("fasilitas tidak ditemukan pada properti ini")
		}
		if unitIDPtr != nil && *unitIDPtr > 0 && facInfo.UnitID != nil && *facInfo.UnitID != *unitIDPtr {
			return fmt.Errorf("fasilitas tidak sesuai dengan unit yang dipilih")
		}
		if unitIDPtr == nil {
			unitIDPtr = facInfo.UnitID
		}
	}

	description := strings.TrimSpace(req.Description)
	if description == "" {
		description = strings.TrimSpace(req.Title)
	}
	if description == "" {
		return fmt.Errorf("deskripsi pekerjaan maintenance wajib diisi")
	}

	priority := strings.TrimSpace(strings.ToUpper(req.Priority))
	if priority == "" {
		priority = "MEDIUM"
	}
	status := normalizeMaintenanceStatus(req.Status, "SUBMITTED")

	var maxReqID int64
	_ = tx.Get(&maxReqID, `SELECT COALESCE(MAX(RequestId), 0) FROM dbo.MaintenanceRequest WHERE TenantId = @p1`, tenantID)
	reqNumber := nextUniqueCode(
		tx,
		`SELECT COUNT(1) FROM dbo.MaintenanceRequest WHERE TenantId = @p1 AND RequestNumber = @p2`,
		tenantID,
		fmt.Sprintf("MNT-%s-", time.Now().Format("200601")),
		4,
		maxReqID,
	)

	_, err := tx.Exec(`
		INSERT INTO dbo.MaintenanceRequest (
			TenantId, PropertyId, UnitId, FacilityId, RequestNumber,
			Description, Priority, Status, EstimatedCost, ActualCost, CreatedBy
		)
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, @p11)
	`, tenantID, propertyID, unitIDPtr, req.FacilityID.Value, reqNumber,
		description, priority, status, req.EstimatedCost.Value, req.ActualCost.Value, adminID)
	if err != nil {
		return fmt.Errorf("gagal membuat tiket maintenance di tabel utama")
	}
	return nil
}