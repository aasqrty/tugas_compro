package handlers

import (
	"fmt"
	"log"
	"strings"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type NotificationHandler struct {
	DB *sqlx.DB
}

type NotificationItem struct {
	ID        string `json:"id"`
	Type      string `json:"type"`
	Title     string `json:"title"`
	Message   string `json:"message"`
	Link      string `json:"link"`
	Severity  string `json:"severity"`
	CreatedAt string `json:"createdAt"`
}

func mapStaffEntityRoute(entityType string) string {
	switch strings.ToUpper(strings.TrimSpace(entityType)) {
	case "CUSTOMER":
		return "/customers"
	case "CONTRACT":
		return "/contracts"
	case "STAY_CHECKIN", "STAY_CHECKOUT":
		return "/contracts?tab=STAYS"
	case "COMPLAINT":
		return "/complaints"
	case "MAINTENANCE":
		return "/maintenance"
	default:
		return "/dashboard"
	}
}

func (h *NotificationHandler) GetSummary(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	items := []NotificationItem{}
	pendingRequestCount := 0
	shownPending := 0

	if middleware.IsStaff(c) {
		var rows []struct {
			RequestID    int64   `db:"RequestId"`
			EntityType   string  `db:"EntityType"`
			Summary      string  `db:"Summary"`
			Status       string  `db:"Status"`
			ReviewNote   *string `db:"ReviewNote"`
			ReviewedDate string  `db:"ReviewedDate"`
		}
		err := h.DB.Select(&rows, `
			SELECT TOP 10
			       RequestId, EntityType, Summary, Status, ReviewNote,
			       CONVERT(VARCHAR(19), COALESCE(ReviewedDate, CreatedDate), 126) AS ReviewedDate
			FROM dbo.StaffRequest
			WHERE TenantId = @p1
			  AND RequestedBy = @p2
			  AND Status IN ('ACCEPTED', 'REJECTED')
			  AND COALESCE(ReviewedDate, CreatedDate) >= DATEADD(DAY, -7, SYSDATETIME())
			ORDER BY COALESCE(ReviewedDate, CreatedDate) DESC, RequestId DESC
		`, tenantID, userID)
		if err != nil {
			log.Println("WARN Notification.StaffRequests:", err)
		} else {
			for _, r := range rows {
				severity := "success"
				title := "Pengajuan Disetujui"
				if r.Status == "REJECTED" {
					severity = "danger"
					title = "Pengajuan Ditolak"
				}
				msg := r.Summary
				if r.ReviewNote != nil && strings.TrimSpace(*r.ReviewNote) != "" {
					msg = fmt.Sprintf("%s — Catatan: %s", r.Summary, strings.TrimSpace(*r.ReviewNote))
				}
				items = append(items, NotificationItem{
					ID:        fmt.Sprintf("sr-rev-%d", r.RequestID),
					Type:      "REQUEST_REVIEWED",
					Title:     title,
					Message:   msg,
					Link:      mapStaffEntityRoute(r.EntityType),
					Severity:  severity,
					CreatedAt: r.ReviewedDate,
				})
			}
		}

		return models.SendSuccess(c, fiber.StatusOK, "Ringkasan notifikasi berhasil dimuat", fiber.Map{
			"pendingRequestCount": 0,
			"totalCount":          len(items),
			"items":               items,
		}, nil)
	}

	// --- ADMIN NOTIFICATIONS ---

	// 1. Hitung total StaffRequest PENDING
	if err := h.DB.Get(&pendingRequestCount, `
		SELECT COUNT(1)
		FROM dbo.StaffRequest
		WHERE TenantId = @p1 AND Status = 'PENDING'
	`, tenantID); err != nil {
		log.Println("WARN Notification.PendingCount:", err)
	}

	// 2. Top 5 StaffRequest PENDING
	var pendingRows []struct {
		RequestID     int64  `db:"RequestId"`
		PropertyName  string `db:"PropertyName"`
		RequesterName string `db:"RequesterName"`
		Summary       string `db:"Summary"`
		CreatedDate   string `db:"CreatedDate"`
	}
	if err := h.DB.Select(&pendingRows, `
		SELECT TOP 5
		       sr.RequestId, p.PropertyName, u.Username AS RequesterName,
		       sr.Summary, CONVERT(VARCHAR(19), sr.CreatedDate, 126) AS CreatedDate
		FROM dbo.StaffRequest sr
		INNER JOIN dbo.Property p ON sr.PropertyId = p.PropertyId
		INNER JOIN dbo.[User] u ON sr.RequestedBy = u.UserId
		WHERE sr.TenantId = @p1 AND sr.Status = 'PENDING'
		ORDER BY sr.RequestId DESC
	`, tenantID); err != nil {
		log.Println("WARN Notification.PendingList:", err)
	} else {
		shownPending = len(pendingRows)
		for _, r := range pendingRows {
			items = append(items, NotificationItem{
				ID:        fmt.Sprintf("sr-%d", r.RequestID),
				Type:      "STAFF_REQUEST",
				Title:     fmt.Sprintf("Pengajuan Staff (%s)", r.RequesterName),
				Message:   fmt.Sprintf("[%s] %s", r.PropertyName, r.Summary),
				Link:      "/requests",
				Severity:  "info",
				CreatedAt: r.CreatedDate,
			})
		}
	}

	// 3. Top 5 Kontrak ACTIVE yang berakhir dalam <= 14 hari
	var contractRows []struct {
		ContractID     int64  `db:"ContractId"`
		ContractNumber string `db:"ContractNumber"`
		UnitCode       string `db:"UnitCode"`
		PropertyName   string `db:"PropertyName"`
		EndDate        string `db:"EndDate"`
	}
	if err := h.DB.Select(&contractRows, `
		SELECT TOP 5
		       rc.ContractId, rc.ContractNumber, u.UnitCode, p.PropertyName,
		       CONVERT(VARCHAR(10), rc.EndDate, 23) AS EndDate
		FROM dbo.RentalContract rc
		INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
		INNER JOIN dbo.Property p ON rc.PropertyId = p.PropertyId
		WHERE rc.TenantId = @p1
		  AND rc.Status = 'ACTIVE'
		  AND rc.EndDate >= CAST(SYSDATETIME() AS DATE)
		  AND rc.EndDate <= DATEADD(DAY, 14, CAST(SYSDATETIME() AS DATE))
		ORDER BY rc.EndDate ASC
	`, tenantID); err != nil {
		log.Println("WARN Notification.ExpiringContracts:", err)
	} else {
		for _, r := range contractRows {
			items = append(items, NotificationItem{
				ID:        fmt.Sprintf("ctr-%d", r.ContractID),
				Type:      "EXPIRING_CONTRACT",
				Title:     fmt.Sprintf("Kontrak Segera Berakhir (%s)", r.UnitCode),
				Message:   fmt.Sprintf("%s · %s berakhir pada %s", r.PropertyName, r.ContractNumber, r.EndDate),
				Link:      "/contracts",
				Severity:  "warning",
				CreatedAt: r.EndDate + "T00:00:00",
			})
		}
	}

	// 4. Top 5 Invoice ISSUED yang melewati jatuh tempo
	var invoiceRows []struct {
		InvoiceID     int64  `db:"InvoiceId"`
		InvoiceNumber string `db:"InvoiceNumber"`
		CustomerName  string `db:"CustomerName"`
		DueDate       string `db:"DueDate"`
	}
	if err := h.DB.Select(&invoiceRows, `
		SELECT TOP 5
		       i.InvoiceId, i.InvoiceNumber, c.FullName AS CustomerName,
		       CONVERT(VARCHAR(10), i.DueDate, 23) AS DueDate
		FROM dbo.Invoice i
		INNER JOIN dbo.Customer c ON i.CustomerId = c.CustomerId
		WHERE i.TenantId = @p1
		  AND i.Status = 'ISSUED'
		  AND i.DueDate < CAST(SYSDATETIME() AS DATE)
		ORDER BY i.DueDate ASC
	`, tenantID); err != nil {
		log.Println("WARN Notification.OverdueInvoices:", err)
	} else {
		for _, r := range invoiceRows {
			items = append(items, NotificationItem{
				ID:        fmt.Sprintf("inv-%d", r.InvoiceID),
				Type:      "OVERDUE_INVOICE",
				Title:     fmt.Sprintf("Tagihan Jatuh Tempo (%s)", r.InvoiceNumber),
				Message:   fmt.Sprintf("Atas nama %s melewati jatuh tempo %s", r.CustomerName, r.DueDate),
				Link:      "/invoices",
				Severity:  "danger",
				CreatedAt: r.DueDate + "T00:00:00",
			})
		}
	}

	// 5. Top 5 Keluhan OPEN berprioritas HIGH
	var complaintRows []struct {
		ComplaintID  int64  `db:"ComplaintId"`
		PropertyName string `db:"PropertyName"`
		Subject      string `db:"Subject"`
		CreatedDate  string `db:"CreatedDate"`
	}
	if err := h.DB.Select(&complaintRows, `
		SELECT TOP 5
		       c.ComplaintId, p.PropertyName, c.Subject,
		       CONVERT(VARCHAR(19), c.CreatedDate, 126) AS CreatedDate
		FROM dbo.Complaint c
		INNER JOIN dbo.Property p ON c.PropertyId = p.PropertyId
		WHERE c.TenantId = @p1
		  AND c.Status = 'OPEN'
		  AND c.Severity = 'HIGH'
		ORDER BY c.ComplaintId DESC
	`, tenantID); err != nil {
		log.Println("WARN Notification.HighComplaints:", err)
	} else {
		for _, r := range complaintRows {
			items = append(items, NotificationItem{
				ID:        fmt.Sprintf("cmp-%d", r.ComplaintID),
				Type:      "HIGH_COMPLAINT",
				Title:     "Keluhan Prioritas Tinggi",
				Message:   fmt.Sprintf("[%s] %s", r.PropertyName, r.Subject),
				Link:      "/complaints",
				Severity:  "danger",
				CreatedAt: r.CreatedDate,
			})
		}
	}

	totalCount := len(items)
	if pendingRequestCount > shownPending {
		totalCount += pendingRequestCount - shownPending
	}

	return models.SendSuccess(c, fiber.StatusOK, "Ringkasan notifikasi berhasil dimuat", fiber.Map{
		"pendingRequestCount": pendingRequestCount,
		"totalCount":          totalCount,
		"items":               items,
	}, nil)
}