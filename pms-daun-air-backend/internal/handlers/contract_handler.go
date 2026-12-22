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

type ContractHandler struct {
	DB *sqlx.DB
}

type ContractMemberRow struct {
	ContractID   int64    `db:"ContractId" json:"-"`
	CustomerID   StringID `db:"CustomerId" json:"customerId"`
	CustomerName string   `db:"CustomerName" json:"customerName"`
	IsPrimary    bool     `db:"IsPrimary" json:"isPrimary"`
}

type StaySummaryRow struct {
	StayID       StringID `db:"StayId" json:"id"`
	ContractID   StringID `db:"ContractId" json:"contractId"`
	CustomerID   StringID `db:"CustomerId" json:"customerId"`
	CustomerName string   `db:"CustomerName" json:"customerName"`
	CheckInDate  string   `db:"CheckInDate" json:"checkInDate"`
	CheckOutDate *string  `db:"CheckOutDate" json:"checkOutDate,omitempty"`
	StayStatus   string   `db:"StayStatus" json:"stayStatus"`
}

type ContractRow struct {
	ContractID       StringID            `db:"ContractId" json:"id"`
	TenantID         StringID            `db:"TenantId" json:"tenantId"`
	PropertyID       StringID            `db:"PropertyId" json:"propertyId"`
	PropertyName     string              `db:"PropertyName" json:"propertyName"`
	UnitID           StringID            `db:"UnitId" json:"unitId"`
	UnitCode         string              `db:"UnitCode" json:"unitCode"`
	CustomerID       *StringID           `db:"CustomerId" json:"customerId"`
	CustomerName     *string             `db:"CustomerName" json:"customerName"`
	ContractNumber   string              `db:"ContractNumber" json:"contractNumber"`
	StartDate        string              `db:"StartDate" json:"startDate"`
	EndDate          string              `db:"EndDate" json:"endDate"`
	RentAmount       float64             `db:"RentAmount" json:"rentAmount"`
	MonthlyRent      float64             `db:"-" json:"monthlyRent"`
	DepositAmount    float64             `db:"DepositAmount" json:"depositAmount"`
	PaymentFrequency string              `db:"PaymentFrequency" json:"paymentFrequency"`
	PaymentDueDay    int                 `db:"PaymentDueDay" json:"paymentDueDay"`
	Status           string              `db:"Status" json:"status"`
	ContractStatus   string              `db:"-" json:"contractStatus"`
	Members          []ContractMemberRow `db:"-" json:"members"`
	Stay             *StaySummaryRow     `db:"-" json:"stay,omitempty"`
}

type ContractRequest struct {
	PropertyID           FlexInt64   `json:"propertyId"`
	UnitID               FlexInt64   `json:"unitId"`
	CustomerID           FlexInt64   `json:"customerId"`
	PrimaryCustomerID    FlexInt64   `json:"primaryCustomerId"`
	AdditionalCustomerID FlexInt64   `json:"additionalCustomerId"`
	ContractNumber       string      `json:"contractNumber"`
	StartDate            string      `json:"startDate"`
	EndDate              string      `json:"endDate"`
	RentAmount           FlexFloat64 `json:"rentAmount"`
	MonthlyRent          FlexFloat64 `json:"monthlyRent"`
	DepositAmount        FlexFloat64 `json:"depositAmount"`
	PaymentFrequency     string      `json:"paymentFrequency"`
	PaymentDueDay        FlexInt     `json:"paymentDueDay"`
	Status               string      `json:"status"`
}

type StayCheckInRequest struct {
	ContractID  FlexInt64 `json:"contractId"`
	CustomerID  FlexInt64 `json:"customerId"`
	CheckInDate string    `json:"checkInDate"`
}

type StayCheckOutRequest struct {
	CheckOutDate string `json:"checkOutDate"`
}

