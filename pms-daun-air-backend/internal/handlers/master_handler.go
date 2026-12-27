package handlers

import (
	"log"
	"strconv"
	"strings"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type MasterHandler struct {
	DB *sqlx.DB
}

type MasterItem struct {
	ID          StringID `db:"Id" json:"id"`
	Code        string   `db:"Code" json:"code"`
	TypeCode    string   `db:"-" json:"typeCode"`
	Name        string   `db:"Name" json:"name"`
	TypeName    string   `db:"-" json:"typeName"`
	Description *string  `db:"Description" json:"description,omitempty"`
	BaseRent    float64  `db:"-" json:"baseRent,omitempty"`
	IsActive    bool     `db:"IsActive" json:"isActive"`
}

type MasterRequest struct {
	Code        string      `json:"code"`
	TypeCode    string      `json:"typeCode"`
	Name        string      `json:"name"`
	TypeName    string      `json:"typeName"`
	Description *string     `json:"description"`
	BaseRent    FlexFloat64 `json:"baseRent"`
	IsActive    *bool       `json:"isActive"`
}

func defaultUnitBaseRent(code string) float64 {
	switch strings.ToUpper(code) {
	case "VIP", "2BR", "SUITE":
		return 5500000
	case "DLX", "DELUXE":
		return 3500000
	default:
		return 3200000
	}
}

func hydrateMasterItems(items []MasterItem, withRent bool) []MasterItem {
	if items == nil {
		return []MasterItem{}
	}
	for i := range items {
		items[i].TypeCode = items[i].Code
		items[i].TypeName = items[i].Name
		if withRent && items[i].BaseRent <= 0 {
			items[i].BaseRent = defaultUnitBaseRent(items[i].Code)
		}
	}
	return items
}

func parseMasterInput(req MasterRequest) (code string, name string, isActive bool) {
	code = strings.TrimSpace(strings.ToUpper(req.TypeCode))
	if code == "" {
		code = strings.TrimSpace(strings.ToUpper(req.Code))
	}
	name = strings.TrimSpace(req.TypeName)
	if name == "" {
		name = strings.TrimSpace(req.Name)
	}
	isActive = true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}
	return code, name, isActive
}

func activeFilterClause(c fiber.Ctx) string {
	if strings.EqualFold(c.Query("includeInactive"), "true") {
		return ""
	}
	return "WHERE IsActive = 1"
}

