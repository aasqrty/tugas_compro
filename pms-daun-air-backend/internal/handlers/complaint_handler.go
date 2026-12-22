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

type ComplaintHandler struct {
	DB *sqlx.DB
}

type ComplaintRow struct {
	ComplaintID         StringID `db:"ComplaintId" json:"id"`
	TenantID            StringID `db:"TenantId" json:"tenantId"`
	PropertyID          StringID `db:"PropertyId" json:"propertyId"`
	PropertyName        string   `db:"PropertyName" json:"propertyName"`
	ComplaintCategoryID StringID `db:"ComplaintCategoryId" json:"complaintCategoryId"`
	CategoryName        string   `db:"CategoryName" json:"categoryName"`
	ReporterCustomerID  StringID `db:"ReporterCustomerId" json:"reporterCustomerId"`
	CustomerName        string   `db:"CustomerName" json:"customerName"`
	ReporterName        string   `db:"-" json:"reporterName"`
	UnitCode            string   `db:"UnitCode" json:"unitCode"`
	ComplaintNumber     string   `db:"ComplaintNumber" json:"complaintNumber"`
	TicketNumber        string   `db:"-" json:"ticketNumber"`
	Subject             string   `db:"Subject" json:"subject"`
	Description         string   `db:"Description" json:"description"`
	Severity            string   `db:"Severity" json:"severity"`
	Status              string   `db:"Status" json:"status"`
	InvestigationNotes  *string  `db:"InvestigationNotes" json:"investigationNotes,omitempty"`
	ResolutionSummary   *string  `db:"ResolutionSummary" json:"resolutionSummary,omitempty"`
	ResolvedDate        *string  `db:"ResolvedDate" json:"resolvedDate,omitempty"`
	CreatedDate         string   `db:"CreatedDate" json:"createdDate"`
	CreatedAt           string   `db:"-" json:"createdAt"`
}

type ComplaintRequest struct {
	PropertyID          FlexInt64 `json:"propertyId"`
	ComplaintCategoryID FlexInt64 `json:"complaintCategoryId"`
	CategoryID          FlexInt64 `json:"categoryId"`
	CategoryName        string    `json:"categoryName"`
	ReporterCustomerID  FlexInt64 `json:"reporterCustomerId"`
	CustomerID          FlexInt64 `json:"customerId"`
	ReporterName        string    `json:"reporterName"`
	UnitCode            string    `json:"unitCode"`
	Subject             string    `json:"subject"`
	Title               string    `json:"title"`
	Description         string    `json:"description"`
	Severity            string    `json:"severity"`
	Priority            string    `json:"priority"`
	Status              string    `json:"status"`
	InvestigationNotes  *string   `json:"investigationNotes"`
	ResolutionSummary   *string   `json:"resolutionSummary"`
}

func hydrateComplaintRow(item *ComplaintRow) {
	item.ReporterName = item.CustomerName
	item.TicketNumber = item.ComplaintNumber
	if len(item.CreatedDate) >= 10 {
		item.CreatedAt = item.CreatedDate[:10]
	} else {
		item.CreatedAt = item.CreatedDate
	}
}