func (h *ContractHandler) hydrateContracts(tenantID int64, items []ContractRow) {
	if len(items) == 0 {
		return
	}

	var allMembers []ContractMemberRow
	_ = h.DB.Select(&allMembers, `
		SELECT cc.ContractId, cc.CustomerId, cust.FullName AS CustomerName, cc.IsPrimary
		FROM dbo.ContractCustomer cc
		INNER JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
		WHERE cc.TenantId = @p1
		ORDER BY cc.IsPrimary DESC, cc.CustomerId ASC
	`, tenantID)

	membersByContract := make(map[int64][]ContractMemberRow, len(items))
	for _, m := range allMembers {
		membersByContract[m.ContractID] = append(membersByContract[m.ContractID], m)
	}

	var allStays []StaySummaryRow
	_ = h.DB.Select(&allStays, `
		SELECT s.StayId, s.ContractId, s.CustomerId, cust.FullName AS CustomerName,
		       CONVERT(VARCHAR(10), s.CheckInDate, 23) AS CheckInDate,
		       CASE WHEN s.CheckOutDate IS NOT NULL THEN CONVERT(VARCHAR(10), s.CheckOutDate, 23) END AS CheckOutDate,
		       CASE WHEN s.CheckOutDate IS NOT NULL OR s.Status = 'CHECKED_OUT' THEN 'CHECKED_OUT' ELSE 'ACTIVE' END AS StayStatus
		FROM dbo.Stay s
		INNER JOIN dbo.Customer cust ON s.CustomerId = cust.CustomerId
		WHERE s.TenantId = @p1 AND s.Status <> 'CANCELLED'
		ORDER BY CASE WHEN s.Status = 'ACTIVE' AND s.CheckOutDate IS NULL THEN 0 ELSE 1 END, s.StayId DESC
	`, tenantID)

	stayByContract := make(map[int64]StaySummaryRow, len(items))
	for _, st := range allStays {
		cid := int64(st.ContractID)
		if _, exists := stayByContract[cid]; !exists {
			stayByContract[cid] = st
		}
	}

	for i := range items {
		cid := int64(items[i].ContractID)
		items[i].MonthlyRent = items[i].RentAmount
		items[i].ContractStatus = items[i].Status
		if mList, ok := membersByContract[cid]; ok {
			items[i].Members = mList
		} else {
			items[i].Members = []ContractMemberRow{}
		}
		if st, ok := stayByContract[cid]; ok {
			stCopy := st
			items[i].Stay = &stCopy
		}
	}
}

