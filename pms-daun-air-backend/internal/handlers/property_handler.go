package handlers

import (
	"log"
	"strconv"
	"strings"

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
		SELECT COUNT(1) FROM dbo.Property
		WHERE TenantId = @p1 AND IsDeleted = 0
		  AND (@p2 = '' OR PropertyName LIKE @p3 OR PropertyCode LIKE @p3 OR City LIKE @p3)
	`, tenantID, search, searchPattern)

	var items []PropertyRow
	err := h.DB.Select(&items, `
		SELECT p.PropertyId, p.TenantId, p.PropertyTypeId, pt.PropertyTypeName,
		       p.PropertyCode, p.PropertyName, p.AddressLine, p.City,
		       COALESCE((SELECT MAX(b.FloorCount) FROM dbo.Building b WHERE b.PropertyId = p.PropertyId AND b.IsDeleted = 0), 4) AS TotalFloors,
		       (SELECT COUNT(1) FROM dbo.Unit u WHERE u.PropertyId = p.PropertyId AND u.IsDeleted = 0) AS TotalUnits,
		       p.Latitude, p.Longitude, p.Status
		FROM dbo.Property p
		INNER JOIN dbo.PropertyType pt ON p.PropertyTypeId = pt.PropertyTypeId
		WHERE p.TenantId = @p1 AND p.IsDeleted = 0
		  AND (@p2 = '' OR p.PropertyName LIKE @p3 OR p.PropertyCode LIKE @p3 OR p.City LIKE @p3)
		ORDER BY p.PropertyId ASC
		OFFSET @p4 ROWS FETCH NEXT @p5 ROWS ONLY
	`, tenantID, search, searchPattern, offset, limit)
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

	var item PropertyRow
	err = h.DB.Get(&item, `
		SELECT p.PropertyId, p.TenantId, p.PropertyTypeId, pt.PropertyTypeName,
		       p.PropertyCode, p.PropertyName, p.AddressLine, p.City,
		       COALESCE((SELECT MAX(b.FloorCount) FROM dbo.Building b WHERE b.PropertyId = p.PropertyId AND b.IsDeleted = 0), 4) AS TotalFloors,
		       (SELECT COUNT(1) FROM dbo.Unit u WHERE u.PropertyId = p.PropertyId AND u.IsDeleted = 0) AS TotalUnits,
		       p.Latitude, p.Longitude, p.Status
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
		       p.Latitude, p.Longitude, p.Status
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

	return models.SendSuccess(c, fiber.StatusOK, "Properti berhasil dihapus", nil, nil)
}