func (h *ComplaintHandler) List(c fiber.Ctx) error {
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
		FROM dbo.Complaint cp
		INNER JOIN dbo.Customer cust ON cp.ReporterCustomerId = cust.CustomerId
		WHERE cp.TenantId = @p1
		  AND (@p2 = 0 OR cp.PropertyId = @p2)
		  AND (@p3 = '' OR cp.Status = @p3)
		  AND (@p4 = '' OR cp.ComplaintNumber LIKE @p5 OR cp.Subject LIKE @p5 OR cust.FullName LIKE @p5)
	`, tenantID, propertyID, status, search, searchPattern)

	var items []ComplaintRow
	err := h.DB.Select(&items, `
		SELECT cp.ComplaintId, cp.TenantId, cp.PropertyId, p.PropertyName,
		       cp.ComplaintCategoryId, cc.CategoryName,
		       cp.ReporterCustomerId, cust.FullName AS CustomerName,
		       COALESCE(unitInfo.UnitCode, '-') AS UnitCode,
		       cp.ComplaintNumber, cp.Subject, cp.Description, cp.Severity, cp.Status,
		       cp.InvestigationNotes, cp.ResolutionSummary,
		       CASE WHEN cp.ResolvedDate IS NOT NULL THEN CONVERT(VARCHAR(10), cp.ResolvedDate, 23) END AS ResolvedDate,
		       CONVERT(VARCHAR(19), cp.CreatedDate, 120) AS CreatedDate
		FROM dbo.Complaint cp
		INNER JOIN dbo.Property p ON cp.PropertyId = p.PropertyId
		INNER JOIN dbo.ComplaintCategory cc ON cp.ComplaintCategoryId = cc.ComplaintCategoryId
		INNER JOIN dbo.Customer cust ON cp.ReporterCustomerId = cust.CustomerId
		OUTER APPLY (
			SELECT TOP 1 u.UnitCode
			FROM dbo.ContractCustomer ctc
			INNER JOIN dbo.RentalContract rc ON ctc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE ctc.CustomerId = cp.ReporterCustomerId AND rc.TenantId = cp.TenantId
			ORDER BY CASE WHEN rc.Status = 'ACTIVE' THEN 0 ELSE 1 END, rc.ContractId DESC
		) unitInfo
		WHERE cp.TenantId = @p1
		  AND (@p2 = 0 OR cp.PropertyId = @p2)
		  AND (@p3 = '' OR cp.Status = @p3)
		  AND (@p4 = '' OR cp.ComplaintNumber LIKE @p5 OR cp.Subject LIKE @p5 OR cust.FullName LIKE @p5)
		ORDER BY cp.ComplaintId DESC
		OFFSET @p6 ROWS FETCH NEXT @p7 ROWS ONLY
	`, tenantID, propertyID, status, search, searchPattern, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Complaint.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar keluhan")
	}
	if items == nil {
		items = []ComplaintRow{}
	}
	for i := range items {
		hydrateComplaintRow(&items[i])
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar keluhan berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *ComplaintHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	var item ComplaintRow
	err = h.DB.Get(&item, `
		SELECT cp.ComplaintId, cp.TenantId, cp.PropertyId, p.PropertyName,
		       cp.ComplaintCategoryId, cc.CategoryName,
		       cp.ReporterCustomerId, cust.FullName AS CustomerName,
		       COALESCE(unitInfo.UnitCode, '-') AS UnitCode,
		       cp.ComplaintNumber, cp.Subject, cp.Description, cp.Severity, cp.Status,
		       cp.InvestigationNotes, cp.ResolutionSummary,
		       CASE WHEN cp.ResolvedDate IS NOT NULL THEN CONVERT(VARCHAR(10), cp.ResolvedDate, 23) END AS ResolvedDate,
		       CONVERT(VARCHAR(19), cp.CreatedDate, 120) AS CreatedDate
		FROM dbo.Complaint cp
		INNER JOIN dbo.Property p ON cp.PropertyId = p.PropertyId
		INNER JOIN dbo.ComplaintCategory cc ON cp.ComplaintCategoryId = cc.ComplaintCategoryId
		INNER JOIN dbo.Customer cust ON cp.ReporterCustomerId = cust.CustomerId
		OUTER APPLY (
			SELECT TOP 1 u.UnitCode
			FROM dbo.ContractCustomer ctc
			INNER JOIN dbo.RentalContract rc ON ctc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE ctc.CustomerId = cp.ReporterCustomerId AND rc.TenantId = cp.TenantId
			ORDER BY CASE WHEN rc.Status = 'ACTIVE' THEN 0 ELSE 1 END, rc.ContractId DESC
		) unitInfo
		WHERE cp.ComplaintId = @p1 AND cp.TenantId = @p2
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}
	hydrateComplaintRow(&item)

	return models.SendSuccess(c, fiber.StatusOK, "Detail keluhan berhasil dimuat", item, nil)
}

