package handlers

import (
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

type InvoiceHandler struct {
	DB *sqlx.DB
}

type InvoiceDetailRow struct {
	DetailID        StringID `db:"DetailId" json:"id"`
	InvoiceID       int64    `db:"InvoiceId" json:"-"`
	ItemDescription string   `db:"ItemDescription" json:"itemDescription"`
	Description     string   `db:"-" json:"description"`
	Quantity        int      `db:"Quantity" json:"quantity"`
	UnitPrice       float64  `db:"UnitPrice" json:"unitPrice"`
	Amount          float64  `db:"Amount" json:"amount"`
	Subtotal        float64  `db:"-" json:"subtotal"`
}

type InvoiceRow struct {
	InvoiceID      StringID           `db:"InvoiceId" json:"id"`
	TenantID       StringID           `db:"TenantId" json:"tenantId"`
	PropertyID     *StringID          `db:"PropertyId" json:"propertyId,omitempty"`
	ContractID     *StringID          `db:"ContractId" json:"contractId"`
	ContractNumber *string            `db:"ContractNumber" json:"contractNumber,omitempty"`
	UnitCode       *string            `db:"UnitCode" json:"unitCode,omitempty"`
	CustomerID     StringID           `db:"CustomerId" json:"customerId"`
	CustomerName   string             `db:"CustomerName" json:"customerName"`
	InvoiceNumber  string             `db:"InvoiceNumber" json:"invoiceNumber"`
	InvoiceDate    string             `db:"InvoiceDate" json:"invoiceDate"`
	DueDate        string             `db:"DueDate" json:"dueDate"`
	SubTotal       float64            `db:"SubTotal" json:"subTotal"`
	TaxAmount      float64            `db:"TaxAmount" json:"taxAmount"`
	DiscountAmount float64            `db:"DiscountAmount" json:"discountAmount"`
	TotalAmount    float64            `db:"TotalAmount" json:"totalAmount"`
	PaidAmount     float64            `db:"PaidAmount" json:"paidAmount"`
	BalanceAmount  float64            `db:"BalanceAmount" json:"balanceAmount"`
	Status         string             `db:"Status" json:"status"`
	Items          []InvoiceDetailRow `db:"-" json:"items"`
}

type PaymentRow struct {
	PaymentID       StringID `db:"PaymentId" json:"id"`
	InvoiceID       StringID `db:"InvoiceId" json:"invoiceId"`
	PaymentMethodID StringID `db:"PaymentMethodId" json:"paymentMethodId"`
	PaymentNumber   string   `db:"PaymentNumber" json:"paymentNumber"`
	PaymentDate     string   `db:"PaymentDate" json:"paymentDate"`
	Amount          float64  `db:"Amount" json:"amount"`
	ReferenceNo     *string  `db:"ReferenceNo" json:"referenceNo,omitempty"`
	Status          string   `db:"Status" json:"status"`
}

type InvoiceItemInput struct {
	ItemDescription string      `json:"itemDescription"`
	Description     string      `json:"description"`
	Quantity        FlexInt     `json:"quantity"`
	UnitPrice       FlexFloat64 `json:"unitPrice"`
}

type InvoiceRequest struct {
	ContractID     NullableFlexInt64  `json:"contractId"`
	CustomerID     FlexInt64          `json:"customerId"`
	InvoiceNumber  string             `json:"invoiceNumber"`
	InvoiceDate    string             `json:"invoiceDate"`
	DueDate        string             `json:"dueDate"`
	SubTotal       FlexFloat64        `json:"subTotal"`
	Amount         FlexFloat64        `json:"amount"`
	TotalAmount    FlexFloat64        `json:"totalAmount"`
	TaxAmount      FlexFloat64        `json:"taxAmount"`
	DiscountAmount FlexFloat64        `json:"discountAmount"`
	Status         string             `json:"status"`
	Items          []InvoiceItemInput `json:"items"`
}

type PaymentRequest struct {
	InvoiceID       FlexInt64   `json:"invoiceId"`
	PaymentMethodID FlexInt64   `json:"paymentMethodId"`
	Amount          FlexFloat64 `json:"amount"`
	ReferenceNo     *string     `json:"referenceNo"`
	PaymentDate     string      `json:"paymentDate"`
}

type VoidInvoiceRequest struct {
	Reason     string `json:"reason"`
	VoidReason string `json:"voidReason"`
}

func (h *InvoiceHandler) attachInvoiceDetails(tenantID int64, items []InvoiceRow) {
	if len(items) == 0 {
		return
	}
	var allDetails []InvoiceDetailRow
	_ = h.DB.Select(&allDetails, `
		SELECT DetailId, InvoiceId, ItemDescription, Quantity, UnitPrice, Amount
		FROM dbo.InvoiceDetail
		WHERE TenantId = @p1
		ORDER BY DetailId ASC
	`, tenantID)

	byInvoice := make(map[int64][]InvoiceDetailRow, len(items))
	for _, d := range allDetails {
		d.Description = d.ItemDescription
		d.Subtotal = d.Amount
		byInvoice[d.InvoiceID] = append(byInvoice[d.InvoiceID], d)
	}
	for i := range items {
		invID := int64(items[i].InvoiceID)
		if list, ok := byInvoice[invID]; ok {
			items[i].Items = list
		} else {
			items[i].Items = []InvoiceDetailRow{}
		}
	}
}

func (h *InvoiceHandler) List(c fiber.Ctx) error {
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
	searchPattern := "%" + escapeSQLLike(search) + "%"

	var total int
	_ = h.DB.Get(&total, `
		SELECT COUNT(1)
		FROM dbo.Invoice i
		INNER JOIN dbo.Customer cust ON i.CustomerId = cust.CustomerId
		LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
		WHERE i.TenantId = @p1
		  AND (@p2 = 0 OR rc.PropertyId = @p2)
		  AND (@p3 = '' OR i.Status = @p3)
		  AND (@p4 = '' OR i.InvoiceNumber LIKE @p5 OR cust.FullName LIKE @p5)
	`, tenantID, propertyID, status, search, searchPattern)

	var items []InvoiceRow
	err := h.DB.Select(&items, `
		SELECT i.InvoiceId, i.TenantId, rc.PropertyId, i.ContractId, rc.ContractNumber, u.UnitCode,
		       i.CustomerId, cust.FullName AS CustomerName, i.InvoiceNumber,
		       CONVERT(VARCHAR(10), i.InvoiceDate, 23) AS InvoiceDate,
		       CONVERT(VARCHAR(10), i.DueDate, 23) AS DueDate,
		       i.SubTotal, i.TaxAmount, i.DiscountAmount, i.TotalAmount, i.PaidAmount, i.BalanceAmount, i.Status
		FROM dbo.Invoice i
		INNER JOIN dbo.Customer cust ON i.CustomerId = cust.CustomerId
		LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
		LEFT JOIN dbo.Unit u ON rc.UnitId = u.UnitId
		WHERE i.TenantId = @p1
		  AND (@p2 = 0 OR rc.PropertyId = @p2)
		  AND (@p3 = '' OR i.Status = @p3)
		  AND (@p4 = '' OR i.InvoiceNumber LIKE @p5 OR cust.FullName LIKE @p5)
		ORDER BY i.InvoiceId DESC
		OFFSET @p6 ROWS FETCH NEXT @p7 ROWS ONLY
	`, tenantID, propertyID, status, search, searchPattern, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Invoice.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar tagihan")
	}
	if items == nil {
		items = []InvoiceRow{}
	}
	h.attachInvoiceDetails(tenantID, items)

	return models.SendSuccess(c, fiber.StatusOK, "Daftar tagihan berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *InvoiceHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tagihan tidak valid")
	}

	var inv InvoiceRow
	err = h.DB.Get(&inv, `
		SELECT i.InvoiceId, i.TenantId, rc.PropertyId, i.ContractId, rc.ContractNumber, u.UnitCode,
		       i.CustomerId, cust.FullName AS CustomerName, i.InvoiceNumber,
		       CONVERT(VARCHAR(10), i.InvoiceDate, 23) AS InvoiceDate,
		       CONVERT(VARCHAR(10), i.DueDate, 23) AS DueDate,
		       i.SubTotal, i.TaxAmount, i.DiscountAmount, i.TotalAmount, i.PaidAmount, i.BalanceAmount, i.Status
		FROM dbo.Invoice i
		INNER JOIN dbo.Customer cust ON i.CustomerId = cust.CustomerId
		LEFT JOIN dbo.RentalContract rc ON i.ContractId = rc.ContractId
		LEFT JOIN dbo.Unit u ON rc.UnitId = u.UnitId
		WHERE i.InvoiceId = @p1 AND i.TenantId = @p2
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tagihan tidak ditemukan")
	}

	var details []InvoiceDetailRow
	_ = h.DB.Select(&details, `SELECT DetailId, InvoiceId, ItemDescription, Quantity, UnitPrice, Amount FROM dbo.InvoiceDetail WHERE InvoiceId = @p1 AND TenantId = @p2 ORDER BY DetailId ASC`, id, tenantID)
	if details == nil {
		details = []InvoiceDetailRow{}
	}
	for i := range details {
		details[i].Description = details[i].ItemDescription
		details[i].Subtotal = details[i].Amount
	}
	inv.Items = details

	var payments []PaymentRow
	_ = h.DB.Select(&payments, `
		SELECT PaymentId, InvoiceId, PaymentMethodId, PaymentNumber,
		       CONVERT(VARCHAR(19), PaymentDate, 120) AS PaymentDate,
		       Amount, ReferenceNo, Status
		FROM dbo.Payment WHERE InvoiceId = @p1 AND TenantId = @p2 ORDER BY PaymentId DESC
	`, id, tenantID)
	if payments == nil {
		payments = []PaymentRow{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Detail tagihan berhasil dimuat", fiber.Map{
		"invoice":  inv,
		"details":  details,
		"payments": payments,
	}, nil)
}

func (h *InvoiceHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req InvoiceRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	customerID := int64(req.CustomerID)
	var contractRent float64
	var contractNumber *string
	var unitCode *string
	var propertyID *int64
	if req.ContractID.Value != nil && *req.ContractID.Value > 0 {
		var cInfo struct {
			PropertyID     int64   `db:"PropertyId"`
			ContractNumber string  `db:"ContractNumber"`
			UnitCode       string  `db:"UnitCode"`
			RentAmount     float64 `db:"RentAmount"`
		}
		if err := h.DB.Get(&cInfo, `
			SELECT rc.PropertyId, rc.ContractNumber, u.UnitCode, rc.RentAmount
			FROM dbo.RentalContract rc
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE rc.ContractId = @p1 AND rc.TenantId = @p2
		`, *req.ContractID.Value, tenantID); err == nil {
			contractRent = cInfo.RentAmount
			contractNumber = &cInfo.ContractNumber
			unitCode = &cInfo.UnitCode
			propertyID = &cInfo.PropertyID
		}
		if customerID == 0 {
			_ = h.DB.Get(&customerID, `SELECT TOP 1 CustomerId FROM dbo.ContractCustomer WHERE ContractId = @p1 AND TenantId = @p2 ORDER BY IsPrimary DESC`, *req.ContractID.Value, tenantID)
		}
	}

	if customerID == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Pelanggan atau kontrak wajib dipilih")
	}

	var customerName string
	_ = h.DB.Get(&customerName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2`, customerID, tenantID)

	invoiceDate := strings.TrimSpace(req.InvoiceDate)
	if len(invoiceDate) >= 10 {
		invoiceDate = invoiceDate[:10]
	}
	if invoiceDate == "" {
		invoiceDate = time.Now().Format("2006-01-02")
	}

	dueDate := strings.TrimSpace(req.DueDate)
	if len(dueDate) >= 10 {
		dueDate = dueDate[:10]
	}
	if dueDate == "" {
		dueDate = time.Now().AddDate(0, 0, 7).Format("2006-01-02")
	}

	if dueDate < invoiceDate {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tanggal jatuh tempo tidak boleh mendahului tanggal tagihan")
	}

	explicitAmountProvided := len(req.Items) > 0 || float64(req.SubTotal) > 0 || float64(req.TotalAmount) > 0 || float64(req.Amount) > 0
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		if explicitAmountProvided {
			status = "ISSUED"
		} else {
			status = "DRAFT"
		}
	}

	subTotal := float64(req.SubTotal)
	if len(req.Items) > 0 {
		subTotal = 0
		for _, it := range req.Items {
			qty := int(it.Quantity)
			if qty <= 0 {
				qty = 1
			}
			subTotal += float64(qty) * float64(it.UnitPrice)
		}
	}
	if subTotal <= 0 {
		subTotal = float64(req.TotalAmount)
	}
	if subTotal <= 0 {
		subTotal = float64(req.Amount)
	}
	if subTotal <= 0 && status != "DRAFT" {
		subTotal = contractRent
	}

	tax := float64(req.TaxAmount)
	discount := float64(req.DiscountAmount)
	totalAmount := subTotal + tax - discount
	if totalAmount < 0 {
		totalAmount = 0
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	invNumber := strings.TrimSpace(req.InvoiceNumber)
	if invNumber == "" {
		var maxInvID int64
		_ = tx.Get(&maxInvID, `SELECT COALESCE(MAX(InvoiceId), 0) FROM dbo.Invoice WHERE TenantId = @p1`, tenantID)
		invNumber = nextUniqueCode(
			tx,
			`SELECT COUNT(1) FROM dbo.Invoice WHERE TenantId = @p1 AND InvoiceNumber = @p2`,
			tenantID,
			fmt.Sprintf("INV-%s-", time.Now().Format("200601")),
			4,
			maxInvID,
		)
	}

	var invoiceID int64
	err = tx.Get(&invoiceID, `
		INSERT INTO dbo.Invoice (
			TenantId, ContractId, CustomerId, InvoiceNumber, InvoiceDate, DueDate,
			SubTotal, TaxAmount, DiscountAmount, TotalAmount, PaidAmount, Status, CreatedBy
		)
		OUTPUT INSERTED.InvoiceId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, 0, @p11, @p12)
	`, tenantID, req.ContractID.Value, customerID, invNumber, invoiceDate, dueDate,
		subTotal, tax, discount, totalAmount, status, userID)
	if err != nil {
		log.Println("SQL ERROR Invoice.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat tagihan (pastikan tanggal jatuh tempo >= tanggal tagihan dan nomor tagihan unik)")
	}

	createdItems := []InvoiceDetailRow{}
	if len(req.Items) > 0 {
		for _, it := range req.Items {
			desc := strings.TrimSpace(it.ItemDescription)
			if desc == "" {
				desc = strings.TrimSpace(it.Description)
			}
			if desc == "" {
				desc = "Biaya Sewa"
			}
			qty := int(it.Quantity)
			if qty <= 0 {
				qty = 1
			}
			uPrice := float64(it.UnitPrice)
			var detID int64
			if err := tx.Get(&detID, `
				INSERT INTO dbo.InvoiceDetail (InvoiceId, TenantId, ItemDescription, Quantity, UnitPrice)
				OUTPUT INSERTED.DetailId
				VALUES (@p1, @p2, @p3, @p4, @p5)
			`, invoiceID, tenantID, desc, qty, uPrice); err == nil {
				amt := float64(qty) * uPrice
				createdItems = append(createdItems, InvoiceDetailRow{
					DetailID:        StringID(detID),
					InvoiceID:       invoiceID,
					ItemDescription: desc,
					Description:     desc,
					Quantity:        qty,
					UnitPrice:       uPrice,
					Amount:          amt,
					Subtotal:        amt,
				})
			}
		}
	} else if subTotal > 0 {
		var detID int64
		if err := tx.Get(&detID, `
			INSERT INTO dbo.InvoiceDetail (InvoiceId, TenantId, ItemDescription, Quantity, UnitPrice)
			OUTPUT INSERTED.DetailId
			VALUES (@p1, @p2, 'Tagihan Sewa Unit', 1, @p3)
		`, invoiceID, tenantID, subTotal); err == nil {
			createdItems = append(createdItems, InvoiceDetailRow{
				DetailID:        StringID(detID),
				InvoiceID:       invoiceID,
				ItemDescription: "Tagihan Sewa Unit",
				Description:     "Tagihan Sewa Unit",
				Quantity:        1,
				UnitPrice:       subTotal,
				Amount:          subTotal,
				Subtotal:        subTotal,
			})
		}
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan tagihan")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Tagihan berhasil dibuat", fiber.Map{
		"id":             strconv.FormatInt(invoiceID, 10),
		"propertyId":     formatIDPtr(propertyID),
		"invoiceNumber":  invNumber,
		"customerId":     strconv.FormatInt(customerID, 10),
		"customerName":   customerName,
		"contractId":     formatIDPtr(req.ContractID.Value),
		"contractNumber": contractNumber,
		"unitCode":       unitCode,
		"invoiceDate":    invoiceDate,
		"dueDate":        dueDate,
		"totalAmount":    totalAmount,
		"paidAmount":     0,
		"balanceAmount":  totalAmount,
		"status":         status,
		"items":          createdItems,
	}, nil)
}