func (h *MasterHandler) GetPropertyTypes(c fiber.Ctx) error {
	var items []MasterItem
	query := `
		SELECT PropertyTypeId AS Id, PropertyTypeCode AS Code, PropertyTypeName AS Name, Description, IsActive
		FROM dbo.PropertyType ` + activeFilterClause(c) + `
		ORDER BY PropertyTypeId ASC
	`
	err := h.DB.Select(&items, query)
	if err != nil {
		log.Println("SQL ERROR Master.GetPropertyTypes:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat tipe properti")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Daftar tipe properti berhasil dimuat", hydrateMasterItems(items, false), nil)
}

func (h *MasterHandler) CreatePropertyType(c fiber.Ctx) error {
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, isActive := parseMasterInput(req)
	if code == "" || name == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Kode dan nama tipe properti wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.PropertyType (PropertyTypeCode, PropertyTypeName, Description, IsActive)
		OUTPUT INSERTED.PropertyTypeId
		VALUES (@p1, @p2, @p3, @p4)
	`, code, name, req.Description, isActive)
	if err != nil {
		log.Println("SQL ERROR Master.CreatePropertyType:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat tipe properti (kode mungkin sudah terdaftar)")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Tipe properti berhasil dibuat", MasterItem{
		ID:          StringID(newID),
		Code:        code,
		TypeCode:    code,
		Name:        name,
		TypeName:    name,
		Description: req.Description,
		IsActive:    isActive,
	}, nil)
}

func (h *MasterHandler) UpdatePropertyType(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tipe properti tidak valid")
	}
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, _ := parseMasterInput(req)

	res, err := h.DB.Exec(`
		UPDATE dbo.PropertyType
		SET PropertyTypeCode = COALESCE(NULLIF(@p1, ''), PropertyTypeCode),
		    PropertyTypeName = COALESCE(NULLIF(@p2, ''), PropertyTypeName),
		    Description = COALESCE(@p3, Description),
		    IsActive = COALESCE(@p4, IsActive)
		WHERE PropertyTypeId = @p5
	`, code, name, req.Description, req.IsActive, id)
	if err != nil {
		log.Println("SQL ERROR Master.UpdatePropertyType:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui tipe properti")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tipe properti tidak ditemukan")
	}

	var item MasterItem
	_ = h.DB.Get(&item, `
		SELECT PropertyTypeId AS Id, PropertyTypeCode AS Code, PropertyTypeName AS Name, Description, IsActive
		FROM dbo.PropertyType WHERE PropertyTypeId = @p1
	`, id)
	item.TypeCode = item.Code
	item.TypeName = item.Name
	return models.SendSuccess(c, fiber.StatusOK, "Tipe properti berhasil diperbarui", item, nil)
}

func (h *MasterHandler) DeletePropertyType(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tipe properti tidak valid")
	}
	res, err := h.DB.Exec(`UPDATE dbo.PropertyType SET IsActive = 0 WHERE PropertyTypeId = @p1`, id)
	if err != nil {
		log.Println("SQL ERROR Master.DeletePropertyType:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus tipe properti")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tipe properti tidak ditemukan")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Tipe properti berhasil dihapus", nil, nil)
}

func (h *MasterHandler) GetUnitTypes(c fiber.Ctx) error {
	var items []MasterItem
	query := `
		SELECT UnitTypeId AS Id, UnitTypeCode AS Code, UnitTypeName AS Name, Description, IsActive
		FROM dbo.UnitType ` + activeFilterClause(c) + `
		ORDER BY UnitTypeId ASC
	`
	err := h.DB.Select(&items, query)
	if err != nil {
		log.Println("SQL ERROR Master.GetUnitTypes:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat tipe unit")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Daftar tipe unit berhasil dimuat", hydrateMasterItems(items, true), nil)
}

func (h *MasterHandler) CreateUnitType(c fiber.Ctx) error {
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, isActive := parseMasterInput(req)
	if code == "" || name == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Kode dan nama tipe unit wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.UnitType (UnitTypeCode, UnitTypeName, Description, IsActive)
		OUTPUT INSERTED.UnitTypeId
		VALUES (@p1, @p2, @p3, @p4)
	`, code, name, req.Description, isActive)
	if err != nil {
		log.Println("SQL ERROR Master.CreateUnitType:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat tipe unit (kode mungkin sudah terdaftar)")
	}

	baseRent := float64(req.BaseRent)
	if baseRent <= 0 {
		baseRent = defaultUnitBaseRent(code)
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Tipe unit berhasil dibuat", MasterItem{
		ID:          StringID(newID),
		Code:        code,
		TypeCode:    code,
		Name:        name,
		TypeName:    name,
		Description: req.Description,
		BaseRent:    baseRent,
		IsActive:    isActive,
	}, nil)
}

func (h *MasterHandler) UpdateUnitType(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tipe unit tidak valid")
	}
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, _ := parseMasterInput(req)

	res, err := h.DB.Exec(`
		UPDATE dbo.UnitType
		SET UnitTypeCode = COALESCE(NULLIF(@p1, ''), UnitTypeCode),
		    UnitTypeName = COALESCE(NULLIF(@p2, ''), UnitTypeName),
		    Description = COALESCE(@p3, Description),
		    IsActive = COALESCE(@p4, IsActive)
		WHERE UnitTypeId = @p5
	`, code, name, req.Description, req.IsActive, id)
	if err != nil {
		log.Println("SQL ERROR Master.UpdateUnitType:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui tipe unit")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tipe unit tidak ditemukan")
	}

	var item MasterItem
	_ = h.DB.Get(&item, `
		SELECT UnitTypeId AS Id, UnitTypeCode AS Code, UnitTypeName AS Name, Description, IsActive
		FROM dbo.UnitType WHERE UnitTypeId = @p1
	`, id)
	item.TypeCode = item.Code
	item.TypeName = item.Name
	if float64(req.BaseRent) > 0 {
		item.BaseRent = float64(req.BaseRent)
	} else {
		item.BaseRent = defaultUnitBaseRent(item.Code)
	}
	return models.SendSuccess(c, fiber.StatusOK, "Tipe unit berhasil diperbarui", item, nil)
}