func (h *ComplaintHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req ComplaintRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	propertyID := int64(req.PropertyID)
	if p := c.Params("id"); p != "" {
		propertyID, _ = strconv.ParseInt(p, 10, 64)
	}
	if propertyID == 0 {
		_ = h.DB.Get(&propertyID, `SELECT TOP 1 PropertyId FROM dbo.Property WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY PropertyId ASC`, tenantID)
	}

	// 1. Resolusi CategoryId dari ID atau CategoryName
	categoryName := strings.TrimSpace(req.CategoryName)
	categoryID := int64(req.ComplaintCategoryID)
	if categoryID == 0 {
		categoryID = int64(req.CategoryID)
	}
	if categoryID == 0 && categoryName != "" {
		_ = h.DB.Get(&categoryID, `
			SELECT TOP 1 ComplaintCategoryId
			FROM dbo.ComplaintCategory
			WHERE CategoryName = @p1 OR CategoryName LIKE @p2
			ORDER BY ComplaintCategoryId ASC
		`, categoryName, "%"+categoryName+"%")
	}
	if categoryID == 0 {
		_ = h.DB.Get(&categoryID, `SELECT TOP 1 ComplaintCategoryId FROM dbo.ComplaintCategory ORDER BY ComplaintCategoryId ASC`)
	}
	if categoryName == "" && categoryID > 0 {
		_ = h.DB.Get(&categoryName, `SELECT CategoryName FROM dbo.ComplaintCategory WHERE ComplaintCategoryId = @p1`, categoryID)
	}

	// 2. Resolusi CustomerId dari ID, ReporterName, UnitCode, atau fallback Customer pertama
	reporterName := strings.TrimSpace(req.ReporterName)
	unitCode := strings.TrimSpace(req.UnitCode)
	customerID := int64(req.ReporterCustomerID)
	if customerID == 0 {
		customerID = int64(req.CustomerID)
	}
	if customerID == 0 && reporterName != "" {
		_ = h.DB.Get(&customerID, `
			SELECT TOP 1 CustomerId
			FROM dbo.Customer
			WHERE TenantId = @p1 AND IsDeleted = 0 AND FullName LIKE @p2
			ORDER BY CustomerId ASC
		`, tenantID, "%"+reporterName+"%")
	}
	if customerID == 0 && unitCode != "" {
		_ = h.DB.Get(&customerID, `
			SELECT TOP 1 cc.CustomerId
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE rc.TenantId = @p1 AND u.UnitCode = @p2
			ORDER BY rc.ContractId DESC, cc.IsPrimary DESC
		`, tenantID, unitCode)
	}
	if customerID == 0 {
		_ = h.DB.Get(&customerID, `SELECT TOP 1 CustomerId FROM dbo.Customer WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY CustomerId ASC`, tenantID)
	}
	if reporterName == "" && customerID > 0 {
		_ = h.DB.Get(&reporterName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2`, customerID, tenantID)
	}

	// 3. Resolusi Subject & Description
	description := strings.TrimSpace(req.Description)
	subject := strings.TrimSpace(req.Subject)
	if subject == "" {
		subject = strings.TrimSpace(req.Title)
	}
	if subject == "" {
		if categoryName != "" && unitCode != "" {
			subject = fmt.Sprintf("%s - Unit %s", categoryName, unitCode)
		} else if categoryName != "" {
			subject = categoryName
		} else if unitCode != "" {
			subject = fmt.Sprintf("Keluhan Unit %s", unitCode)
		} else {
			subject = description
			if len(subject) > 100 {
				subject = subject[:100]
			}
		}
	}

	severity := strings.TrimSpace(strings.ToUpper(req.Severity))
	if severity == "" {
		severity = strings.TrimSpace(strings.ToUpper(req.Priority))
	}
	if severity == "" {
		severity = "MEDIUM"
	}

	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = "OPEN"
	}

	if propertyID == 0 || categoryID == 0 || customerID == 0 || description == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Deskripsi keluhan wajib diisi (dan pastikan minimal 1 data Customer sudah terdaftar)")
	}

	var count int
	_ = h.DB.Get(&count, `SELECT COUNT(1) FROM dbo.Complaint WHERE TenantId = @p1`, tenantID)
	compNumber := fmt.Sprintf("CMP-%s-%04d", time.Now().Format("200601"), count+1)

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.Complaint (
			TenantId, PropertyId, ComplaintCategoryId, ReporterCustomerId,
			ComplaintNumber, Subject, Description, Severity, Status, CreatedBy
		)
		OUTPUT INSERTED.ComplaintId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10)
	`, tenantID, propertyID, categoryID, customerID, compNumber, subject, description, severity, status, userID)
	if err != nil {
		log.Println("SQL ERROR Complaint.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal menyimpan keluhan (pastikan properti, kategori, dan pelanggan valid)")
	}

	today := time.Now().Format("2006-01-02")
	return models.SendSuccess(c, fiber.StatusCreated, "Keluhan berhasil dicatat", fiber.Map{
		"id":                  strconv.FormatInt(newID, 10),
		"propertyId":          strconv.FormatInt(propertyID, 10),
		"complaintCategoryId": strconv.FormatInt(categoryID, 10),
		"categoryName":        categoryName,
		"reporterCustomerId":  strconv.FormatInt(customerID, 10),
		"reporterName":        reporterName,
		"unitCode":            unitCode,
		"complaintNumber":     compNumber,
		"ticketNumber":        compNumber,
		"subject":             subject,
		"description":         description,
		"severity":            severity,
		"status":              status,
		"createdAt":           today,
	}, nil)
}

func (h *ComplaintHandler) Resolve(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	var req ComplaintRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	summary := ""
	if req.ResolutionSummary != nil {
		summary = strings.TrimSpace(*req.ResolutionSummary)
	}
	if summary == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Rangkuman solusi (resolutionSummary) wajib diisi")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Complaint
		SET Status = 'RESOLVED',
		    InvestigationNotes = COALESCE(@p1, InvestigationNotes),
		    ResolutionSummary = @p2,
		    ResolvedDate = COALESCE(ResolvedDate, SYSDATETIME()),
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p3
		WHERE ComplaintId = @p4 AND TenantId = @p5
	`, req.InvestigationNotes, summary, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Complaint.Resolve:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal menyelesaikan keluhan")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Keluhan berhasil diselesaikan (RESOLVED)", fiber.Map{
		"id":                strconv.FormatInt(id, 10),
		"status":            "RESOLVED",
		"resolutionSummary": summary,
		"resolvedDate":      time.Now().Format("2006-01-02"),
	}, nil)
}

func (h *ComplaintHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	var req ComplaintRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	status := strings.TrimSpace(strings.ToUpper(req.Status))
	severity := strings.TrimSpace(strings.ToUpper(req.Severity))
	subject := strings.TrimSpace(req.Subject)
	description := strings.TrimSpace(req.Description)

	// Sesuai CK_Complaint_ResolvedDate: ResolvedDate hanya boleh diisi jika Status = 'RESOLVED'
	res, err := h.DB.Exec(`
		UPDATE dbo.Complaint
		SET Subject = COALESCE(NULLIF(@p1, ''), Subject),
		    Description = COALESCE(NULLIF(@p2, ''), Description),
		    Severity = COALESCE(NULLIF(@p3, ''), Severity),
		    Status = COALESCE(NULLIF(@p4, ''), Status),
		    InvestigationNotes = COALESCE(@p5, InvestigationNotes),
		    ResolutionSummary = COALESCE(@p6, ResolutionSummary),
		    ResolvedDate = CASE
		        WHEN COALESCE(NULLIF(@p4, ''), Status) = 'RESOLVED' THEN COALESCE(ResolvedDate, SYSDATETIME())
		        ELSE NULL
		    END,
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p7
		WHERE ComplaintId = @p8 AND TenantId = @p9
	`, subject, description, severity, status, req.InvestigationNotes, req.ResolutionSummary, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Complaint.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui keluhan")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Keluhan berhasil diperbarui", fiber.Map{"id": strconv.FormatInt(id, 10), "status": status}, nil)
}