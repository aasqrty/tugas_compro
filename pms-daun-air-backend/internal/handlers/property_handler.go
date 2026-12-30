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

type PropertyHandler struct {
	DB *sqlx.DB
}

type PropertyRow struct {
	PropertyID       StringID `db:"PropertyId" json:"id"`
	TenantID         StringID `db:"TenantId" json:"tenantId"`
	PropertyTypeID   StringID `db:"PropertyTypeId" json:"propertyTypeId"`
	PropertyTypeName string   `db:"PropertyTypeName" json:"propertyTypeName"`
	PropertyCode     string   `db:"PropertyCode" json:"propertyCode"`
	PropertyName     string   `db:"PropertyName" json:"propertyName"`
	Name             string   `db:"-" json:"name"`
	AddressLine      string   `db:"AddressLine" json:"addressLine"`
	Address          string   `db:"-" json:"address"`
	City             string   `db:"City" json:"city"`
	TotalFloors      int      `db:"TotalFloors" json:"totalFloors"`
	TotalUnits       int      `db:"TotalUnits" json:"totalUnits"`
	Latitude         *float64 `db:"Latitude" json:"latitude"`
	Longitude        *float64 `db:"Longitude" json:"longitude"`
	Status           string   `db:"Status" json:"status"`
	IsDeleted        bool     `db:"IsDeleted" json:"isDeleted"`
}

type PropertyRequest struct {
	PropertyTypeID   FlexInt64 `json:"propertyTypeId"`
	PropertyTypeName string    `json:"propertyTypeName"`
	PropertyCode     string    `json:"propertyCode"`
	PropertyName     string    `json:"propertyName"`
	Name             string    `json:"name"`
	AddressLine      string    `json:"addressLine"`
	Address          string    `json:"address"`
	City             string    `json:"city"`
	TotalFloors      FlexInt   `json:"totalFloors"`
	Latitude         *float64  `json:"latitude"`
	Longitude        *float64  `json:"longitude"`
	Status           string    `json:"status"`
}

func hydratePropertyRow(item *PropertyRow) {
	item.Name = item.PropertyName
	item.Address = item.AddressLine
	if item.TotalFloors <= 0 {
		item.TotalFloors = 1
	}
}

func (h *PropertyHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "20"))
	search := strings.TrimSpace(c.Query("search", ""))

	deletedFlag := 0
	if middleware.IsAdmin(c) {
		qDeleted := strings.ToLower(strings.TrimSpace(c.Query("deleted", "")))
		if qDeleted == "true" || qDeleted == "1" {
			deletedFlag = 1
		}
	}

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
		SELECT COUNT(1) FROM dbo.Property
		WHERE TenantId = @p1 AND IsDeleted = @p2
		  AND (@p3 = '' OR PropertyName LIKE @p4 OR PropertyCode LIKE @p4 OR City LIKE @p4)
		  AND (@p5 = 0 OR PropertyId = @p5)
	`, tenantID, deletedFlag, search, searchPattern, staffPropID)

	var items []PropertyRow
	err := h.DB.Select(&items, `
		SELECT p.PropertyId, p.TenantId, p.PropertyTypeId, pt.PropertyTypeName,
		       p.PropertyCode, p.PropertyName, p.AddressLine, p.City,
		       COALESCE((SELECT MAX(b.FloorCount) FROM dbo.Building b WHERE b.PropertyId = p.PropertyId AND b.IsDeleted = 0), 4) AS TotalFloors,
		       (SELECT COUNT(1) FROM dbo.Unit u WHERE u.PropertyId = p.PropertyId AND u.IsDeleted = 0) AS TotalUnits,
		       p.Latitude, p.Longitude, p.Status, p.IsDeleted
		FROM dbo.Property p
		INNER JOIN dbo.PropertyType pt ON p.PropertyTypeId = pt.PropertyTypeId
		WHERE p.TenantId = @p1 AND p.IsDeleted = @p2
		  AND (@p3 = '' OR p.PropertyName LIKE @p4 OR p.PropertyCode LIKE @p4 OR p.City LIKE @p4)
		  AND (@p5 = 0 OR p.PropertyId = @p5)
		ORDER BY p.PropertyId ASC
		OFFSET @p6 ROWS FETCH NEXT @p7 ROWS ONLY
	`, tenantID, deletedFlag, search, searchPattern, staffPropID, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Property.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar properti")
	}
	if items == nil {
		items = []PropertyRow{}
	}
	for i := range items {
		hydratePropertyRow(&items[i])
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar properti berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *PropertyHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok || id != assignedID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke properti lain")
		}
	}

	var item PropertyRow
	err = h.DB.Get(&item, `
		SELECT p.PropertyId, p.TenantId, p.PropertyTypeId, pt.PropertyTypeName,
		       p.PropertyCode, p.PropertyName, p.AddressLine, p.City,
		       COALESCE((SELECT MAX(b.FloorCount) FROM dbo.Building b WHERE b.PropertyId = p.PropertyId AND b.IsDeleted = 0), 4) AS TotalFloors,
		       (SELECT COUNT(1) FROM dbo.Unit u WHERE u.PropertyId = p.PropertyId AND u.IsDeleted = 0) AS TotalUnits,
		       p.Latitude, p.Longitude, p.Status, p.IsDeleted
		FROM dbo.Property p
		INNER JOIN dbo.PropertyType pt ON p.PropertyTypeId = pt.PropertyTypeId
		WHERE p.PropertyId = @p1 AND p.TenantId = @p2 AND p.IsDeleted = 0
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti tidak ditemukan")
	}
	hydratePropertyRow(&item)

	return models.SendSuccess(c, fiber.StatusOK, "Detail properti berhasil dimuat", item, nil)
}