func (h *MasterHandler) DeleteUnitType(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tipe unit tidak valid")
	}
	res, err := h.DB.Exec(`UPDATE dbo.UnitType SET IsActive = 0 WHERE UnitTypeId = @p1`, id)
	if err != nil {
		log.Println("SQL ERROR Master.DeleteUnitType:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus tipe unit")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tipe unit tidak ditemukan")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Tipe unit berhasil dihapus", nil, nil)
}

func (h *MasterHandler) GetFacilityTypes(c fiber.Ctx) error {
	var items []MasterItem
	query := `
		SELECT FacilityTypeId AS Id, FacilityTypeCode AS Code, FacilityTypeName AS Name, Description, IsActive
		FROM dbo.FacilityType ` + activeFilterClause(c) + `
		ORDER BY FacilityTypeId ASC
	`
	err := h.DB.Select(&items, query)
	if err != nil {
		log.Println("SQL ERROR Master.GetFacilityTypes:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat tipe fasilitas")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Daftar tipe fasilitas berhasil dimuat", hydrateMasterItems(items, false), nil)
}

func (h *MasterHandler) CreateFacilityType(c fiber.Ctx) error {
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, isActive := parseMasterInput(req)
	if code == "" || name == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Kode dan nama tipe fasilitas wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.FacilityType (FacilityTypeCode, FacilityTypeName, Description, IsActive)
		OUTPUT INSERTED.FacilityTypeId
		VALUES (@p1, @p2, @p3, @p4)
	`, code, name, req.Description, isActive)
	if err != nil {
		log.Println("SQL ERROR Master.CreateFacilityType:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat tipe fasilitas (kode mungkin sudah terdaftar)")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Tipe fasilitas berhasil dibuat", MasterItem{
		ID:          StringID(newID),
		Code:        code,
		TypeCode:    code,
		Name:        name,
		TypeName:    name,
		Description: req.Description,
		IsActive:    isActive,
	}, nil)
}

func (h *MasterHandler) UpdateFacilityType(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tipe fasilitas tidak valid")
	}
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, _ := parseMasterInput(req)

	res, err := h.DB.Exec(`
		UPDATE dbo.FacilityType
		SET FacilityTypeCode = COALESCE(NULLIF(@p1, ''), FacilityTypeCode),
		    FacilityTypeName = COALESCE(NULLIF(@p2, ''), FacilityTypeName),
		    Description = COALESCE(@p3, Description),
		    IsActive = COALESCE(@p4, IsActive)
		WHERE FacilityTypeId = @p5
	`, code, name, req.Description, req.IsActive, id)
	if err != nil {
		log.Println("SQL ERROR Master.UpdateFacilityType:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui tipe fasilitas")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tipe fasilitas tidak ditemukan")
	}

	var item MasterItem
	_ = h.DB.Get(&item, `
		SELECT FacilityTypeId AS Id, FacilityTypeCode AS Code, FacilityTypeName AS Name, Description, IsActive
		FROM dbo.FacilityType WHERE FacilityTypeId = @p1
	`, id)
	item.TypeCode = item.Code
	item.TypeName = item.Name
	return models.SendSuccess(c, fiber.StatusOK, "Tipe fasilitas berhasil diperbarui", item, nil)
}

func (h *MasterHandler) DeleteFacilityType(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID tipe fasilitas tidak valid")
	}
	res, err := h.DB.Exec(`UPDATE dbo.FacilityType SET IsActive = 0 WHERE FacilityTypeId = @p1`, id)
	if err != nil {
		log.Println("SQL ERROR Master.DeleteFacilityType:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus tipe fasilitas")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Tipe fasilitas tidak ditemukan")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Tipe fasilitas berhasil dihapus", nil, nil)
}

func (h *MasterHandler) GetComplaintCategories(c fiber.Ctx) error {
	var items []MasterItem
	query := `
		SELECT ComplaintCategoryId AS Id, CategoryCode AS Code, CategoryName AS Name, IsActive
		FROM dbo.ComplaintCategory ` + activeFilterClause(c) + `
		ORDER BY ComplaintCategoryId ASC
	`
	err := h.DB.Select(&items, query)
	if err != nil {
		log.Println("SQL ERROR Master.GetComplaintCategories:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat kategori keluhan")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Daftar kategori keluhan berhasil dimuat", hydrateMasterItems(items, false), nil)
}

func (h *MasterHandler) CreateComplaintCategory(c fiber.Ctx) error {
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, isActive := parseMasterInput(req)
	if code == "" || name == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Kode dan nama kategori keluhan wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.ComplaintCategory (CategoryCode, CategoryName, IsActive)
		OUTPUT INSERTED.ComplaintCategoryId
		VALUES (@p1, @p2, @p3)
	`, code, name, isActive)
	if err != nil {
		log.Println("SQL ERROR Master.CreateComplaintCategory:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat kategori keluhan (kode mungkin sudah terdaftar)")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Kategori keluhan berhasil dibuat", MasterItem{
		ID:       StringID(newID),
		Code:     code,
		TypeCode: code,
		Name:     name,
		TypeName: name,
		IsActive: isActive,
	}, nil)
}