func (h *ContractHandler) List(c fiber.Ctx) error {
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
		FROM dbo.RentalContract rc
		INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
		LEFT JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId AND cc.IsPrimary = 1
		LEFT JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
		WHERE rc.TenantId = @p1
		  AND (@p2 = 0 OR rc.PropertyId = @p2)
		  AND (@p3 = '' OR rc.Status = @p3)
		  AND (@p4 = '' OR rc.ContractNumber LIKE @p5 OR u.UnitCode LIKE @p5 OR cust.FullName LIKE @p5)
	`, tenantID, propertyID, status, search, searchPattern)

	var items []ContractRow
	err := h.DB.Select(&items, `
		SELECT rc.ContractId, rc.TenantId, rc.PropertyId, p.PropertyName,
		       rc.UnitId, u.UnitCode, cc.CustomerId, cust.FullName AS CustomerName,
		       rc.ContractNumber,
		       CONVERT(VARCHAR(10), rc.StartDate, 23) AS StartDate,
		       CONVERT(VARCHAR(10), rc.EndDate, 23) AS EndDate,
		       rc.RentAmount, rc.DepositAmount, rc.PaymentFrequency, rc.PaymentDueDay, rc.Status
		FROM dbo.RentalContract rc
		INNER JOIN dbo.Property p ON rc.PropertyId = p.PropertyId
		INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
		LEFT JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId AND cc.IsPrimary = 1
		LEFT JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
		WHERE rc.TenantId = @p1
		  AND (@p2 = 0 OR rc.PropertyId = @p2)
		  AND (@p3 = '' OR rc.Status = @p3)
		  AND (@p4 = '' OR rc.ContractNumber LIKE @p5 OR u.UnitCode LIKE @p5 OR cust.FullName LIKE @p5)
		ORDER BY rc.ContractId DESC
		OFFSET @p6 ROWS FETCH NEXT @p7 ROWS ONLY
	`, tenantID, propertyID, status, search, searchPattern, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Contract.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar kontrak")
	}
	if items == nil {
		items = []ContractRow{}
	}
	h.hydrateContracts(tenantID, items)

	return models.SendSuccess(c, fiber.StatusOK, "Daftar kontrak berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *ContractHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID kontrak tidak valid")
	}

	var item ContractRow
	err = h.DB.Get(&item, `
		SELECT rc.ContractId, rc.TenantId, rc.PropertyId, p.PropertyName,
		       rc.UnitId, u.UnitCode, cc.CustomerId, cust.FullName AS CustomerName,
		       rc.ContractNumber,
		       CONVERT(VARCHAR(10), rc.StartDate, 23) AS StartDate,
		       CONVERT(VARCHAR(10), rc.EndDate, 23) AS EndDate,
		       rc.RentAmount, rc.DepositAmount, rc.PaymentFrequency, rc.PaymentDueDay, rc.Status
		FROM dbo.RentalContract rc
		INNER JOIN dbo.Property p ON rc.PropertyId = p.PropertyId
		INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
		LEFT JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId AND cc.IsPrimary = 1
		LEFT JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
		WHERE rc.ContractId = @p1 AND rc.TenantId = @p2
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kontrak tidak ditemukan")
	}
	rows := []ContractRow{item}
	h.hydrateContracts(tenantID, rows)

	return models.SendSuccess(c, fiber.StatusOK, "Detail kontrak berhasil dimuat", rows[0], nil)
}

