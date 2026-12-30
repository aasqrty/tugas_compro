package handlers

import (
	"log"
	"math"
	"strconv"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type DashboardHandler struct {
	DB *sqlx.DB
}

type unitStatusCount struct {
	Status string `db:"Status"`
	Total  int    `db:"Total"`
}

type dashboardKpiSummary struct {
	TotalUnits              int     `json:"totalUnits"`
	OccupiedUnits           int     `json:"occupiedUnits"`
	AvailableUnits          int     `json:"availableUnits"`
	MaintenanceUnits        int     `json:"maintenanceUnits"`
	OccupancyRate           float64 `json:"occupancyRate"`
	ActiveContracts         int     `json:"activeContracts"`
	ExpiringSoonContracts   int     `json:"expiringSoonContracts"`
	IssuedInvoicesAmount    float64 `json:"issuedInvoicesAmount"`
	DraftInvoicesCount      int     `json:"draftInvoicesCount"`
	IssuedInvoicesCount     int     `json:"issuedInvoicesCount"`
	OpenComplaintsCount     int     `json:"openComplaintsCount"`
	PendingMaintenanceCount int     `json:"pendingMaintenanceCount"`
}

type recentInvoiceItem struct {
	ID            string  `db:"Id" json:"id"`
	InvoiceNumber string  `db:"InvoiceNumber" json:"invoiceNumber"`
	CustomerName  string  `db:"CustomerName" json:"customerName"`
	UnitNumber    string  `db:"UnitNumber" json:"unitNumber"`
	DueDate       string  `db:"DueDate" json:"dueDate"`
	Amount        float64 `db:"Amount" json:"amount"`
	Status        string  `db:"Status" json:"status"`
}

type openComplaintItem struct {
	ID           string `db:"Id" json:"id"`
	TicketNumber string `db:"TicketNumber" json:"ticketNumber"`
	UnitNumber   string `db:"UnitNumber" json:"unitNumber"`
	Title        string `db:"Title" json:"title"`
	Severity     string `db:"Severity" json:"severity"`
	Status       string `db:"Status" json:"status"`
	CreatedAt    string `db:"CreatedAt" json:"createdAt"`
}

func (h *DashboardHandler) GetSummary(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	isStaff := middleware.IsStaff(c)

	var propertyID int64
	propertyIDStr := c.Query("propertyId")

	if isStaff {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		// Paksa filter ke properti milik Staff, abaikan query parameter dari klien
		propertyID = assignedID
		propertyIDStr = strconv.FormatInt(assignedID, 10)
	} else if propertyIDStr != "" {
		parsed, err := strconv.ParseInt(propertyIDStr, 10, 64)
		if err != nil {
			return models.SendError(c, fiber.StatusBadRequest, "INVALID_PARAMETER", "Parameter propertyId harus berupa angka")
		}
		propertyID = parsed
	}

	propertyName := "Semua Properti"
	if propertyID > 0 {
		_ = h.DB.Get(&propertyName, `
			SELECT PropertyName FROM dbo.Property
			WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0
		`, propertyID, tenantID)
	}

	// 1. Statistik Unit
	var statusRows []unitStatusCount
	if err := h.DB.Select(&statusRows, `
		SELECT Status, COUNT(1) AS Total
		FROM dbo.Unit
		WHERE TenantId = @p1 AND IsDeleted = 0
		  AND (@p2 = 0 OR PropertyId = @p2)
		GROUP BY Status
	`, tenantID, propertyID); err != nil {
		log.Println("SQL ERROR Dashboard.Units:", err)
	}

	counts := map[string]int{
		"AVAILABLE":   0,
		"OCCUPIED":    0,
		"MAINTENANCE": 0,
		"INACTIVE":    0,
	}
	totalUnits := 0
	for _, r := range statusRows {
		counts[r.Status] = r.Total
		totalUnits += r.Total
	}
	occupancyRate := 0.0
	if totalUnits > 0 {
		occupancyRate = math.Round((float64(counts["OCCUPIED"])/float64(totalUnits))*1000) / 10
	}

	// 2. Kontrak Aktif & Akan Berakhir dalam 30 Hari
	var activeContracts, expiringSoonContracts int
	_ = h.DB.Get(&activeContracts, `
		SELECT COUNT(1) FROM dbo.RentalContract
		WHERE TenantId = @p1 AND Status = 'ACTIVE'
		  AND (@p2 = 0 OR PropertyId = @p2)
	`, tenantID, propertyID)

	_ = h.DB.Get(&expiringSoonContracts, `
		SELECT COUNT(1) FROM dbo.RentalContract
		WHERE TenantId = @p1 AND Status = 'ACTIVE'
		  AND (@p2 = 0 OR PropertyId = @p2)
		  AND EndDate >= CAST(SYSDATETIME() AS DATE)
		  AND EndDate <= DATEADD(DAY, 30, CAST(SYSDATETIME() AS DATE))
	`, tenantID, propertyID)

	// 3. Statistik Invoice (Khusus ADMIN; Staff tidak melihat data keuangan)
	var draftInvoicesCount, issuedInvoicesCount int
	var issuedInvoicesAmount float64
	recentInvoices := []recentInvoiceItem{}

	if !isStaff {
		_ = h.DB.Get(&draftInvoicesCount, `
			SELECT COUNT(1)
			FROM dbo.Invoice i
			LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
			WHERE i.TenantId = @p1 AND i.Status = 'DRAFT'
			  AND (@p2 = 0 OR COALESCE(rc.PropertyId, @p2) = @p2)
		`, tenantID, propertyID)

		_ = h.DB.Get(&issuedInvoicesCount, `
			SELECT COUNT(1)
			FROM dbo.Invoice i
			LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
			WHERE i.TenantId = @p1 AND i.Status = 'ISSUED'
			  AND (@p2 = 0 OR COALESCE(rc.PropertyId, @p2) = @p2)
		`, tenantID, propertyID)

		_ = h.DB.Get(&issuedInvoicesAmount, `
			SELECT COALESCE(SUM(i.TotalAmount), 0)
			FROM dbo.Invoice i
			LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
			WHERE i.TenantId = @p1 AND i.Status = 'ISSUED'
			  AND (@p2 = 0 OR COALESCE(rc.PropertyId, @p2) = @p2)
		`, tenantID, propertyID)

		if err := h.DB.Select(&recentInvoices, `
			SELECT TOP 5
			       CAST(i.InvoiceId AS VARCHAR(20)) AS Id,
			       i.InvoiceNumber,
			       cust.FullName AS CustomerName,
			       COALESCE(u.UnitCode, '-') AS UnitNumber,
			       CONVERT(VARCHAR(10), i.DueDate, 23) AS DueDate,
			       i.TotalAmount AS Amount,
			       i.Status
			FROM dbo.Invoice i
			INNER JOIN dbo.Customer cust ON i.CustomerId = cust.CustomerId
			LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
			LEFT JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE i.TenantId = @p1 AND i.Status IN ('DRAFT', 'ISSUED')
			  AND (@p2 = 0 OR COALESCE(rc.PropertyId, @p2) = @p2)
			ORDER BY i.InvoiceId DESC
		`, tenantID, propertyID); err != nil {
			log.Println("SQL ERROR Dashboard.RecentInvoices:", err)
		}
		if recentInvoices == nil {
			recentInvoices = []recentInvoiceItem{}
		}
	}

	// 4. Keluhan Aktif & Maintenance Pending
	var openComplaintsCount, pendingMaintenanceCount int
	_ = h.DB.Get(&openComplaintsCount, `
		SELECT COUNT(1) FROM dbo.Complaint
		WHERE TenantId = @p1 AND Status IN ('OPEN', 'IN_PROGRESS')
		  AND (@p2 = 0 OR PropertyId = @p2)
	`, tenantID, propertyID)

	_ = h.DB.Get(&pendingMaintenanceCount, `
		SELECT COUNT(1) FROM dbo.MaintenanceRequest
		WHERE TenantId = @p1 AND Status IN ('SUBMITTED', 'ACKNOWLEDGED', 'IN_PROGRESS')
		  AND (@p2 = 0 OR PropertyId = @p2)
	`, tenantID, propertyID)

	// 5. Daftar Keluhan Terbuka
	var openComplaints []openComplaintItem
	if err := h.DB.Select(&openComplaints, `
		SELECT TOP 5
		       CAST(cp.ComplaintId AS VARCHAR(20)) AS Id,
		       cp.ComplaintNumber AS TicketNumber,
		       COALESCE(unitInfo.UnitCode, '-') AS UnitNumber,
		       COALESCE(NULLIF(cp.Subject, ''), cp.Description) AS Title,
		       cp.Severity,
		       CASE WHEN cp.Status = 'IN_PROGRESS' THEN 'IN_PROGRESS' ELSE 'OPEN' END AS Status,
		       CONVERT(VARCHAR(19), cp.CreatedDate, 120) AS CreatedAt
		FROM dbo.Complaint cp
		OUTER APPLY (
			SELECT TOP 1 u.UnitCode
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE cc.CustomerId = cp.ReporterCustomerId AND rc.TenantId = cp.TenantId
			ORDER BY rc.ContractId DESC
		) unitInfo
		WHERE cp.TenantId = @p1 AND cp.Status IN ('OPEN', 'IN_PROGRESS')
		  AND (@p2 = 0 OR cp.PropertyId = @p2)
		ORDER BY cp.ComplaintId DESC
	`, tenantID, propertyID); err != nil {
		log.Println("SQL ERROR Dashboard.OpenComplaints:", err)
	}
	if openComplaints == nil {
		openComplaints = []openComplaintItem{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Ringkasan dashboard berhasil dimuat", fiber.Map{
		"propertyId":   propertyIDStr,
		"propertyName": propertyName,
		"kpi": dashboardKpiSummary{
			TotalUnits:              totalUnits,
			OccupiedUnits:           counts["OCCUPIED"],
			AvailableUnits:          counts["AVAILABLE"],
			MaintenanceUnits:        counts["MAINTENANCE"],
			OccupancyRate:           occupancyRate,
			ActiveContracts:         activeContracts,
			ExpiringSoonContracts:   expiringSoonContracts,
			IssuedInvoicesAmount:    issuedInvoicesAmount,
			DraftInvoicesCount:      draftInvoicesCount,
			IssuedInvoicesCount:     issuedInvoicesCount,
			OpenComplaintsCount:     openComplaintsCount,
			PendingMaintenanceCount: pendingMaintenanceCount,
		},
		"recentInvoices": recentInvoices,
		"openComplaints": openComplaints,
	}, nil)
}