func (h *InvoiceHandler) AddDetail(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	invoiceID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tagihan tidak valid")
	}

	var req InvoiceItemInput
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	desc := strings.TrimSpace(req.ItemDescription)
	if desc == "" {
		desc = strings.TrimSpace(req.Description)
	}
	qty := int(req.Quantity)
	unitPrice := float64(req.UnitPrice)

	if desc == "" || qty <= 0 || unitPrice < 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Deskripsi wajib diisi, kuantitas harus lebih dari 0, dan harga satuan tidak boleh negatif")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	var inv struct {
		TaxAmount      float64 `db:"TaxAmount"`
		DiscountAmount float64 `db:"DiscountAmount"`
		PaidAmount     float64 `db:"PaidAmount"`
		Status         string  `db:"Status"`
	}
	if err := tx.Get(&inv, `
		SELECT TaxAmount, DiscountAmount, PaidAmount, Status
		FROM dbo.Invoice WHERE InvoiceId = @p1 AND TenantId = @p2
	`, invoiceID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tagihan tidak ditemukan")
	}
	if inv.Status == "PAID" || inv.Status == "VOID" || inv.Status == "CANCELLED" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_STATUS", "Tidak dapat menambah item pada tagihan yang sudah lunas atau dibatalkan")
	}

	var detailID int64
	err = tx.Get(&detailID, `
		INSERT INTO dbo.InvoiceDetail (InvoiceId, TenantId, ItemDescription, Quantity, UnitPrice)
		OUTPUT INSERTED.DetailId
		VALUES (@p1, @p2, @p3, @p4, @p5)
	`, invoiceID, tenantID, desc, qty, unitPrice)
	if err != nil {
		log.Println("SQL ERROR Invoice.AddDetail:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menambahkan item rincian tagihan")
	}

	var newSubTotal float64
	_ = tx.Get(&newSubTotal, `
		SELECT COALESCE(SUM(Amount), 0)
		FROM dbo.InvoiceDetail
		WHERE InvoiceId = @p1 AND TenantId = @p2
	`, invoiceID, tenantID)

	newTotal := newSubTotal + inv.TaxAmount - inv.DiscountAmount
	if newTotal < inv.PaidAmount {
		newTotal = inv.PaidAmount
	}

	_, err = tx.Exec(`
		UPDATE dbo.Invoice
		SET SubTotal = @p1, TotalAmount = @p2, ModifiedDate = SYSDATETIME(), ModifiedBy = @p3
		WHERE InvoiceId = @p4 AND TenantId = @p5
	`, newSubTotal, newTotal, userID, invoiceID, tenantID)
	if err != nil {
		log.Println("SQL ERROR Invoice.RecalculateTotal:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghitung ulang total tagihan")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan rincian tagihan")
	}

	subtotal := float64(qty) * unitPrice
	return models.SendSuccess(c, fiber.StatusCreated, "Rincian item tagihan berhasil ditambahkan", fiber.Map{
		"id":          strconv.FormatInt(detailID, 10),
		"invoiceId":   strconv.FormatInt(invoiceID, 10),
		"description": desc,
		"quantity":    qty,
		"unitPrice":   unitPrice,
		"subtotal":    subtotal,
		"totalAmount": newTotal,
	}, nil)
}

