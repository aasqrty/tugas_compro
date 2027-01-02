package handlers

import (
	"fmt"
	"log"
	"regexp"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/middleware"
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

type ContractOccupantRequest struct {
	CustomerID     FlexInt64 `json:"customerId"`
	FullName       string    `json:"fullName"`
	PhoneNumber    string    `json:"phoneNumber"`
	Phone          string    `json:"phone"`
	Email          *string   `json:"email"`
	IdentityType   string    `json:"identityType"`
	IdentityNumber string    `json:"identityNumber"`
	IsPrimary      bool      `json:"isPrimary"`
}

type ContractRequest struct {
	PropertyID           FlexInt64                 `json:"propertyId"`
	UnitID               FlexInt64                 `json:"unitId"`
	CustomerID           FlexInt64                 `json:"customerId"`
	PrimaryCustomerID    FlexInt64                 `json:"primaryCustomerId"`
	AdditionalCustomerID FlexInt64                 `json:"additionalCustomerId"`
	Occupants            []ContractOccupantRequest `json:"occupants"`
	ContractNumber       string                    `json:"contractNumber"`
	StartDate            string                    `json:"startDate"`
	EndDate              string                    `json:"endDate"`
	RentAmount           FlexFloat64               `json:"rentAmount"`
	MonthlyRent          FlexFloat64               `json:"monthlyRent"`
	DepositAmount        FlexFloat64               `json:"depositAmount"`
	PaymentFrequency     string                    `json:"paymentFrequency"`
	PaymentDueDay        FlexInt                   `json:"paymentDueDay"`
	Status               string                    `json:"status"`
}

type StayCheckInRequest struct {
	ContractID  FlexInt64 `json:"contractId"`
	CustomerID  FlexInt64 `json:"customerId"`
	CheckInDate string    `json:"checkInDate"`
}

type StayCheckOutRequest struct {
	CheckOutDate string `json:"checkOutDate"`
}

func isVillaPropertyType(typeCode, typeName, propName string) bool {
	combined := strings.ToUpper(strings.TrimSpace(typeCode + " " + typeName + " " + propName))
	return strings.Contains(combined, "VILLA") || strings.EqualFold(strings.TrimSpace(typeCode), "VL")
}

var (
	rePhoneDigits   = regexp.MustCompile(`^[0-9]{10,15}$`)
	reKTPDigits     = regexp.MustCompile(`^[0-9]{16}$`)
	reOtherIdentity = regexp.MustCompile(`^[A-Za-z0-9-]{6,20}$`)
	reEmailFormat   = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)
)

func normalizePhoneDigits(raw string) string {
	cleaned := strings.TrimSpace(raw)
	cleaned = strings.ReplaceAll(cleaned, " ", "")
	cleaned = strings.ReplaceAll(cleaned, "-", "")
	cleaned = strings.TrimPrefix(cleaned, "+")
	return cleaned
}

