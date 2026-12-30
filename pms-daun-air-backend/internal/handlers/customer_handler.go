package handlers

import (
	"log"
	"strconv"
	"strings"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type CustomerHandler struct {
	DB *sqlx.DB
}

type EmergencyContactRow struct {
	ContactID    StringID `db:"ContactId" json:"id"`
	CustomerID   int64    `db:"CustomerId" json:"-"`
	ContactName  string   `db:"ContactName" json:"contactName"`
	Relationship string   `db:"Relationship" json:"relationship"`
	Phone        string   `db:"Phone" json:"phone"`
	Priority     int      `db:"Priority" json:"priority"`
}

type EmergencyContactRequest struct {
	ContactName  string  `json:"contactName"`
	Relationship string  `json:"relationship"`
	Phone        string  `json:"phone"`
	Priority     FlexInt `json:"priority"`
}

type CustomerRow struct {
	CustomerID        StringID              `db:"CustomerId" json:"id"`
	TenantID          StringID              `db:"TenantId" json:"tenantId"`
	CustomerCode      string                `db:"CustomerCode" json:"customerCode"`
	FullName          string                `db:"FullName" json:"fullName"`
	Name              string                `db:"-" json:"name"`
	IdentityType      string                `db:"IdentityType" json:"identityType"`
	IdentityNumber    string                `db:"IdentityNumber" json:"identityNumber"`
	Email             *string               `db:"Email" json:"email"`
	Phone             string                `db:"Phone" json:"phone"`
	Address           *string               `db:"Address" json:"address"`
	CustomerType      string                `db:"CustomerType" json:"customerType"`
	Status            string                `db:"Status" json:"status"`
	ActiveUnitCode    *string               `db:"ActiveUnitCode" json:"activeUnitCode,omitempty"`
	CreatedAt         string                `db:"CreatedAt" json:"createdAt"`
	EmergencyContacts []EmergencyContactRow `db:"-" json:"emergencyContacts"`
}

type CustomerRequest struct {
	CustomerCode             string  `json:"customerCode"`
	Code                     string  `json:"code"`
	FullName                 string  `json:"fullName"`
	Name                     string  `json:"name"`
	IdentityType             string  `json:"identityType"`
	IDType                   string  `json:"idType"`
	IdentityNumber           string  `json:"identityNumber"`
	IDNumber                 string  `json:"idNumber"`
	Email                    *string `json:"email"`
	Phone                    string  `json:"phone"`
	PhoneNumber              string  `json:"phoneNumber"`
	Address                  *string `json:"address"`
	CustomerType             string  `json:"customerType"`
	Status                   string  `json:"status"`
	EmergencyContactName     string  `json:"emergencyContactName"`
	EmergencyContactRelation string  `json:"emergencyContactRelation"`
	EmergencyContactPhone    string  `json:"emergencyContactPhone"`
}

func maskIdentityNumber(raw string) string {
	trimmed := strings.TrimSpace(raw)
	runes := []rune(trimmed)
	if len(runes) <= 8 {
		return "****"
	}
	return string(runes[:4]) + strings.Repeat("*", len(runes)-8) + string(runes[len(runes)-4:])
}

func (h *CustomerHandler) attachEmergencyContacts(tenantID int64, items []CustomerRow) {
	if len(items) == 0 {
		return
	}
	var contacts []EmergencyContactRow
	_ = h.DB.Select(&contacts, `
		SELECT ContactId, CustomerId, ContactName, Relationship, Phone, Priority
		FROM dbo.EmergencyContact
		WHERE TenantId = @p1 AND IsActive = 1
		ORDER BY Priority ASC, ContactId ASC
	`, tenantID)

	byCustomer := make(map[int64][]EmergencyContactRow, len(items))
	for _, ec := range contacts {
		byCustomer[ec.CustomerID] = append(byCustomer[ec.CustomerID], ec)
	}
	for i := range items {
		items[i].Name = items[i].FullName
		if list, ok := byCustomer[int64(items[i].CustomerID)]; ok {
			items[i].EmergencyContacts = list
		} else {
			items[i].EmergencyContacts = []EmergencyContactRow{}
		}
	}
}

func (h *CustomerHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "20"))
	search := strings.TrimSpace(c.Query("search", ""))
	status := strings.TrimSpace(c.Query("status", ""))

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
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
		SELECT COUNT(1) FROM dbo.Customer c
		WHERE c.TenantId = @p1 AND c.IsDeleted = 0
		  AND (@p2 = '' OR c.Status = @p2)
		  AND (@p3 = '' OR c.FullName LIKE @p4 OR c.CustomerCode LIKE @p4 OR c.Phone LIKE @p4 OR c.IdentityNumber LIKE @p4 OR c.Email LIKE @p4)
		  AND (
		      @p5 = 0
		      OR EXISTS (
		          SELECT 1 FROM dbo.ContractCustomer cc
		          INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
		          WHERE cc.CustomerId = c.CustomerId AND rc.TenantId = c.TenantId AND rc.PropertyId = @p5
		      )
		      OR EXISTS (
		          SELECT 1 FROM dbo.Complaint cp
		          WHERE cp.ReporterCustomerId = c.CustomerId AND cp.TenantId = c.TenantId AND cp.PropertyId = @p5
		      )
		      OR NOT EXISTS (
		          SELECT 1 FROM dbo.ContractCustomer cc2
		          INNER JOIN dbo.RentalContract rc2 ON cc2.ContractId = rc2.ContractId
		          WHERE cc2.CustomerId = c.CustomerId AND rc2.TenantId = c.TenantId AND rc2.PropertyId <> @p5
		      )
		  )
	`, tenantID, status, search, searchPattern, staffPropID)

	var items []CustomerRow
	err := h.DB.Select(&items, `
		SELECT c.CustomerId, c.TenantId, c.CustomerCode, c.FullName, c.IdentityType, c.IdentityNumber,
		       c.Email, c.Phone, c.Address, c.CustomerType, c.Status,
		       activeUnit.UnitCode AS ActiveUnitCode,
		       CONVERT(VARCHAR(10), c.CreatedDate, 23) AS CreatedAt
		FROM dbo.Customer c
		OUTER APPLY (
			SELECT TOP 1 u.UnitCode
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE cc.CustomerId = c.CustomerId
			  AND rc.TenantId = c.TenantId
			  AND rc.Status = 'ACTIVE'
			  AND (@p7 = 0 OR rc.PropertyId = @p7)
			ORDER BY rc.ContractId DESC
		) activeUnit
		WHERE c.TenantId = @p1 AND c.IsDeleted = 0
		  AND (@p2 = '' OR c.Status = @p2)
		  AND (@p3 = '' OR c.FullName LIKE @p4 OR c.CustomerCode LIKE @p4 OR c.Phone LIKE @p4 OR c.IdentityNumber LIKE @p4 OR c.Email LIKE @p4)
		  AND (
		      @p7 = 0
		      OR EXISTS (
		          SELECT 1 FROM dbo.ContractCustomer cc
		          INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
		          WHERE cc.CustomerId = c.CustomerId AND rc.TenantId = c.TenantId AND rc.PropertyId = @p7
		      )
		      OR EXISTS (
		          SELECT 1 FROM dbo.Complaint cp
		          WHERE cp.ReporterCustomerId = c.CustomerId AND cp.TenantId = c.TenantId AND cp.PropertyId = @p7
		      )
		      OR NOT EXISTS (
		          SELECT 1 FROM dbo.ContractCustomer cc2
		          INNER JOIN dbo.RentalContract rc2 ON cc2.ContractId = rc2.ContractId
		          WHERE cc2.CustomerId = c.CustomerId AND rc2.TenantId = c.TenantId AND rc2.PropertyId <> @p7
		      )
		  )
		ORDER BY c.CustomerId DESC
		OFFSET @p5 ROWS FETCH NEXT @p6 ROWS ONLY
	`, tenantID, status, search, searchPattern, offset, limit, staffPropID)
	if err != nil {
		log.Println("SQL ERROR Customer.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar pelanggan")
	}
	if items == nil {
		items = []CustomerRow{}
	}
	h.attachEmergencyContacts(tenantID, items)
	if middleware.IsStaff(c) {
		for i := range items {
			items[i].IdentityNumber = maskIdentityNumber(items[i].IdentityNumber)
		}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar pelanggan berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *CustomerHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pelanggan tidak valid")
	}

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
	}

	var item CustomerRow
	err = h.DB.Get(&item, `
		SELECT c.CustomerId, c.TenantId, c.CustomerCode, c.FullName, c.IdentityType, c.IdentityNumber,
		       c.Email, c.Phone, c.Address, c.CustomerType, c.Status,
		       activeUnit.UnitCode AS ActiveUnitCode,
		       CONVERT(VARCHAR(10), c.CreatedDate, 23) AS CreatedAt
		FROM dbo.Customer c
		OUTER APPLY (
			SELECT TOP 1 u.UnitCode
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE cc.CustomerId = c.CustomerId
			  AND rc.TenantId = c.TenantId
			  AND rc.Status = 'ACTIVE'
			  AND (@p3 = 0 OR rc.PropertyId = @p3)
			ORDER BY rc.ContractId DESC
		) activeUnit
		WHERE c.CustomerId = @p1 AND c.TenantId = @p2 AND c.IsDeleted = 0
		  AND (
		      @p3 = 0
		      OR EXISTS (
		          SELECT 1 FROM dbo.ContractCustomer cc
		          INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
		          WHERE cc.CustomerId = c.CustomerId AND rc.TenantId = c.TenantId AND rc.PropertyId = @p3
		      )
		      OR EXISTS (
		          SELECT 1 FROM dbo.Complaint cp
		          WHERE cp.ReporterCustomerId = c.CustomerId AND cp.TenantId = c.TenantId AND cp.PropertyId = @p3
		      )
		      OR NOT EXISTS (
		          SELECT 1 FROM dbo.ContractCustomer cc2
		          INNER JOIN dbo.RentalContract rc2 ON cc2.ContractId = rc2.ContractId
		          WHERE cc2.CustomerId = c.CustomerId AND rc2.TenantId = c.TenantId AND rc2.PropertyId <> @p3
		      )
		  )
	`, id, tenantID, staffPropID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pelanggan tidak ditemukan")
	}
	rows := []CustomerRow{item}
	h.attachEmergencyContacts(tenantID, rows)
	if middleware.IsStaff(c) {
		rows[0].IdentityNumber = maskIdentityNumber(rows[0].IdentityNumber)
	}

	return models.SendSuccess(c, fiber.StatusOK, "Detail pelanggan berhasil dimuat", rows[0], nil)
}

func (h *CustomerHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req CustomerRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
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
	customerType := strings.TrimSpace(strings.ToUpper(req.CustomerType))
	if customerType == "" {
		customerType = "INDIVIDUAL"
	}
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = "ACTIVE"
	}
	code := strings.TrimSpace(req.CustomerCode)
	if code == "" {
		code = strings.TrimSpace(req.Code)
	}
	if code == "" {
		var maxSeq int64
		_ = h.DB.Get(&maxSeq, `SELECT COALESCE(MAX(CustomerId), 0) FROM dbo.Customer WHERE TenantId = @p1`, tenantID)
		code = nextUniqueCode(
			h.DB,
			`SELECT COUNT(1) FROM dbo.Customer WHERE TenantId = @p1 AND CustomerCode = @p2`,
			tenantID,
			"CUST-",
			4,
			maxSeq,
		)
	}

	if fullName == "" || phone == "" || idNumber == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Nama lengkap, nomor telepon, dan nomor identitas wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.Customer (TenantId, CustomerCode, FullName, IdentityType, IdentityNumber, Email, Phone, Address, CustomerType, Status, IsDeleted, CreatedBy)
		OUTPUT INSERTED.CustomerId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10, 0, @p11)
	`, tenantID, code, fullName, idType, idNumber, req.Email, phone, req.Address, customerType, status, userID)
	if err != nil {
		log.Println("SQL ERROR Customer.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal menambahkan pelanggan (kode pelanggan atau nomor identitas mungkin sudah terdaftar)")
	}

	contacts := []EmergencyContactRow{}
	ecName := strings.TrimSpace(req.EmergencyContactName)
	ecPhone := strings.TrimSpace(req.EmergencyContactPhone)
	ecRel := strings.TrimSpace(req.EmergencyContactRelation)
	if ecRel == "" {
		ecRel = "Keluarga"
	}
	if ecName != "" && ecPhone != "" {
		var ecID int64
		if err := h.DB.Get(&ecID, `
			INSERT INTO dbo.EmergencyContact (TenantId, CustomerId, ContactName, Relationship, Phone, Priority, IsActive)
			OUTPUT INSERTED.ContactId
			VALUES (@p1, @p2, @p3, @p4, @p5, 1, 1)
		`, tenantID, newID, ecName, ecRel, ecPhone); err == nil {
			contacts = append(contacts, EmergencyContactRow{
				ContactID:    StringID(ecID),
				CustomerID:   newID,
				ContactName:  ecName,
				Relationship: ecRel,
				Phone:        ecPhone,
				Priority:     1,
			})
		} else {
			log.Println("SQL ERROR Customer.CreateEmergencyContact:", err)
		}
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Pelanggan berhasil ditambahkan", fiber.Map{
		"id":                strconv.FormatInt(newID, 10),
		"customerCode":      code,
		"fullName":          fullName,
		"name":              fullName,
		"identityType":      idType,
		"identityNumber":    idNumber,
		"email":             req.Email,
		"phone":             phone,
		"address":           req.Address,
		"customerType":      customerType,
		"status":            status,
		"emergencyContacts": contacts,
	}, nil)
}