func (h *InvoiceHandler) Issue(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	invoiceID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tagihan tidak valid")
	}

	var status string
	if err := h.DB.Get(&status, `SELECT Status FROM dbo.Invoice WHERE InvoiceId = @p1 AND TenantId = @p2`, invoiceID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tagihan tidak ditemukan")
	}
	if status != "DRAFT" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_STATUS", "Hanya tagihan berstatus DRAFT yang dapat diterbitkan")
	}

	var detailCount int
	_ = h.DB.Get(&detailCount, `SELECT COUNT(1) FROM dbo.InvoiceDetail WHERE InvoiceId = @p1 AND TenantId = @p2`, invoiceID, tenantID)
	if detailCount == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tagihan wajib memiliki minimal 1 baris rincian item sebelum diterbitkan")
	}

	_, err = h.DB.Exec(`
		UPDATE dbo.Invoice
		SET Status = 'ISSUED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE InvoiceId = @p2 AND TenantId = @p3
	`, userID, invoiceID, tenantID)
	if err != nil {
		log.Println("SQL ERROR Invoice.Issue:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menerbitkan tagihan")
	}

	LogAudit(h.DB, tenantID, &userID, "Invoice", &invoiceID, "ISSUE", fiber.Map{
		"status": status,
	}, fiber.Map{
		"status": "ISSUED",
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Tagihan berhasil diterbitkan (ISSUED)", fiber.Map{
		"id":     strconv.FormatInt(invoiceID, 10),
		"status": "ISSUED",
	}, nil)
}

