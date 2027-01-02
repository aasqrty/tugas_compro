package handlers

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"
	"pms-daun-air-backend/internal/storage"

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
	ImageURL            *string  `db:"ImageUrl" json:"imageUrl,omitempty"`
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
	ImageURL            *string   `json:"imageUrl"`
}

type groupCountRow struct {
	Key   string `db:"GroupKey" json:"key"`
	Label string `db:"GroupLabel" json:"label"`
	Total int    `db:"Total" json:"total"`
}

func complaintImageContentType(ext string) (string, bool) {
	switch strings.ToLower(ext) {
	case ".jpg", ".jpeg":
		return "image/jpeg", true
	case ".png":
		return "image/png", true
	case ".webp":
		return "image/webp", true
	default:
		return "", false
	}
}

func isValidComplaintImageBytes(data []byte) (string, bool) {
	if len(data) == 0 {
		return "", false
	}
	detected := http.DetectContentType(data)
	switch detected {
	case "image/jpeg", "image/png", "image/webp":
		return detected, true
	default:
		return detected, false
	}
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
	status := strings.TrimSpace(strings.ToUpper(c.Query("status", "")))
	severity := strings.TrimSpace(strings.ToUpper(c.Query("severity", "")))
	search := strings.TrimSpace(c.Query("search", ""))

	var categoryID int64
	if cat := c.Query("categoryId"); cat != "" {
		categoryID, _ = strconv.ParseInt(cat, 10, 64)
	}

	var propertyID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		if p := c.Params("id"); p != "" {
			if paramID, err := strconv.ParseInt(p, 10, 64); err != nil || paramID != assignedID {
				return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke keluhan properti lain")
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
		FROM dbo.Complaint cp
		INNER JOIN dbo.Property p ON cp.PropertyId = p.PropertyId
		INNER JOIN dbo.Customer cust ON cp.ReporterCustomerId = cust.CustomerId
		WHERE cp.TenantId = @p1
		  AND p.IsDeleted = 0
		  AND (@p2 = 0 OR cp.PropertyId = @p2)
		  AND (@p3 = '' OR cp.Status = @p3)
		  AND (@p4 = '' OR cp.Severity = @p4)
		  AND (@p5 = 0 OR cp.ComplaintCategoryId = @p5)
		  AND (@p6 = '' OR cp.ComplaintNumber LIKE @p7 OR cp.Subject LIKE @p7 OR cust.FullName LIKE @p7)
	`, tenantID, propertyID, status, severity, categoryID, search, searchPattern)

	var items []ComplaintRow
	err := h.DB.Select(&items, `
		SELECT cp.ComplaintId, cp.TenantId, cp.PropertyId, p.PropertyName,
		       cp.ComplaintCategoryId, cc.CategoryName,
		       cp.ReporterCustomerId, cust.FullName AS CustomerName,
		       COALESCE(unitInfo.UnitCode, '-') AS UnitCode,
		       cp.ComplaintNumber, cp.Subject, cp.Description, cp.Severity, cp.Status,
		       cp.ImageUrl, cp.InvestigationNotes, cp.ResolutionSummary,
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
		  AND p.IsDeleted = 0
		  AND (@p2 = 0 OR cp.PropertyId = @p2)
		  AND (@p3 = '' OR cp.Status = @p3)
		  AND (@p4 = '' OR cp.Severity = @p4)
		  AND (@p5 = 0 OR cp.ComplaintCategoryId = @p5)
		  AND (@p6 = '' OR cp.ComplaintNumber LIKE @p7 OR cp.Subject LIKE @p7 OR cust.FullName LIKE @p7)
		ORDER BY
		  CASE cp.Severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
		  cp.ComplaintId DESC
		OFFSET @p8 ROWS FETCH NEXT @p9 ROWS ONLY
	`, tenantID, propertyID, status, severity, categoryID, search, searchPattern, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Complaint.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar keluhan")
	}
	if items == nil {
		items = []ComplaintRow{}
	}
	isStaff := middleware.IsStaff(c)
	for i := range items {
		hydrateComplaintRow(&items[i])
		if isStaff {
			items[i].InvestigationNotes = nil
		}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar keluhan berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

// MasterList mengumpulkan seluruh keluhan dari semua properti aktif beserta ringkasannya (Khusus ADMIN).
func (h *ComplaintHandler) MasterList(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	status := strings.TrimSpace(strings.ToUpper(c.Query("status", "")))
	severity := strings.TrimSpace(strings.ToUpper(c.Query("severity", "")))
	search := strings.TrimSpace(c.Query("search", ""))

	var propertyID, categoryID int64
	if q := c.Query("propertyId"); q != "" {
		propertyID, _ = strconv.ParseInt(q, 10, 64)
	}
	if cat := c.Query("categoryId"); cat != "" {
		categoryID, _ = strconv.ParseInt(cat, 10, 64)
	}
	searchPattern := "%" + escapeSQLLike(search) + "%"

	var items []ComplaintRow
	err := h.DB.Select(&items, `
		SELECT cp.ComplaintId, cp.TenantId, cp.PropertyId, p.PropertyName,
		       cp.ComplaintCategoryId, cc.CategoryName,
		       cp.ReporterCustomerId, cust.FullName AS CustomerName,
		       COALESCE(unitInfo.UnitCode, '-') AS UnitCode,
		       cp.ComplaintNumber, cp.Subject, cp.Description, cp.Severity, cp.Status,
		       cp.ImageUrl, cp.InvestigationNotes, cp.ResolutionSummary,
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
		  AND p.IsDeleted = 0
		  AND (@p2 = 0 OR cp.PropertyId = @p2)
		  AND (@p3 = '' OR cp.Status = @p3)
		  AND (@p4 = '' OR cp.Severity = @p4)
		  AND (@p5 = 0 OR cp.ComplaintCategoryId = @p5)
		  AND (@p6 = '' OR cp.ComplaintNumber LIKE @p7 OR cp.Subject LIKE @p7 OR cust.FullName LIKE @p7 OR p.PropertyName LIKE @p7)
		ORDER BY
		  CASE WHEN cp.Status IN ('OPEN', 'IN_PROGRESS') THEN 0 ELSE 1 END,
		  CASE cp.Severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
		  cp.ComplaintId DESC
	`, tenantID, propertyID, status, severity, categoryID, search, searchPattern)
	if err != nil {
		log.Println("SQL ERROR Complaint.MasterList:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat Master Complaint")
	}
	if items == nil {
		items = []ComplaintRow{}
	}
	for i := range items {
		hydrateComplaintRow(&items[i])
	}

	var byStatus, bySeverity, byProperty, byCategory []groupCountRow
	_ = h.DB.Select(&byStatus, `
		SELECT cp.Status AS GroupKey, cp.Status AS GroupLabel, COUNT(1) AS Total
		FROM dbo.Complaint cp
		INNER JOIN dbo.Property p ON cp.PropertyId = p.PropertyId
		WHERE cp.TenantId = @p1 AND p.IsDeleted = 0
		GROUP BY cp.Status
	`, tenantID)
	_ = h.DB.Select(&bySeverity, `
		SELECT cp.Severity AS GroupKey, cp.Severity AS GroupLabel, COUNT(1) AS Total
		FROM dbo.Complaint cp
		INNER JOIN dbo.Property p ON cp.PropertyId = p.PropertyId
		WHERE cp.TenantId = @p1 AND p.IsDeleted = 0
		GROUP BY cp.Severity
	`, tenantID)
	_ = h.DB.Select(&byProperty, `
		SELECT CAST(p.PropertyId AS VARCHAR(20)) AS GroupKey, p.PropertyName AS GroupLabel, COUNT(cp.ComplaintId) AS Total
		FROM dbo.Property p
		LEFT JOIN dbo.Complaint cp ON cp.PropertyId = p.PropertyId AND cp.TenantId = p.TenantId
		WHERE p.TenantId = @p1 AND p.IsDeleted = 0
		GROUP BY p.PropertyId, p.PropertyName
		ORDER BY Total DESC, p.PropertyName ASC
	`, tenantID)
	_ = h.DB.Select(&byCategory, `
		SELECT CAST(cc.ComplaintCategoryId AS VARCHAR(20)) AS GroupKey,
		       cc.CategoryName AS GroupLabel,
		       COUNT(p.PropertyId) AS Total
		FROM dbo.ComplaintCategory cc
		LEFT JOIN dbo.Complaint cp
		  ON cp.ComplaintCategoryId = cc.ComplaintCategoryId
		 AND cp.TenantId = @p1
		LEFT JOIN dbo.Property p
		  ON cp.PropertyId = p.PropertyId
		 AND p.IsDeleted = 0
		GROUP BY cc.ComplaintCategoryId, cc.CategoryName
		ORDER BY Total DESC, cc.CategoryName ASC
	`, tenantID)

	totalAll := 0
	openCount := 0
	inProgressCount := 0
	resolvedCount := 0
	for _, s := range byStatus {
		totalAll += s.Total
		switch strings.ToUpper(s.Key) {
		case "OPEN":
			openCount = s.Total
		case "IN_PROGRESS":
			inProgressCount = s.Total
		case "RESOLVED", "CLOSED":
			resolvedCount += s.Total
		}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Master Complaint berhasil dimuat", fiber.Map{
		"items": items,
		"summary": fiber.Map{
			"total":      totalAll,
			"open":       openCount,
			"inProgress": inProgressCount,
			"resolved":   resolvedCount,
			"byStatus":   byStatus,
			"bySeverity": bySeverity,
			"byProperty": byProperty,
			"byCategory": byCategory,
		},
	}, nil)
}

func (h *ComplaintHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
	}

	var item ComplaintRow
	err = h.DB.Get(&item, `
		SELECT cp.ComplaintId, cp.TenantId, cp.PropertyId, p.PropertyName,
		       cp.ComplaintCategoryId, cc.CategoryName,
		       cp.ReporterCustomerId, cust.FullName AS CustomerName,
		       COALESCE(unitInfo.UnitCode, '-') AS UnitCode,
		       cp.ComplaintNumber, cp.Subject, cp.Description, cp.Severity, cp.Status,
		       cp.ImageUrl, cp.InvestigationNotes, cp.ResolutionSummary,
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
		  AND p.IsDeleted = 0
		  AND (@p3 = 0 OR cp.PropertyId = @p3)
	`, id, tenantID, staffPropID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}
	hydrateComplaintRow(&item)
	if middleware.IsStaff(c) {
		item.InvestigationNotes = nil
	}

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
		if propertyID == 0 {
			_ = h.DB.Get(&propertyID, `SELECT TOP 1 PropertyId FROM dbo.Property WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY PropertyId ASC`, tenantID)
		}
	}

	// 1. Resolusi CategoryId (tanpa fallback diam-diam ke kategori #1)
	categoryName := strings.TrimSpace(req.CategoryName)
	categoryID := int64(req.ComplaintCategoryID)
	if categoryID == 0 {
		categoryID = int64(req.CategoryID)
	}
	if categoryID > 0 {
		var validName string
		if err := h.DB.Get(&validName, `
			SELECT CategoryName
			FROM dbo.ComplaintCategory
			WHERE ComplaintCategoryId = @p1
		`, categoryID); err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_CATEGORY", "Kategori keluhan tidak ditemukan di Master Data")
		}
		categoryName = validName
	} else if categoryName != "" {
		_ = h.DB.Get(&categoryID, `
			SELECT TOP 1 ComplaintCategoryId
			FROM dbo.ComplaintCategory
			WHERE LOWER(LTRIM(RTRIM(CategoryName))) = LOWER(@p1)
			ORDER BY ComplaintCategoryId ASC
		`, categoryName)
		if categoryID == 0 {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_CATEGORY", "Kategori keluhan tidak terdaftar di Master Data. Silakan pilih kategori yang tersedia.")
		}
	} else {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Kategori keluhan wajib dipilih")
	}

	// 2. Resolusi CustomerId (tanpa fallback diam-diam ke Customer #1)
	reporterName := strings.TrimSpace(req.ReporterName)
	unitCode := strings.TrimSpace(req.UnitCode)
	customerID := int64(req.ReporterCustomerID)
	if customerID == 0 {
		customerID = int64(req.CustomerID)
	}
	if customerID > 0 {
		var validCustomerName string
		if err := h.DB.Get(&validCustomerName, `
			SELECT FullName
			FROM dbo.Customer
			WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, customerID, tenantID); err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_CUSTOMER", "Penghuni pelapor tidak ditemukan atau sudah dihapus")
		}
		reporterName = validCustomerName
	} else if reporterName != "" {
		_ = h.DB.Get(&customerID, `
			SELECT TOP 1 CustomerId
			FROM dbo.Customer
			WHERE TenantId = @p1 AND IsDeleted = 0
			  AND LOWER(LTRIM(RTRIM(FullName))) = LOWER(@p2)
			ORDER BY CustomerId ASC
		`, tenantID, reporterName)
		if customerID == 0 {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_CUSTOMER", "Nama pelapor tidak terdaftar sebagai penghuni di sistem")
		}
	} else if unitCode != "" {
		_ = h.DB.Get(&customerID, `
			SELECT TOP 1 cc.CustomerId
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE rc.TenantId = @p1 AND u.PropertyId = @p2 AND u.UnitCode = @p3 AND rc.Status = 'ACTIVE'
			ORDER BY rc.ContractId DESC, cc.IsPrimary DESC
		`, tenantID, propertyID, unitCode)
		if customerID > 0 {
			_ = h.DB.Get(&reporterName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2`, customerID, tenantID)
		}
	}

	if customerID == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_CUSTOMER", "Pelapor wajib dipilih dari penghuni yang terdaftar pada unit aktif")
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

	var imageURL *string
	if req.ImageURL != nil {
		trimmed := strings.TrimSpace(*req.ImageURL)
		if storage.IsAllowedComplaintImageURL(trimmed) {
			imageURL = &trimmed
		}
	}

	var maxCompID int64
	_ = h.DB.Get(&maxCompID, `SELECT COALESCE(MAX(ComplaintId), 0) FROM dbo.Complaint WHERE TenantId = @p1`, tenantID)
	compNumber := nextUniqueCode(
		h.DB,
		`SELECT COUNT(1) FROM dbo.Complaint WHERE TenantId = @p1 AND ComplaintNumber = @p2`,
		tenantID,
		fmt.Sprintf("CMP-%s-", time.Now().Format("200601")),
		4,
		maxCompID,
	)

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.Complaint (
			TenantId, PropertyId, ComplaintCategoryId, ReporterCustomerId,
			ComplaintNumber, Subject, Description, Severity, Status, ImageUrl, CreatedBy
		)
		OUTPUT INSERTED.ComplaintId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, @p11)
	`, tenantID, propertyID, categoryID, customerID, compNumber, subject, description, severity, status, imageURL, userID)
	if err != nil {
		log.Println("SQL ERROR Complaint.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal menyimpan keluhan (pastikan properti, kategori, dan pelanggan valid)")
	}

	today := time.Now().Format("2006-01-02")
	respData := fiber.Map{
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
	}
	if imageURL != nil {
		respData["imageUrl"] = *imageURL
	}
	return models.SendSuccess(c, fiber.StatusCreated, "Keluhan berhasil dicatat", respData, nil)
}

func (h *ComplaintHandler) UploadImage(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
	}

	var exists int
	if err := h.DB.Get(&exists, `
		SELECT COUNT(1) FROM dbo.Complaint
		WHERE ComplaintId = @p1 AND TenantId = @p2 AND (@p3 = 0 OR PropertyId = @p3)
	`, id, tenantID, staffPropID); err != nil || exists == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}

	fileHeader, err := c.FormFile("image")
	if err != nil {
		fileHeader, err = c.FormFile("file")
	}
	if err != nil || fileHeader == nil {
		return models.SendError(c, fiber.StatusBadRequest, "MISSING_FILE", "File gambar wajib diunggah (field: image)")
	}

	if fileHeader.Size > 5*1024*1024 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "FILE_TOO_LARGE", "Ukuran gambar maksimal 5 MB")
	}

	ext := strings.ToLower(filepath.Ext(fileHeader.Filename))
	contentType, ok := complaintImageContentType(ext)
	if !ok {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_FILE_TYPE", "Format gambar harus JPG, PNG, atau WEBP")
	}

	srcFile, err := fileHeader.Open()
	if err != nil {
		log.Println("FS ERROR UploadImage Open:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "UPLOAD_ERROR", "Gagal membaca file gambar")
	}
	defer srcFile.Close()

	data, err := io.ReadAll(io.LimitReader(srcFile, 5*1024*1024+1))
	if err != nil {
		log.Println("FS ERROR UploadImage ReadAll:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "UPLOAD_ERROR", "Gagal membaca konten file gambar")
	}
	if len(data) > 5*1024*1024 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "FILE_TOO_LARGE", "Ukuran gambar maksimal 5 MB")
	}
	detectedType, validMagic := isValidComplaintImageBytes(data)
	if !validMagic {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_FILE_TYPE", "Isi file bukan gambar JPG, PNG, atau WEBP yang valid")
	}
	contentType = detectedType

	filename := fmt.Sprintf("complaint_%d_%d%s", id, time.Now().UnixNano(), ext)
	imageURL, err := storage.UploadComplaintImage(filename, contentType, data)
	if err != nil {
		log.Println("STORAGE ERROR UploadImage:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "UPLOAD_ERROR", "Gagal menyimpan file gambar")
	}

	if _, err := h.DB.Exec(`
		UPDATE dbo.Complaint
		SET ImageUrl = @p1, ModifiedDate = SYSDATETIME(), ModifiedBy = @p2
		WHERE ComplaintId = @p3 AND TenantId = @p4
	`, imageURL, userID, id, tenantID); err != nil {
		log.Println("SQL ERROR Complaint.UploadImage:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan URL gambar ke database")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Gambar bukti keluhan berhasil diunggah", fiber.Map{
		"id":       strconv.FormatInt(id, 10),
		"imageUrl": imageURL,
	}, nil)
}