func validateInlineOccupant(idx int, fullName, phone, idType, idNumber string, email *string) string {
	prefix := fmt.Sprintf("Penghuni ke-%d: ", idx+1)

	if len([]rune(fullName)) < 2 {
		return prefix + "Nama lengkap minimal 2 karakter"
	}

	digits := normalizePhoneDigits(phone)
	if !rePhoneDigits.MatchString(digits) {
		return prefix + "Nomor telepon harus berupa 10–15 digit angka yang valid (contoh: 081234567890)"
	}

	if idType == "KTP" {
		if !reKTPDigits.MatchString(idNumber) {
			return prefix + "Nomor KTP (NIK) harus tepat 16 digit angka"
		}
	} else if !reOtherIdentity.MatchString(idNumber) {
		return prefix + "Nomor identitas harus terdiri dari 6–20 karakter huruf/angka"
	}

	if email != nil {
		trimmedEmail := strings.TrimSpace(*email)
		if trimmedEmail != "" && !reEmailFormat.MatchString(trimmedEmail) {
			return prefix + "Format email tidak valid"
		}
	}

	return ""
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
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		if p := c.Params("id"); p != "" {
			if paramID, err := strconv.ParseInt(p, 10, 64); err != nil || paramID != assignedID {
				return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke kontrak properti lain")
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

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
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
		  AND (@p3 = 0 OR rc.PropertyId = @p3)
	`, id, tenantID, staffPropID)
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
	startDate := strings.TrimSpace(req.StartDate)
	endDate := strings.TrimSpace(req.EndDate)
	if len(startDate) >= 10 {
		startDate = startDate[:10]
	}
	if len(endDate) >= 10 {
		endDate = endDate[:10]
	}

	if unitID == 0 || startDate == "" || endDate == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Unit, tanggal mulai, dan tanggal selesai wajib diisi")
	}
	if endDate < startDate {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tanggal selesai tidak boleh mendahului tanggal mulai")
	}

	var unitInfo struct {
		PropertyID       int64   `db:"PropertyId"`
		PropertyName     string  `db:"PropertyName"`
		PropertyDeleted  bool    `db:"PropertyDeleted"`
		BuildingDeleted  bool    `db:"BuildingDeleted"`
		PropertyTypeCode string  `db:"PropertyTypeCode"`
		PropertyTypeName string  `db:"PropertyTypeName"`
		UnitCode         string  `db:"UnitCode"`
		UnitStatus       string  `db:"UnitStatus"`
		BaseRent         float64 `db:"BaseRent"`
	}
	if err := h.DB.Get(&unitInfo, `
		SELECT u.PropertyId, p.PropertyName,
		       p.IsDeleted AS PropertyDeleted,
		       CAST(CASE WHEN b.IsDeleted = 1 THEN 1 ELSE 0 END AS BIT) AS BuildingDeleted,
		       COALESCE(pt.PropertyTypeCode, '') AS PropertyTypeCode,
		       COALESCE(pt.PropertyTypeName, '') AS PropertyTypeName,
		       u.UnitCode, u.Status AS UnitStatus, u.BaseRent
		FROM dbo.Unit u
		INNER JOIN dbo.Property p ON u.PropertyId = p.PropertyId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		LEFT JOIN dbo.PropertyType pt ON p.PropertyTypeId = pt.PropertyTypeId
		WHERE u.UnitId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0
	`, unitID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}
	if unitInfo.PropertyDeleted || unitInfo.BuildingDeleted {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "UNIT_PARENT_DELETED", "Unit berada pada properti atau gedung yang sedang berada di Tempat Sampah")
	}

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok || unitInfo.PropertyID != assignedID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda hanya dapat membuat kontrak pada properti yang ditugaskan")
		}
	}

	isVilla := isVillaPropertyType(unitInfo.PropertyTypeCode, unitInfo.PropertyTypeName, unitInfo.PropertyName)
	freq := strings.TrimSpace(strings.ToUpper(req.PaymentFrequency))
	if isVilla {
		if freq == "" {
			freq = "DAILY"
		}
		if freq != "DAILY" {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_PERIOD", "Properti tipe Villa hanya mendukung periode kontrak Harian (DAILY)")
		}
	} else {
		if freq == "" {
			freq = "MONTHLY"
		}
		if freq != "MONTHLY" && freq != "YEARLY" {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "INVALID_PERIOD", "Properti tipe Guest House / Kos hanya mendukung periode kontrak Bulanan (MONTHLY) atau Tahunan (YEARLY)")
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

	dueDay := int(req.PaymentDueDay)
	if dueDay < 1 || dueDay > 28 {
		dueDay = 5
	}
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = "ACTIVE"
	}
	if status == "ACTIVE" {
		if strings.EqualFold(unitInfo.UnitStatus, "OCCUPIED") {
			return models.SendError(c, fiber.StatusConflict, "CONTRACT_CONFLICT", "Kamar sedang dihuni oleh kontrak aktif lain. Selesaikan Check-Out atau akhiri kontrak sebelumnya terlebih dahulu.")
		}
		if strings.EqualFold(unitInfo.UnitStatus, "MAINTENANCE") {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "UNIT_UNAVAILABLE", "Kamar sedang dalam pemeliharaan (Maintenance) dan belum dapat disewakan.")
		}
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi")
	}
	defer tx.Rollback()

	contractNumber := strings.TrimSpace(req.ContractNumber)
	if contractNumber == "" {
		var maxContractID int64
		_ = tx.Get(&maxContractID, `SELECT COALESCE(MAX(ContractId), 0) FROM dbo.RentalContract WHERE TenantId = @p1`, tenantID)
		contractNumber = nextUniqueCode(
			tx,
			`SELECT COUNT(1) FROM dbo.RentalContract WHERE TenantId = @p1 AND ContractNumber = @p2`,
			tenantID,
			fmt.Sprintf("CTR-%s-", time.Now().Format("200601")),
			4,
			maxContractID,
		)
	}

	type resolvedOccupant struct {
		CustomerID int64
		FullName   string
		IsPrimary  bool
	}
	var resolvedOccupants []resolvedOccupant
	seenCustomerIDs := make(map[int64]bool)

	var maxCustSeq int64
	_ = tx.Get(&maxCustSeq, `SELECT COALESCE(MAX(CustomerId), 0) FROM dbo.Customer WHERE TenantId = @p1`, tenantID)

	if len(req.Occupants) > 0 {
		for idx, occ := range req.Occupants {
			cid := int64(occ.CustomerID)
			var fullName string

			if cid > 0 {
				if err := tx.Get(&fullName, `
					SELECT FullName FROM dbo.Customer
					WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0
				`, cid, tenantID); err != nil {
					return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", fmt.Sprintf("Data penghuni ke-%d tidak ditemukan", idx+1))
				}
			} else {
				fullName = strings.TrimSpace(occ.FullName)
				phone := strings.TrimSpace(occ.PhoneNumber)
				if phone == "" {
					phone = strings.TrimSpace(occ.Phone)
				}
				idType := strings.TrimSpace(strings.ToUpper(occ.IdentityType))
				if idType == "" {
					idType = "KTP"
				}
				idNumber := strings.TrimSpace(occ.IdentityNumber)

				if errMsg := validateInlineOccupant(idx, fullName, phone, idType, idNumber, occ.Email); errMsg != "" {
					return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", errMsg)
				}

				var cleanEmail *string
				if occ.Email != nil {
					if trimmed := strings.TrimSpace(*occ.Email); trimmed != "" {
						cleanEmail = &trimmed
					}
				}

				custCode := nextUniqueCode(
					tx,
					`SELECT COUNT(1) FROM dbo.Customer WHERE TenantId = @p1 AND CustomerCode = @p2`,
					tenantID,
					"CUST-",
					4,
					maxCustSeq,
				)
				maxCustSeq++
				err = tx.Get(&cid, `
					INSERT INTO dbo.Customer (TenantId, CustomerCode, FullName, IdentityType, IdentityNumber, Email, Phone, CustomerType, Status, IsDeleted, CreatedBy)
					OUTPUT INSERTED.CustomerId
					VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, 'INDIVIDUAL', 'ACTIVE', 0, @p8)
				`, tenantID, custCode, fullName, idType, idNumber, cleanEmail, phone, userID)
				if err != nil {
					log.Println("SQL ERROR Contract.CreateInlineCustomer:", err)
					return models.SendError(c, fiber.StatusConflict, "CONFLICT",
						fmt.Sprintf("Gagal menyimpan penghuni ke-%d (nomor identitas mungkin sudah terdaftar)", idx+1))
				}
			}

			if seenCustomerIDs[cid] {
				continue
			}
			seenCustomerIDs[cid] = true
			resolvedOccupants = append(resolvedOccupants, resolvedOccupant{
				CustomerID: cid,
				FullName:   fullName,
				IsPrimary:  idx == 0,
			})
		}
	} else {
		customerID := int64(req.CustomerID)
		if customerID == 0 {
			customerID = int64(req.PrimaryCustomerID)
		}
		if customerID == 0 {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Minimal 1 penghuni wajib diisi")
		}

		var primaryName string
		if err := tx.Get(&primaryName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, customerID, tenantID); err != nil {
			return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pelanggan utama tidak ditemukan")
		}
		resolvedOccupants = append(resolvedOccupants, resolvedOccupant{
			CustomerID: customerID,
			FullName:   primaryName,
			IsPrimary:  true,
		})
		seenCustomerIDs[customerID] = true

		additionalID := int64(req.AdditionalCustomerID)
		if additionalID > 0 && !seenCustomerIDs[additionalID] {
			var addName string
			if err := tx.Get(&addName, `SELECT FullName FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, additionalID, tenantID); err == nil {
				resolvedOccupants = append(resolvedOccupants, resolvedOccupant{
					CustomerID: additionalID,
					FullName:   addName,
					IsPrimary:  false,
				})
			}
		}
	}

	if len(resolvedOccupants) == 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Minimal 1 penghuni wajib diisi")
	}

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

	members := make([]ContractMemberRow, 0, len(resolvedOccupants))
	for _, occ := range resolvedOccupants {
		isPrimaryBit := 0
		if occ.IsPrimary {
			isPrimaryBit = 1
		}
		if _, err := tx.Exec(`
			INSERT INTO dbo.ContractCustomer (ContractId, CustomerId, TenantId, IsPrimary, JoinedDate)
			VALUES (@p1, @p2, @p3, @p4, @p5)
		`, contractID, occ.CustomerID, tenantID, isPrimaryBit, startDate); err != nil {
			log.Println("SQL ERROR ContractCustomer.Create:", err)
			return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menautkan penghuni ke kontrak")
		}
		members = append(members, ContractMemberRow{
			ContractID:   contractID,
			CustomerID:   StringID(occ.CustomerID),
			CustomerName: occ.FullName,
			IsPrimary:    occ.IsPrimary,
		})
	}

	primaryOcc := resolvedOccupants[0]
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
		// Stay tidak dibuat otomatis agar pencatatan masuk dilakukan
		// melalui tombol Check-In pada halaman Check-in / Check-out.
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan transaksi kontrak")
	}

	LogAudit(h.DB, tenantID, &userID, "RentalContract", &contractID, "CREATE", nil, fiber.Map{
		"contractNumber":   contractNumber,
		"propertyId":       unitInfo.PropertyID,
		"unitId":           unitID,
		"startDate":        startDate,
		"endDate":          endDate,
		"rentAmount":       rentAmount,
		"depositAmount":    depositAmount,
		"paymentFrequency": freq,
		"status":           status,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusCreated, "Kontrak sewa berhasil dibuat", fiber.Map{
		"id":               strconv.FormatInt(contractID, 10),
		"propertyId":       strconv.FormatInt(unitInfo.PropertyID, 10),
		"unitId":           strconv.FormatInt(unitID, 10),
		"unitCode":         unitInfo.UnitCode,
		"customerId":       strconv.FormatInt(primaryOcc.CustomerID, 10),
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

	var contractMeta struct {
		UnitID     int64 `db:"UnitId"`
		PropertyID int64 `db:"PropertyId"`
	}
	if err := h.DB.Get(&contractMeta, `SELECT UnitId, PropertyId FROM dbo.RentalContract WHERE ContractId = @p1 AND TenantId = @p2`, contractID, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kontrak sewa tidak ditemukan")
	}

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok || contractMeta.PropertyID != assignedID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke properti kontrak ini")
		}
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
		`, tenantID, contractID, customerID, contractMeta.UnitID, checkInDate, userID)
		if err != nil {
			log.Println("SQL ERROR Stay.CheckInInsert:", err)
			return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mencatat Check-In masa inap")
		}
	}

	_, _ = tx.Exec(`
		UPDATE dbo.Unit
		SET Status = 'OCCUPIED', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3
	`, userID, contractMeta.UnitID, tenantID)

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
		PropertyID  int64  `db:"PropertyId"`
		UnitID      int64  `db:"UnitId"`
		CheckInDate string `db:"CheckInDate"`
	}
	err = h.DB.Get(&stayInfo, `
		SELECT s.StayId, s.ContractId, rc.PropertyId, s.UnitId, CONVERT(VARCHAR(10), s.CheckInDate, 23) AS CheckInDate
		FROM dbo.Stay s
		INNER JOIN dbo.RentalContract rc ON s.ContractId = rc.ContractId
		WHERE s.StayId = @p1 AND s.TenantId = @p2
	`, id, tenantID)
	if err != nil {
		err = h.DB.Get(&stayInfo, `
			SELECT TOP 1 s.StayId, s.ContractId, rc.PropertyId, s.UnitId, CONVERT(VARCHAR(10), s.CheckInDate, 23) AS CheckInDate
			FROM dbo.Stay s
			INNER JOIN dbo.RentalContract rc ON s.ContractId = rc.ContractId
			WHERE s.ContractId = @p1 AND s.TenantId = @p2 AND s.CheckOutDate IS NULL
			ORDER BY s.StayId DESC
		`, id, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Data masa inap (Stay) tidak ditemukan")
		}
	}

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok || stayInfo.PropertyID != assignedID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke properti ini")
		}
	}

	if checkOutDate < stayInfo.CheckInDate {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tanggal keluar tidak boleh mendahului tanggal masuk")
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

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Kontrak yang sudah disetujui tidak dapat dihapus/diakhiri oleh staff")
	}

	var contractMeta struct {
		UnitID int64  `db:"UnitId"`
		Status string `db:"Status"`
	}
	if err := h.DB.Get(&contractMeta, `SELECT UnitId, Status FROM dbo.RentalContract WHERE ContractId = @p1 AND TenantId = @p2`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kontrak tidak ditemukan")
	}
	unitID := contractMeta.UnitID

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

	if _, err = tx.Exec(`
		UPDATE dbo.Stay
		SET CheckOutDate = CASE WHEN CheckInDate > SYSDATETIME() THEN CheckInDate ELSE SYSDATETIME() END,
		    Status = 'CHECKED_OUT',
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p1
		WHERE ContractId = @p2 AND TenantId = @p3 AND CheckOutDate IS NULL
	`, userID, id, tenantID); err != nil {
		log.Println("SQL ERROR Contract.Terminate Stay:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memperbarui status masa inap kontrak")
	}

	if _, err = tx.Exec(`
		UPDATE dbo.Unit
		SET Status = 'AVAILABLE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3
	`, userID, unitID, tenantID); err != nil {
		log.Println("SQL ERROR Contract.Terminate Unit:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal mengembalikan status ketersediaan unit")
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyimpan perubahan kontrak")
	}

	LogAudit(h.DB, tenantID, &userID, "RentalContract", &id, "TERMINATE", fiber.Map{
		"unitId": unitID,
		"status": contractMeta.Status,
	}, fiber.Map{
		"unitId": unitID,
		"status": "TERMINATED",
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Kontrak berhasil diakhiri dan unit kembali tersedia", fiber.Map{"id": id, "status": "TERMINATED"}, nil)
}

func (h *ContractHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID kontrak tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat menghapus kontrak")
	}

	var meta struct {
		ContractNumber string `db:"ContractNumber"`
		PropertyID     int64  `db:"PropertyId"`
		UnitID         int64  `db:"UnitId"`
		Status         string `db:"Status"`
	}
	if err := h.DB.Get(&meta, `
		SELECT ContractNumber, PropertyId, UnitId, Status
		FROM dbo.RentalContract
		WHERE ContractId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kontrak tidak ditemukan")
	}

	if strings.EqualFold(meta.Status, "ACTIVE") {
		return models.SendError(c, fiber.StatusConflict, "CONTRACT_ACTIVE", "Kontrak masih berstatus ACTIVE. Akhiri (Terminate) atau lakukan Check-Out terlebih dahulu sebelum menghapus.")
	}

	var activeStayCount int
	_ = h.DB.Get(&activeStayCount, `
		SELECT COUNT(1) FROM dbo.Stay
		WHERE ContractId = @p1 AND TenantId = @p2 AND CheckOutDate IS NULL AND Status = 'ACTIVE'
	`, id, tenantID)
	if activeStayCount > 0 {
		return models.SendError(c, fiber.StatusConflict, "STAY_ACTIVE", "Penghuni pada kontrak ini masih berstatus aktif (belum Check-Out).")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi hapus kontrak")
	}
	defer tx.Rollback()

	deleteQueries := []string{
		`DELETE FROM dbo.Payment WHERE InvoiceId IN (SELECT InvoiceId FROM dbo.Invoice WHERE ContractId = @p1 AND TenantId = @p2)`,
		`DELETE FROM dbo.InvoiceDetail WHERE InvoiceId IN (SELECT InvoiceId FROM dbo.Invoice WHERE ContractId = @p1 AND TenantId = @p2)`,
		`DELETE FROM dbo.Invoice WHERE ContractId = @p1 AND TenantId = @p2`,
		`DELETE FROM dbo.Stay WHERE ContractId = @p1 AND TenantId = @p2`,
		`DELETE FROM dbo.ContractCustomer WHERE ContractId = @p1 AND TenantId = @p2`,
		`DELETE FROM dbo.RentalContract WHERE ContractId = @p1 AND TenantId = @p2`,
	}
	for _, q := range deleteQueries {
		if _, err := tx.Exec(q, id, tenantID); err != nil {
			log.Println("SQL ERROR Contract.Delete:", err)
			return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Kontrak tidak dapat dihapus karena masih terhubung dengan data lain di database.")
		}
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyelesaikan penghapusan kontrak")
	}

	LogAudit(h.DB, tenantID, &userID, "RentalContract", &id, "HARD_DELETE", fiber.Map{
		"contractNumber": meta.ContractNumber,
		"propertyId":     meta.PropertyID,
		"unitId":         meta.UnitID,
		"status":         meta.Status,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Kontrak beserta riwayat masa inap dan tagihannya berhasil dihapus permanen", nil, nil)
}