func (h *PropertyHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req PropertyRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	propCode := strings.TrimSpace(req.PropertyCode)
	propName := strings.TrimSpace(req.PropertyName)
	if propName == "" {
		propName = strings.TrimSpace(req.Name)
	}
	addr := strings.TrimSpace(req.AddressLine)
	if addr == "" {
		addr = strings.TrimSpace(req.Address)
	}
	city := strings.TrimSpace(req.City)
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = "ACTIVE"
	}

	propTypeID := int64(req.PropertyTypeID)
	if propTypeID == 0 && strings.TrimSpace(req.PropertyTypeName) != "" {
		_ = h.DB.Get(&propTypeID, `
			SELECT TOP 1 PropertyTypeId FROM dbo.PropertyType
			WHERE PropertyTypeName = @p1 OR PropertyTypeCode = @p1 OR PropertyTypeName LIKE @p2
			ORDER BY PropertyTypeId ASC
		`, strings.TrimSpace(req.PropertyTypeName), "%"+strings.TrimSpace(req.PropertyTypeName)+"%")
	}
	if propTypeID == 0 {
		_ = h.DB.Get(&propTypeID, `SELECT TOP 1 PropertyTypeId FROM dbo.PropertyType WHERE IsActive = 1 ORDER BY PropertyTypeId ASC`)
	}

	if propTypeID == 0 || propCode == "" || propName == "" || addr == "" || city == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tipe properti, kode, nama, alamat, dan kota wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.Property (TenantId, PropertyTypeId, PropertyCode, PropertyName, AddressLine, City, Latitude, Longitude, Status, CreatedBy)
		OUTPUT INSERTED.PropertyId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, @p10)
	`, tenantID, propTypeID, propCode, propName, addr, city, req.Latitude, req.Longitude, status, userID)
	if err != nil {
		log.Println("SQL ERROR Property.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat properti (pastikan kode properti belum dipakai dan tipe properti valid)")
	}

	var propTypeName string
	_ = h.DB.Get(&propTypeName, `SELECT PropertyTypeName FROM dbo.PropertyType WHERE PropertyTypeId = @p1`, propTypeID)
	floors := int(req.TotalFloors)
	if floors <= 0 {
		floors = 4
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Properti berhasil ditambahkan", fiber.Map{
		"id":               strconv.FormatInt(newID, 10),
		"propertyTypeId":   strconv.FormatInt(propTypeID, 10),
		"propertyTypeName": propTypeName,
		"propertyCode":     propCode,
		"propertyName":     propName,
		"name":             propName,
		"addressLine":      addr,
		"address":          addr,
		"city":             city,
		"totalFloors":      floors,
		"totalUnits":       0,
		"status":           status,
		"isDeleted":        false,
	}, nil)
}

func (h *PropertyHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var req PropertyRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	propName := strings.TrimSpace(req.PropertyName)
	if propName == "" {
		propName = strings.TrimSpace(req.Name)
	}
	addr := strings.TrimSpace(req.AddressLine)
	if addr == "" {
		addr = strings.TrimSpace(req.Address)
	}
	propTypeID := int64(req.PropertyTypeID)

	res, err := h.DB.Exec(`
		UPDATE dbo.Property
		SET PropertyTypeId = CASE WHEN @p1 > 0 THEN @p1 ELSE PropertyTypeId END,
		    PropertyCode = COALESCE(NULLIF(@p2, ''), PropertyCode),
		    PropertyName = COALESCE(NULLIF(@p3, ''), PropertyName),
		    AddressLine = COALESCE(NULLIF(@p4, ''), AddressLine),
		    City = COALESCE(NULLIF(@p5, ''), City),
		    Latitude = COALESCE(@p6, Latitude),
		    Longitude = COALESCE(@p7, Longitude),
		    Status = COALESCE(NULLIF(@p8, ''), Status),
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p9
		WHERE PropertyId = @p10 AND TenantId = @p11 AND IsDeleted = 0
	`, propTypeID, strings.TrimSpace(req.PropertyCode), propName,
		addr, strings.TrimSpace(req.City), req.Latitude, req.Longitude,
		strings.TrimSpace(strings.ToUpper(req.Status)), userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Property.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui properti")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti tidak ditemukan")
	}

	var updated PropertyRow
	if err := h.DB.Get(&updated, `
		SELECT p.PropertyId, p.TenantId, p.PropertyTypeId, pt.PropertyTypeName,
		       p.PropertyCode, p.PropertyName, p.AddressLine, p.City,
		       COALESCE((SELECT MAX(b.FloorCount) FROM dbo.Building b WHERE b.PropertyId = p.PropertyId AND b.IsDeleted = 0), 4) AS TotalFloors,
		       (SELECT COUNT(1) FROM dbo.Unit u WHERE u.PropertyId = p.PropertyId AND u.IsDeleted = 0) AS TotalUnits,
		       p.Latitude, p.Longitude, p.Status, p.IsDeleted
		FROM dbo.Property p
		INNER JOIN dbo.PropertyType pt ON p.PropertyTypeId = pt.PropertyTypeId
		WHERE p.PropertyId = @p1 AND p.TenantId = @p2
	`, id, tenantID); err == nil {
		hydratePropertyRow(&updated)
		return models.SendSuccess(c, fiber.StatusOK, "Properti berhasil diperbarui", updated, nil)
	}

	return models.SendSuccess(c, fiber.StatusOK, "Properti berhasil diperbarui", fiber.Map{"id": strconv.FormatInt(id, 10)}, nil)
}

func (h *PropertyHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var activeUsage int
	_ = h.DB.Get(&activeUsage, `
		SELECT
			(SELECT COUNT(1) FROM dbo.Unit WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0 AND Status = 'OCCUPIED') +
			(SELECT COUNT(1) FROM dbo.RentalContract WHERE PropertyId = @p1 AND TenantId = @p2 AND Status = 'ACTIVE')
	`, id, tenantID)
	if activeUsage > 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "PROPERTY_HAS_OCCUPIED_UNIT", "Properti tidak dapat dipindahkan ke Tempat Sampah karena masih memiliki kamar yang sedang dihuni atau kontrak sewa aktif")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Property
		SET IsDeleted = 1, Status = 'INACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Property.Delete:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus properti")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Property", &id, "SOFT_DELETE", fiber.Map{
		"isDeleted": false,
	}, fiber.Map{
		"isDeleted": true,
		"status":    "INACTIVE",
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Properti berhasil dipindahkan ke Tempat Sampah (Trash)", nil, nil)
}

func (h *PropertyHandler) Restore(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Property
		SET IsDeleted = 0, Status = 'ACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 1
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Property.Restore:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulihkan properti")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti di Tempat Sampah tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Property", &id, "RESTORE", fiber.Map{
		"isDeleted": true,
	}, fiber.Map{
		"isDeleted": false,
		"status":    "ACTIVE",
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Properti berhasil dipulihkan dari Tempat Sampah", nil, nil)
}

func (h *PropertyHandler) PermanentDelete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var prop struct {
		PropertyCode string `db:"PropertyCode"`
		PropertyName string `db:"PropertyName"`
		IsDeleted    bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&prop, `
		SELECT PropertyCode, PropertyName, IsDeleted
		FROM dbo.Property
		WHERE PropertyId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti tidak ditemukan")
	}
	if !prop.IsDeleted {
		return models.SendError(c, fiber.StatusConflict, "NOT_IN_TRASH", "Pindahkan properti ke Tempat Sampah terlebih dahulu sebelum menghapus permanen")
	}

	// Tolak hapus permanen jika properti sudah memiliki riwayat operasional
	var refCount int
	_ = h.DB.Get(&refCount, `
		SELECT
			(SELECT COUNT(1) FROM dbo.RentalContract WHERE PropertyId = @p1 AND TenantId = @p2) +
			(SELECT COUNT(1) FROM dbo.Complaint WHERE PropertyId = @p1 AND TenantId = @p2) +
			(SELECT COUNT(1) FROM dbo.MaintenanceRequest WHERE PropertyId = @p1 AND TenantId = @p2) +
			(SELECT COUNT(1) FROM dbo.StaffRequest WHERE PropertyId = @p1 AND TenantId = @p2)
	`, id, tenantID)
	if refCount > 0 {
		return models.SendError(c, fiber.StatusConflict, "HAS_HISTORY", "Properti tidak dapat dihapus permanen karena memiliki riwayat operasional (kontrak, keluhan, pemeliharaan, atau pengajuan staff). Biarkan tersimpan di Tempat Sampah.")
	}

	tx, err := h.DB.Beginx()
	if err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulai transaksi hapus permanen")
	}
	defer tx.Rollback()

	// Lepas penugasan akun staff agar tidak memicu error Foreign Key dan riwayat audit tetap utuh
	if _, err := tx.Exec(`
		UPDATE dbo.[User]
		SET AssignedPropertyId = NULL
		WHERE AssignedPropertyId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		log.Println("SQL ERROR Property.PermanentDelete unassign staff:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal melepas penugasan akun staff pada properti ini")
	}

	// Bersihkan aset turunan kosong (fasilitas, unit, gedung) sebelum menghapus properti
	for _, q := range []string{
		`DELETE FROM dbo.Facility WHERE PropertyId = @p1 AND TenantId = @p2`,
		`DELETE FROM dbo.Unit WHERE PropertyId = @p1 AND TenantId = @p2`,
		`DELETE FROM dbo.Building WHERE PropertyId = @p1 AND TenantId = @p2`,
		`DELETE FROM dbo.Property WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 1`,
	} {
		if _, err := tx.Exec(q, id, tenantID); err != nil {
			log.Println("SQL ERROR Property.PermanentDelete:", err)
			return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Properti tidak dapat dihapus permanen karena masih terhubung dengan data transaksi lain (seperti pengeluaran atau tagihan).")
		}
	}

	if err := tx.Commit(); err != nil {
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menyelesaikan penghapusan permanen")
	}

	LogAudit(h.DB, tenantID, &userID, "Property", &id, "HARD_DELETE", fiber.Map{
		"propertyCode": prop.PropertyCode,
		"propertyName": prop.PropertyName,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Properti berhasil dihapus secara permanen", nil, nil)
}