func (h *CustomerHandler) AddContact(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	customerID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pelanggan tidak valid")
	}

	var exists int
	_ = h.DB.Get(&exists, `SELECT COUNT(1) FROM dbo.Customer WHERE CustomerId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, customerID, tenantID)
	if exists == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pelanggan tidak ditemukan")
	}

	var req EmergencyContactRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	contactName := strings.TrimSpace(req.ContactName)
	relationship := strings.TrimSpace(req.Relationship)
	phone := strings.TrimSpace(req.Phone)
	if relationship == "" {
		relationship = "Keluarga"
	}
	priority := int(req.Priority)
	if priority <= 0 {
		priority = 1
	}

	if contactName == "" || phone == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Nama kontak darurat dan nomor telepon wajib diisi")
	}

	var contactID int64
	err = h.DB.Get(&contactID, `
		INSERT INTO dbo.EmergencyContact (TenantId, CustomerId, ContactName, Relationship, Phone, Priority, IsActive)
		OUTPUT INSERTED.ContactId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, 1)
	`, tenantID, customerID, contactName, relationship, phone, priority)
	if err != nil {
		log.Println("SQL ERROR Customer.AddContact:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menambahkan kontak darurat")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Kontak darurat berhasil ditambahkan", EmergencyContactRow{
		ContactID:    StringID(contactID),
		CustomerID:   customerID,
		ContactName:  contactName,
		Relationship: relationship,
		Phone:        phone,
		Priority:     priority,
	}, nil)
}

func (h *CustomerHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pelanggan tidak valid")
	}

	var req CustomerRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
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
	idNumber := strings.TrimSpace(req.IdentityNumber)
	if idNumber == "" {
		idNumber = strings.TrimSpace(req.IDNumber)
	}
	customerType := strings.TrimSpace(strings.ToUpper(req.CustomerType))
	status := strings.TrimSpace(strings.ToUpper(req.Status))

	res, err := h.DB.Exec(`
		UPDATE dbo.Customer
		SET FullName = COALESCE(NULLIF(@p1, ''), FullName),
		    IdentityType = COALESCE(NULLIF(@p2, ''), IdentityType),
		    IdentityNumber = COALESCE(NULLIF(@p3, ''), IdentityNumber),
		    Email = COALESCE(@p4, Email),
		    Phone = COALESCE(NULLIF(@p5, ''), Phone),
		    Address = COALESCE(@p6, Address),
		    CustomerType = COALESCE(NULLIF(@p7, ''), CustomerType),
		    Status = COALESCE(NULLIF(@p8, ''), Status),
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p9
		WHERE CustomerId = @p10 AND TenantId = @p11 AND IsDeleted = 0
	`, fullName, idType, idNumber, req.Email, phone, req.Address, customerType, status, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Customer.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui data pelanggan")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pelanggan tidak ditemukan")
	}

	var updated CustomerRow
	if err := h.DB.Get(&updated, `
		SELECT c.CustomerId, c.TenantId, c.CustomerCode, c.FullName, c.IdentityType, c.IdentityNumber,
		       c.Email, c.Phone, c.Address, c.CustomerType, c.Status,
		       activeUnit.UnitCode AS ActiveUnitCode,
		       CONVERT(VARCHAR(10), c.CreatedDate, 23) AS CreatedAt
		FROM dbo.Customer c
		OUTER APPLY (
			SELECT TOP 1 u.UnitCode
			FROM dbo.ContractCustomer cc
			INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
			INNER JOIN dbo.Unit u ON rc.UnitId = u.UnitId
			WHERE cc.CustomerId = c.CustomerId AND rc.TenantId = c.TenantId AND rc.Status = 'ACTIVE'
			ORDER BY rc.ContractId DESC
		) activeUnit
		WHERE c.CustomerId = @p1 AND c.TenantId = @p2
	`, id, tenantID); err == nil {
		list := []CustomerRow{updated}
		h.attachEmergencyContacts(tenantID, list)
		return models.SendSuccess(c, fiber.StatusOK, "Data pelanggan berhasil diperbarui", list[0], nil)
	}

	return models.SendSuccess(c, fiber.StatusOK, "Data pelanggan berhasil diperbarui", fiber.Map{"id": strconv.FormatInt(id, 10)}, nil)
}

func (h *CustomerHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pelanggan tidak valid")
	}

	var activeContracts int
	_ = h.DB.Get(&activeContracts, `
		SELECT COUNT(1)
		FROM dbo.ContractCustomer cc
		INNER JOIN dbo.RentalContract rc ON cc.ContractId = rc.ContractId
		WHERE cc.CustomerId = @p1 AND rc.TenantId = @p2 AND rc.Status = 'ACTIVE'
	`, id, tenantID)
	if activeContracts > 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "CUSTOMER_HAS_ACTIVE_CONTRACT", "Penghuni tidak dapat dihapus karena masih terikat pada kontrak sewa aktif")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Customer
		SET IsDeleted = 1, Status = 'INACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE CustomerId = @p2 AND TenantId = @p3 AND IsDeleted = 0
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Customer.Delete:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus pelanggan")
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pelanggan tidak ditemukan")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Pelanggan berhasil dihapus", nil, nil)
}