func (h *InvoiceHandler) Void(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	invoiceID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tagihan tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat membatalkan (Void) tagihan")
	}

	var req VoidInvoiceRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = strings.TrimSpace(req.VoidReason)
	}
	if len([]rune(reason)) < 3 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Alasan pembatalan (Void) wajib diisi minimal 3 karakter")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi pembatalan tagihan")
	}
	defer tx.Rollback()

	var inv struct {
		InvoiceNumber string  `db:"InvoiceNumber"`
		TotalAmount   float64 `db:"TotalAmount"`
		PaidAmount    float64 `db:"PaidAmount"`
		Status        string  `db:"Status"`
	}
	if err := tx.Get(&inv, `
		SELECT InvoiceNumber, TotalAmount, PaidAmount, Status
		FROM dbo.Invoice WITH (UPDLOCK, HOLDLOCK)
		WHERE InvoiceId = @p1 AND TenantId = @p2
	`, invoiceID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tagihan tidak ditemukan")
	}

	upperStatus := strings.ToUpper(strings.TrimSpace(inv.Status))
	if upperStatus == "VOID" || upperStatus == "CANCELLED" {
		return models.SendError(c, fiber.StatusConflict, "ALREADY_VOID", "Tagihan ini sudah berstatus dibatalkan (VOID)")
	}
	if upperStatus == "PAID" || inv.PaidAmount > 0 {
		return models.SendError(c, fiber.StatusConflict, "HAS_PAYMENTS", "Tagihan yang sudah menerima pembayaran tidak dapat dibatalkan")
	}

	var paymentCount int
	_ = tx.Get(&paymentCount, `
		SELECT COUNT(1)
		FROM dbo.Payment
		WHERE InvoiceId = @p1 AND TenantId = @p2
	`, invoiceID, tenantID)
	if paymentCount > 0 {
		return models.SendError(c, fiber.StatusConflict, "HAS_PAYMENTS", "Tagihan yang sudah memiliki riwayat pembayaran tidak dapat dibatalkan")
	}

	if _, err := tx.Exec(`
		UPDATE dbo.Invoice
		SET Status = 'VOID',
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p1
		WHERE InvoiceId = @p2 AND TenantId = @p3
	`, userID, invoiceID, tenantID); err != nil {
		log.Println("SQL ERROR Invoice.Void:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membatalkan tagihan (pastikan constraint Status mendukung 'VOID')")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan pembatalan tagihan")
	}

	LogAudit(h.DB, tenantID, &userID, "Invoice", &invoiceID, "VOID", fiber.Map{
		"invoiceNumber": inv.InvoiceNumber,
		"totalAmount":   inv.TotalAmount,
		"status":        inv.Status,
	}, fiber.Map{
		"invoiceNumber": inv.InvoiceNumber,
		"totalAmount":   inv.TotalAmount,
		"status":        "VOID",
		"voidReason":    reason,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Tagihan berhasil dibatalkan (VOID)", fiber.Map{
		"id":     strconv.FormatInt(invoiceID, 10),
		"status": "VOID",
	}, nil)
}