func (h *MasterHandler) UpdateComplaintCategory(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID kategori keluhan tidak valid")
	}
	var req MasterRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	code, name, _ := parseMasterInput(req)

	res, err := h.DB.Exec(`
		UPDATE dbo.ComplaintCategory
		SET CategoryCode = COALESCE(NULLIF(@p1, ''), CategoryCode),
		    CategoryName = COALESCE(NULLIF(@p2, ''), CategoryName),
		    IsActive = COALESCE(@p3, IsActive)
		WHERE ComplaintCategoryId = @p4
	`, code, name, req.IsActive, id)
	if err != nil {
		log.Println("SQL ERROR Master.UpdateComplaintCategory:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui kategori keluhan")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kategori keluhan tidak ditemukan")
	}

	var item MasterItem
	_ = h.DB.Get(&item, `
		SELECT ComplaintCategoryId AS Id, CategoryCode AS Code, CategoryName AS Name, IsActive
		FROM dbo.ComplaintCategory WHERE ComplaintCategoryId = @p1
	`, id)
	item.TypeCode = item.Code
	item.TypeName = item.Name
	return models.SendSuccess(c, fiber.StatusOK, "Kategori keluhan berhasil diperbarui", item, nil)
}

func (h *MasterHandler) DeleteComplaintCategory(c fiber.Ctx) error {
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID kategori keluhan tidak valid")
	}
	res, err := h.DB.Exec(`UPDATE dbo.ComplaintCategory SET IsActive = 0 WHERE ComplaintCategoryId = @p1`, id)
	if err != nil {
		log.Println("SQL ERROR Master.DeleteComplaintCategory:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menonaktifkan kategori keluhan")
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Kategori keluhan tidak ditemukan")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Kategori keluhan berhasil dinonaktifkan", nil, nil)
}

func (h *MasterHandler) GetExpenseCategories(c fiber.Ctx) error {
	var items []MasterItem
	err := h.DB.Select(&items, `
		SELECT ExpenseCategoryId AS Id, CategoryCode AS Code, CategoryName AS Name, IsActive
		FROM dbo.ExpenseCategory WHERE IsActive = 1 ORDER BY ExpenseCategoryId ASC
	`)
	if err != nil {
		log.Println("SQL ERROR Master.GetExpenseCategories:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat kategori pengeluaran")
	}
	return models.SendSuccess(c, fiber.StatusOK, "Daftar kategori pengeluaran berhasil dimuat", hydrateMasterItems(items, false), nil)
}