func (h *ContractHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req ContractRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	unitID := int64(req.UnitID)
	customerID := int64(req.CustomerID)
	if customerID == 0 {
		customerID = int64(req.PrimaryCustomerID)
	}
	additionalID := int64(req.AdditionalCustomerID)
	if additionalID == customerID {
		additionalID = 0
	}

	startDate := strings.TrimSpace(req.StartDate)
	endDate := strings.TrimSpace(req.EndDate)
	if len(startDate) >= 10 {
		startDate = startDate[:10]
	}
	if len(endDate) >= 10 {
		endDate = endDate[:10]
	}

	if unitID == 0 || customerID == 0 || startDate == "" || endDate == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Unit, pelanggan, tanggal mulai, dan tanggal selesai wajib diisi")
	}
	if endDate < startDate {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tanggal selesai tidak boleh mendahului tanggal mulai (CK_Contract_Date)")
	}

	// Ambil PropertyId, UnitCode & BaseRent langsung dari Unit agar selalu konsisten
	var unitInfo struct {
		PropertyID int64   `db:"PropertyId"`
		UnitCode   string  `db:"UnitCode"`
		BaseRent   float64 `db:"BaseRent"`
	}
	if err := h.DB.Get(&unitInfo, `SELECT PropertyId, UnitCode, BaseRent FROM dbo.Unit WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, unitID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}

	var primaryCustomerName string
	if err := h.DB.Get(&primaryCustomerName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, customerID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pelanggan tidak ditemukan")
	}

	var additionalCustomerName string
	if additionalID > 0 {
		if err := h.DB.Get(&additionalCustomerName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, additionalID, tenantID); err != nil {
			additionalID = 0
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

	freq := strings.TrimSpace(strings.ToUpper(req.PaymentFrequency))
	if freq == "" {
		freq = "MONTHLY"
	}
	dueDay := int(req.PaymentDueDay)
	if dueDay < 1 || dueDay > 28 {
		dueDay = 5
	}
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = "ACTIVE"
	}

	contractNumber := strings.TrimSpace(req.ContractNumber)
	if contractNumber == "" {
		var count int
		_ = h.DB.Get(&count, `SELECT COUNT(1) FROM dbo.RentalContract WHERE TenantId = @p1`, tenantID)
		contractNumber = fmt.Sprintf("CTR-%s-%04d", time.Now().Format("200601"), count+1)
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	var contractID int64
	err = tx.Get(&contractID, `
		DECLARE @Inserted TABLE (ContractId BIGINT);
		INSERT INTO dbo.RentalContract (
			TenantId, PropertyId, UnitId, ContractNumber, StartDate, EndDate,
			RentAmount, DepositAmount, PaymentFrequency, PaymentDueDay, Status, CreatedBy
		)
		OUTPUT INSERTED.ContractId INTO @Inserted
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, @p11, @p12);
		SELECT ContractId FROM @Inserted;
	`, tenantID, unitInfo.PropertyID, unitID, contractNumber, startDate, endDate,
		rentAmount, depositAmount, freq, dueDay, status, userID)
	if err != nil {
		log.Println("SQL ERROR Contract.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONTRACT_CONFLICT", "Gagal membuat kontrak (unit mungkin sudah memiliki kontrak aktif pada rentang tanggal tersebut)")
	}

	_, err = tx.Exec(`
		INSERT INTO dbo.ContractCustomer (ContractId, CustomerId, TenantId, IsPrimary, JoinedDate)
		VALUES (@p1, @p2, @p3, 1, @p4)
	`, contractID, customerID, tenantID, startDate)
	if err != nil {
		log.Println("SQL ERROR ContractCustomer.Create:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menautkan pelanggan ke kontrak")
	}

	members := []ContractMemberRow{
		{
			ContractID:   contractID,
			CustomerID:   StringID(customerID),
			CustomerName: primaryCustomerName,
			IsPrimary:    true,
		},
	}

	if additionalID > 0 {
		if _, err := tx.Exec(`
			INSERT INTO dbo.ContractCustomer (ContractId, CustomerId, TenantId, IsPrimary, JoinedDate)
			VALUES (@p1, @p2, @p3, 0, @p4)
		`, contractID, additionalID, tenantID, startDate); err == nil {
			members = append(members, ContractMemberRow{
				ContractID:   contractID,
				CustomerID:   StringID(additionalID),
				CustomerName: additionalCustomerName,
				IsPrimary:    false,
			})
		} else {
			log.Println("SQL ERROR ContractCustomer.CreateAdditional:", err)
		}
	}

	var staySummary *StaySummaryRow
	if status == "ACTIVE" {
		_, err = tx.Exec(`
			UPDATE dbo.Unit
			SET Status = 'OCCUPIED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
			WHERE UnitId = @p2 AND TenantId = @p3
		`, userID, unitID, tenantID)
		if err != nil {
			log.Println("SQL ERROR Unit.SetOccupied:", err)
			return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memperbarui status unit")
		}

		var stayID int64
		err = tx.Get(&stayID, `
			INSERT INTO dbo.Stay (TenantId, ContractId, CustomerId, UnitId, CheckInDate, CreatedBy)
			OUTPUT INSERTED.StayId
			VALUES (@p1, @p2, @p3, @p4, @p5, @p6)
		`, tenantID, contractID, customerID, unitID, startDate, userID)
		if err != nil {
			log.Println("SQL ERROR Stay.Create:", err)
			return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mencatat status hunian (Stay)")
		}
		staySummary = &StaySummaryRow{
			StayID:       StringID(stayID),
			ContractID:   StringID(contractID),
			CustomerID:   StringID(customerID),
			CustomerName: primaryCustomerName,
			CheckInDate:  startDate,
			StayStatus:   "ACTIVE",
		}
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan transaksi kontrak")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Kontrak sewa berhasil dibuat", fiber.Map{
		"id":               strconv.FormatInt(contractID, 10),
		"propertyId":       strconv.FormatInt(unitInfo.PropertyID, 10),
		"unitId":           strconv.FormatInt(unitID, 10),
		"unitCode":         unitInfo.UnitCode,
		"customerId":       strconv.FormatInt(customerID, 10),
		"contractNumber":   contractNumber,
		"startDate":        startDate,
		"endDate":          endDate,
		"rentAmount":       rentAmount,
		"monthlyRent":      rentAmount,
		"depositAmount":    depositAmount,
		"paymentFrequency": freq,
		"paymentDueDay":    dueDay,
		"status":           status,
		"contractStatus":   status,
		"members":          members,
		"stay":             staySummary,
	}, nil)
}

func (h *ContractHandler) CheckInStay(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req StayCheckInRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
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
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "ID kontrak dan penghuni (customerId) wajib diisi")
	}

	var unitID int64
	if err := h.DB.Get(&unitID, `SELECT UnitId FROM dbo.RentalContract WHERE ContractId = @p1 AND TenantId = @p2`, contractID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kontrak sewa tidak ditemukan")
	}

	var memberExists int
	_ = h.DB.Get(&memberExists, `SELECT COUNT(1) FROM dbo.ContractCustomer WHERE ContractId = @p1 AND CustomerId = @p2 AND TenantId = @p3`, contractID, customerID, tenantID)
	if memberExists == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Penghuni tidak terdaftar pada kontrak sewa ini")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi Check-In")
	}
	defer tx.Rollback()

	var existingStayID int64
	_ = tx.Get(&existingStayID, `
		SELECT TOP 1 StayId FROM dbo.Stay
		WHERE ContractId = @p1 AND CustomerId = @p2 AND TenantId = @p3 AND CheckOutDate IS NULL AND Status = 'ACTIVE'
		ORDER BY StayId DESC
	`, contractID, customerID, tenantID)

	var stayID int64
	if existingStayID > 0 {
		stayID = existingStayID
		_, err = tx.Exec(`
			UPDATE dbo.Stay
			SET CheckInDate = @p1, Status = 'ACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p2
			WHERE StayId = @p3 AND TenantId = @p4
		`, checkInDate, userID, stayID, tenantID)
		if err != nil {
			log.Println("SQL ERROR Stay.CheckInUpdate:", err)
			return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui tanggal Check-In")
		}
	} else {
		err = tx.Get(&stayID, `
			INSERT INTO dbo.Stay (TenantId, ContractId, CustomerId, UnitId, CheckInDate, Status, CreatedBy)
			OUTPUT INSERTED.StayId
			VALUES (@p1, @p2, @p3, @p4, @p5, 'ACTIVE', @p6)
		`, tenantID, contractID, customerID, unitID, checkInDate, userID)
		if err != nil {
			log.Println("SQL ERROR Stay.CheckInInsert:", err)
			return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mencatat Check-In masa inap")
		}
	}

	_, _ = tx.Exec(`
		UPDATE dbo.Unit
		SET Status = 'OCCUPIED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3
	`, userID, unitID, tenantID)

	_, _ = tx.Exec(`
		UPDATE dbo.RentalContract
		SET Status = 'ACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE ContractId = @p2 AND TenantId = @p3 AND Status = 'DRAFT'
	`, userID, contractID, tenantID)

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan data Check-In")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Check-In penghuni berhasil dicatat", fiber.Map{
		"id":          strconv.FormatInt(stayID, 10),
		"contractId":  strconv.FormatInt(contractID, 10),
		"customerId":  strconv.FormatInt(customerID, 10),
		"checkInDate": checkInDate,
		"stayStatus":  "ACTIVE",
	}, nil)
}

func (h *ContractHandler) CheckOutStay(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID masa inap (Stay) tidak valid")
	}

	var req StayCheckOutRequest
	if err := c.Bind().Body(&req); err != nil && len(c.Body()) > 0 {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	checkOutDate := strings.TrimSpace(req.CheckOutDate)
	if len(checkOutDate) >= 10 {
		checkOutDate = checkOutDate[:10]
	}
	if checkOutDate == "" {
		checkOutDate = time.Now().Format("2006-01-02")
	}

	var stayInfo struct {
		StayID      int64  `db:"StayId"`
		ContractID  int64  `db:"ContractId"`
		UnitID      int64  `db:"UnitId"`
		CheckInDate string `db:"CheckInDate"`
	}
	err = h.DB.Get(&stayInfo, `
		SELECT StayId, ContractId, UnitId, CONVERT(VARCHAR(10), CheckInDate, 23) AS CheckInDate
		FROM dbo.Stay
		WHERE StayId = @p1 AND TenantId = @p2
	`, id, tenantID)
	if err != nil {
		// Fallback jika ID yang dikirim adalah ContractId
		err = h.DB.Get(&stayInfo, `
			SELECT TOP 1 StayId, ContractId, UnitId, CONVERT(VARCHAR(10), CheckInDate, 23) AS CheckInDate
			FROM dbo.Stay
			WHERE ContractId = @p1 AND TenantId = @p2 AND CheckOutDate IS NULL
			ORDER BY StayId DESC
		`, id, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Data masa inap (Stay) tidak ditemukan")
		}
	}

	if checkOutDate < stayInfo.CheckInDate {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tanggal keluar tidak boleh mendahului tanggal masuk (CK_Stay_Date)")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi Check-Out")
	}
	defer tx.Rollback()

	checkOutTimestamp := checkOutDate + " 23:59:59"
	_, err = tx.Exec(`
		UPDATE dbo.Stay
		SET CheckOutDate = @p1, Status = 'CHECKED_OUT', ModifiedDate = SYSDATETIME(), ModifiedBy = @p2
		WHERE StayId = @p3 AND TenantId = @p4
	`, checkOutTimestamp, userID, stayInfo.StayID, tenantID)
	if err != nil {
		log.Println("SQL ERROR Stay.CheckOut:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal mencatat tanggal Check-Out")
	}

	var remainingActive int
	_ = tx.Get(&remainingActive, `
		SELECT COUNT(1) FROM dbo.Stay
		WHERE ContractId = @p1 AND TenantId = @p2 AND CheckOutDate IS NULL AND Status = 'ACTIVE'
	`, stayInfo.ContractID, tenantID)

	if remainingActive == 0 {
		_, _ = tx.Exec(`
			UPDATE dbo.RentalContract
			SET Status = 'TERMINATED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
			WHERE ContractId = @p2 AND TenantId = @p3
		`, userID, stayInfo.ContractID, tenantID)

		_, _ = tx.Exec(`
			UPDATE dbo.Unit
			SET Status = 'AVAILABLE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
			WHERE UnitId = @p2 AND TenantId = @p3
		`, userID, stayInfo.UnitID, tenantID)
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan data Check-Out")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Check-Out penghuni berhasil dicatat", fiber.Map{
		"id":           strconv.FormatInt(stayInfo.StayID, 10),
		"contractId":   strconv.FormatInt(stayInfo.ContractID, 10),
		"checkOutDate": checkOutDate,
		"stayStatus":   "CHECKED_OUT",
	}, nil)
}

func (h *ContractHandler) Terminate(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID kontrak tidak valid")
	}

	var unitID int64
	if err := h.DB.Get(&unitID, `SELECT UnitId FROM dbo.RentalContract WHERE ContractId = @p1 AND TenantId = @p2`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kontrak tidak ditemukan")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	_, err = tx.Exec(`
		UPDATE dbo.RentalContract
		SET Status = 'TERMINATED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE ContractId = @p2 AND TenantId = @p3
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Contract.Terminate:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mengakhiri kontrak")
	}

	_, _ = tx.Exec(`
		UPDATE dbo.Stay
		SET CheckOutDate = SYSDATETIME(), ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE ContractId = @p2 AND TenantId = @p3 AND CheckOutDate IS NULL
	`, userID, id, tenantID)

	_, _ = tx.Exec(`
		UPDATE dbo.Unit
		SET Status = 'AVAILABLE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3
	`, userID, unitID, tenantID)

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan perubahan kontrak")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Kontrak berhasil diakhiri dan unit kembali tersedia", fiber.Map{"id": id, "status": "TERMINATED"}, nil)
}