func (h *InvoiceHandler) RecordPayment(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req PaymentRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	invoiceID := int64(req.InvoiceID)
	if p := c.Params("id"); p != "" {
		invoiceID, _ = strconv.ParseInt(p, 10, 64)
	}
	amount := float64(req.Amount)

	if invoiceID == 0 || amount <= 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "ID tagihan dan nominal pembayaran (> 0) wajib diisi")
	}

	paymentMethodID := int64(req.PaymentMethodID)
	if paymentMethodID == 0 {
		_ = h.DB.Get(&paymentMethodID, `SELECT TOP 1 PaymentMethodId FROM dbo.PaymentMethod WHERE IsActive = 1 ORDER BY PaymentMethodId ASC`)
	}
	if paymentMethodID == 0 {
		_, _ = h.DB.Exec(`
			IF NOT EXISTS (SELECT 1 FROM dbo.PaymentMethod)
			BEGIN
				INSERT INTO dbo.PaymentMethod (MethodCode, MethodName, IsActive) VALUES
				('BANK_TRANSFER', 'Transfer Bank', 1),
				('CASH', 'Tunai', 1),
				('QRIS', 'QRIS', 1);
			END
		`)
		_ = h.DB.Get(&paymentMethodID, `SELECT TOP 1 PaymentMethodId FROM dbo.PaymentMethod ORDER BY PaymentMethodId ASC`)
	}
	if paymentMethodID == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Metode pembayaran belum tersedia di master data")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi pembayaran")
	}
	defer tx.Rollback()

	var inv struct {
		TotalAmount float64 `db:"TotalAmount"`
		PaidAmount  float64 `db:"PaidAmount"`
		Status      string  `db:"Status"`
	}
	if err := tx.Get(&inv, `
		SELECT TotalAmount, PaidAmount, Status
		FROM dbo.Invoice WITH (UPDLOCK, HOLDLOCK)
		WHERE InvoiceId = @p1 AND TenantId = @p2
	`, invoiceID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tagihan tidak ditemukan")
	}
	if inv.Status == "VOID" || inv.Status == "CANCELLED" || inv.Status == "PAID" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_STATUS", "Tagihan sudah lunas atau dibatalkan")
	}

	roundedAmount := math.Round(amount*100) / 100
	remaining := math.Round((inv.TotalAmount-inv.PaidAmount)*100) / 100
	if roundedAmount > remaining {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "OVERPAYMENT", "Nominal pembayaran melebihi sisa tagihan")
	}
	newPaid := math.Round((inv.PaidAmount+roundedAmount)*100) / 100

	var maxPayID int64
	_ = tx.Get(&maxPayID, `SELECT COALESCE(MAX(PaymentId), 0) FROM dbo.Payment WHERE TenantId = @p1`, tenantID)
	payNumber := nextUniqueCode(
		tx,
		`SELECT COUNT(1) FROM dbo.Payment WHERE TenantId = @p1 AND PaymentNumber = @p2`,
		tenantID,
		fmt.Sprintf("PAY-%s-", time.Now().Format("200601")),
		4,
		maxPayID,
	)

	var paymentID int64
	err = tx.Get(&paymentID, `
		INSERT INTO dbo.Payment (TenantId, InvoiceId, PaymentMethodId, PaymentNumber, PaymentDate, Amount, ReferenceNo)
		OUTPUT INSERTED.PaymentId
		VALUES (@p1, @p2, @p3, @p4, SYSDATETIME(), @p5, @p6)
	`, tenantID, invoiceID, paymentMethodID, payNumber, roundedAmount, req.ReferenceNo)
	if err != nil {
		log.Println("SQL ERROR Payment.Create:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mencatat pembayaran")
	}

	newStatus := inv.Status
	if newPaid >= math.Round(inv.TotalAmount*100)/100 {
		newPaid = inv.TotalAmount
		newStatus = "PAID"
	} else if newStatus == "DRAFT" {
		newStatus = "ISSUED"
	}

	_, err = tx.Exec(`
		UPDATE dbo.Invoice
		SET PaidAmount = @p1, Status = @p2, ModifiedDate = SYSDATETIME(), ModifiedBy = @p3
		WHERE InvoiceId = @p4 AND TenantId = @p5
	`, newPaid, newStatus, userID, invoiceID, tenantID)
	if err != nil {
		log.Println("SQL ERROR Invoice.UpdatePaid:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memperbarui status pembayaran tagihan")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan pembayaran")
	}

	balanceAfter := math.Round((inv.TotalAmount-newPaid)*100) / 100
	LogAudit(h.DB, tenantID, &userID, "Payment", &paymentID, "RECORD_PAYMENT", fiber.Map{
		"invoiceId":  invoiceID,
		"paidAmount": inv.PaidAmount,
		"status":     inv.Status,
	}, fiber.Map{
		"invoiceId":     invoiceID,
		"paymentNumber": payNumber,
		"amount":        roundedAmount,
		"paidAmount":    newPaid,
		"invoiceStatus": newStatus,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusCreated, "Pembayaran berhasil dicatat", fiber.Map{
		"id":            strconv.FormatInt(paymentID, 10),
		"invoiceId":     strconv.FormatInt(invoiceID, 10),
		"paymentNumber": payNumber,
		"amount":        roundedAmount,
		"paidAmount":    newPaid,
		"balanceAmount": balanceAfter,
		"invoiceStatus": newStatus,
	}, nil)
}