func (h *ComplaintHandler) UploadDraftImage(c fiber.Ctx) error {
	userID, _ := c.Locals("userId").(int64)

	fileHeader, err := c.FormFile("image")
	if err != nil {
		fileHeader, err = c.FormFile("file")
	}
	if err != nil || fileHeader == nil {
		return models.SendError(c, fiber.StatusBadRequest, "MISSING_FILE", "File gambar wajib diunggah (field: image)")
	}

	if fileHeader.Size > 5*1024*1024 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "FILE_TOO_LARGE", "Ukuran gambar maksimal 5 MB")
	}

	ext := strings.ToLower(filepath.Ext(fileHeader.Filename))
	contentType, ok := complaintImageContentType(ext)
	if !ok {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_FILE_TYPE", "Format gambar harus JPG, PNG, atau WEBP")
	}

	srcFile, err := fileHeader.Open()
	if err != nil {
		log.Println("FS ERROR UploadDraftImage Open:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "UPLOAD_ERROR", "Gagal membaca file gambar")
	}
	defer srcFile.Close()

	data, err := io.ReadAll(io.LimitReader(srcFile, 5*1024*1024+1))
	if err != nil {
		log.Println("FS ERROR UploadDraftImage ReadAll:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "UPLOAD_ERROR", "Gagal membaca konten file gambar")
	}
	if len(data) > 5*1024*1024 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "FILE_TOO_LARGE", "Ukuran gambar maksimal 5 MB")
	}
	detectedType, validMagic := isValidComplaintImageBytes(data)
	if !validMagic {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_FILE_TYPE", "Isi file bukan gambar JPG, PNG, atau WEBP yang valid")
	}
	contentType = detectedType

	filename := fmt.Sprintf("complaint_req_%d_%d%s", userID, time.Now().UnixNano(), ext)
	imageURL, err := storage.UploadComplaintImage(filename, contentType, data)
	if err != nil {
		log.Println("STORAGE ERROR UploadDraftImage:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "UPLOAD_ERROR", "Gagal menyimpan file gambar")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Gambar bukti berhasil diunggah", fiber.Map{
		"imageUrl": imageURL,
	}, nil)
}

func (h *ComplaintHandler) ServeImage(c fiber.Ctx) error {
	safeName := filepath.Base(c.Params("filename"))
	if safeName == "" || safeName == "." || safeName == ".." {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_FILENAME", "Nama file tidak valid")
	}
	if _, ok := complaintImageContentType(filepath.Ext(safeName)); !ok {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_FILE_TYPE", "Format file tidak didukung")
	}
	fullPath := filepath.Join(".", "uploads", "complaints", safeName)
	if _, err := os.Stat(fullPath); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Gambar tidak ditemukan")
	}
	c.Set("X-Content-Type-Options", "nosniff")
	return c.SendFile(fullPath)
}

func (h *ComplaintHandler) Resolve(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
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
		  AND (@p6 = 0 OR PropertyId = @p6)
	`, req.InvestigationNotes, summary, userID, id, tenantID, staffPropID)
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

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
	}

	var req ComplaintRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	status := strings.TrimSpace(strings.ToUpper(req.Status))
	severity := strings.TrimSpace(strings.ToUpper(req.Severity))
	subject := strings.TrimSpace(req.Subject)
	description := strings.TrimSpace(req.Description)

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
		  AND (@p10 = 0 OR PropertyId = @p10)
	`, subject, description, severity, status, req.InvestigationNotes, req.ResolutionSummary, userID, id, tenantID, staffPropID)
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

func (h *ComplaintHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID keluhan tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat menghapus keluhan")
	}

	var meta struct {
		ComplaintNumber string `db:"ComplaintNumber"`
		PropertyID      int64  `db:"PropertyId"`
		Status          string `db:"Status"`
	}
	if err := h.DB.Get(&meta, `
		SELECT ComplaintNumber, PropertyId, Status
		FROM dbo.Complaint
		WHERE ComplaintId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}

	upperStatus := strings.ToUpper(strings.TrimSpace(meta.Status))
	if upperStatus != "RESOLVED" && upperStatus != "CLOSED" && upperStatus != "CANCELLED" {
		return models.SendError(c, fiber.StatusConflict, "COMPLAINT_ACTIVE", "Keluhan masih berstatus aktif. Selesaikan (RESOLVED) terlebih dahulu sebelum menghapus.")
	}

	res, err := h.DB.Exec(`
		DELETE FROM dbo.Complaint
		WHERE ComplaintId = @p1 AND TenantId = @p2
	`, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Complaint.Delete:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Keluhan tidak dapat dihapus karena masih terhubung dengan data lain di database.")
	}

	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Keluhan tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Complaint", &id, "HARD_DELETE", fiber.Map{
		"complaintNumber": meta.ComplaintNumber,
		"propertyId":      meta.PropertyID,
		"status":          meta.Status,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Riwayat keluhan berhasil dihapus permanen", nil, nil)
}