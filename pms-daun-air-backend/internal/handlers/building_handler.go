package handlers

import (
	"fmt"
	"log"
	"math"
	"strconv"
	"strings"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

func escapeSQLLike(s string) string {
	return strings.NewReplacer(
		"[", "[[]",
		"%", "[%]",
		"_", "[_]",
	).Replace(s)
}

type FlexInt int

func (fi *FlexInt) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	if s == "" || s == "null" {
		*fi = 0
		return nil
	}
	v, err := strconv.Atoi(s)
	if err != nil {
		return err
	}
	*fi = FlexInt(v)
	return nil
}

type FlexInt64 int64

func (fi *FlexInt64) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	if s == "" || s == "null" {
		*fi = 0
		return nil
	}
	v, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return err
	}
	*fi = FlexInt64(v)
	return nil
}

type NullableFlexInt64 struct {
	Value *int64
}

func (n *NullableFlexInt64) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	if s == "" || s == "null" || s == "0" {
		n.Value = nil
		return nil
	}
	v, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		return err
	}
	n.Value = &v
	return nil
}

type FlexFloat64 float64

func (ff *FlexFloat64) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	if s == "" || s == "null" {
		*ff = 0
		return nil
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return err
	}
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return fmt.Errorf("angka desimal tidak valid")
	}
	*ff = FlexFloat64(v)
	return nil
}

type StringID int64

func (sid *StringID) Scan(src any) error {
	switch v := src.(type) {
	case int64:
		*sid = StringID(v)
		return nil
	case int32:
		*sid = StringID(v)
		return nil
	case int:
		*sid = StringID(v)
		return nil
	case []byte:
		parsed, err := strconv.ParseInt(strings.TrimSpace(string(v)), 10, 64)
		if err != nil {
			return err
		}
		*sid = StringID(parsed)
		return nil
	case string:
		parsed, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
		if err != nil {
			return err
		}
		*sid = StringID(parsed)
		return nil
	case nil:
		*sid = 0
		return nil
	default:
		return fmt.Errorf("unsupported StringID scan type %T", src)
	}
}

func (sid StringID) MarshalJSON() ([]byte, error) {
	return []byte(strconv.Quote(strconv.FormatInt(int64(sid), 10))), nil
}

func formatIDPtr(v *int64) *string {
	if v == nil {
		return nil
	}
	s := strconv.FormatInt(*v, 10)
	return &s
}

type BuildingHandler struct {
	DB *sqlx.DB
}

type BuildingRow struct {
	BuildingID   StringID `db:"BuildingId" json:"id"`
	PropertyID   StringID `db:"PropertyId" json:"propertyId"`
	BuildingCode string   `db:"BuildingCode" json:"buildingCode"`
	BuildingName string   `db:"BuildingName" json:"buildingName"`
	Name         string   `db:"-" json:"name"`
	FloorCount   int      `db:"FloorCount" json:"floorCount"`
	TotalFloors  int      `db:"-" json:"totalFloors"`
	Status       string   `db:"-" json:"status"`
	IsDeleted    bool     `db:"IsDeleted" json:"isDeleted"`
}

type BuildingRequest struct {
	BuildingCode string  `json:"buildingCode"`
	Code         string  `json:"code"`
	BuildingName string  `json:"buildingName"`
	Name         string  `json:"name"`
	FloorCount   FlexInt `json:"floorCount"`
	TotalFloors  FlexInt `json:"totalFloors"`
}

func (h *BuildingHandler) ListByProperty(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	propertyID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	deletedFlag := 0
	if middleware.IsAdmin(c) {
		qDeleted := strings.ToLower(strings.TrimSpace(c.Query("deleted", "")))
		if qDeleted == "true" || qDeleted == "1" {
			deletedFlag = 1
		}
	}

	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		if propertyID != assignedID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda tidak memiliki akses ke gedung properti lain")
		}
		propertyID = assignedID
	}

	var items []BuildingRow
	err = h.DB.Select(&items, `
		SELECT b.BuildingId, b.PropertyId, b.BuildingCode, b.BuildingName, b.FloorCount, b.IsDeleted
		FROM dbo.Building b
		INNER JOIN dbo.Property p ON b.PropertyId = p.PropertyId
		WHERE b.PropertyId = @p1 AND p.TenantId = @p2 AND b.IsDeleted = @p3 AND p.IsDeleted = 0
		ORDER BY b.BuildingId ASC
	`, propertyID, tenantID, deletedFlag)
	if err != nil {
		log.Println("SQL ERROR Building.ListByProperty:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar gedung")
	}
	if items == nil {
		items = []BuildingRow{}
	}
	for i := range items {
		items[i].Name = items[i].BuildingName
		items[i].TotalFloors = items[i].FloorCount
		if items[i].IsDeleted {
			items[i].Status = "INACTIVE"
		} else {
			items[i].Status = "ACTIVE"
		}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar gedung berhasil dimuat", items, nil)
}

func (h *BuildingHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	propertyID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var exists int
	_ = h.DB.Get(&exists, `SELECT COUNT(1) FROM dbo.Property WHERE PropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, propertyID, tenantID)
	if exists == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti tidak ditemukan")
	}

	var req BuildingRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	name := strings.TrimSpace(req.BuildingName)
	if name == "" {
		name = strings.TrimSpace(req.Name)
	}
	code := strings.TrimSpace(req.BuildingCode)
	if code == "" {
		code = strings.TrimSpace(req.Code)
	}
	if code == "" && name != "" {
		var count int64
		_ = h.DB.Get(&count, `SELECT COUNT(1) FROM dbo.Building WHERE PropertyId = @p1 AND TenantId = @p2`, propertyID, tenantID)
		code = nextUniqueCode(
			h.DB,
			`SELECT COUNT(1) FROM dbo.Building WHERE PropertyId = @p1 AND BuildingCode = @p2`,
			propertyID,
			"BLD-",
			3,
			count,
		)
	}

	floors := int(req.FloorCount)
	if floors <= 0 {
		floors = int(req.TotalFloors)
	}
	if floors <= 0 {
		floors = 1
	}

	if name == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Nama gedung wajib diisi")
	}

	var newID int64
	err = h.DB.Get(&newID, `
		INSERT INTO dbo.Building (TenantId, PropertyId, BuildingCode, BuildingName, FloorCount, IsDeleted, CreatedBy)
		OUTPUT INSERTED.BuildingId
		VALUES (@p1, @p2, @p3, @p4, @p5, 0, @p6)
	`, tenantID, propertyID, code, name, floors, userID)
	if err != nil {
		log.Println("SQL ERROR Building.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat gedung (kode gedung mungkin sudah digunakan)")
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Gedung berhasil ditambahkan", fiber.Map{
		"id":           strconv.FormatInt(newID, 10),
		"propertyId":   strconv.FormatInt(propertyID, 10),
		"buildingCode": code,
		"buildingName": name,
		"name":         name,
		"floorCount":   floors,
		"totalFloors":  floors,
		"status":       "ACTIVE",
		"isDeleted":    false,
	}, nil)
}

func (h *BuildingHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID gedung tidak valid")
	}

	var propertyID int64
	if propParam := c.Params("propertyId"); propParam != "" {
		propertyID, err = strconv.ParseInt(propParam, 10, 64)
		if err != nil {
			return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
		}
	}

	var req BuildingRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}
	name := strings.TrimSpace(req.BuildingName)
	if name == "" {
		name = strings.TrimSpace(req.Name)
	}
	code := strings.TrimSpace(req.BuildingCode)
	if code == "" {
		code = strings.TrimSpace(req.Code)
	}
	floors := int(req.FloorCount)
	if floors <= 0 {
		floors = int(req.TotalFloors)
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Building
		SET BuildingCode = COALESCE(NULLIF(@p1, ''), BuildingCode),
		    BuildingName = COALESCE(NULLIF(@p2, ''), BuildingName),
		    FloorCount = CASE WHEN @p3 > 0 THEN @p3 ELSE FloorCount END,
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p4
		WHERE BuildingId = @p5 AND TenantId = @p6 AND (@p7 = 0 OR PropertyId = @p7) AND IsDeleted = 0
	`, code, name, floors, userID, id, tenantID, propertyID)
	if err != nil {
		log.Println("SQL ERROR Building.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui gedung")
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Gedung tidak ditemukan")
	}

	var updated BuildingRow
	if err := h.DB.Get(&updated, `
		SELECT BuildingId, PropertyId, BuildingCode, BuildingName, FloorCount, IsDeleted
		FROM dbo.Building
		WHERE BuildingId = @p1 AND TenantId = @p2
	`, id, tenantID); err == nil {
		updated.Name = updated.BuildingName
		updated.TotalFloors = updated.FloorCount
		updated.Status = "ACTIVE"
		return models.SendSuccess(c, fiber.StatusOK, "Gedung berhasil diperbarui", updated, nil)
	}

	return models.SendSuccess(c, fiber.StatusOK, "Gedung berhasil diperbarui", fiber.Map{"id": strconv.FormatInt(id, 10)}, nil)
}

func (h *BuildingHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID gedung tidak valid")
	}

	var propertyID int64
	if propParam := c.Params("propertyId"); propParam != "" {
		propertyID, err = strconv.ParseInt(propParam, 10, 64)
		if err != nil {
			return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
		}
	}

	var occupiedUnits int
	_ = h.DB.Get(&occupiedUnits, `
		SELECT COUNT(1) FROM dbo.Unit
		WHERE BuildingId = @p1 AND TenantId = @p2 AND IsDeleted = 0 AND Status = 'OCCUPIED'
	`, id, tenantID)
	if occupiedUnits > 0 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "BUILDING_HAS_OCCUPIED_UNIT", "Gedung tidak dapat dipindahkan ke Tempat Sampah karena masih memiliki unit berstatus OCCUPIED")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Building
		SET IsDeleted = 1, ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE BuildingId = @p2 AND TenantId = @p3 AND (@p4 = 0 OR PropertyId = @p4) AND IsDeleted = 0
	`, userID, id, tenantID, propertyID)
	if err != nil {
		log.Println("SQL ERROR Building.Delete:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus gedung")
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Gedung tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Building", &id, "SOFT_DELETE", fiber.Map{
		"isDeleted": false,
	}, fiber.Map{
		"isDeleted": true,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Gedung berhasil dipindahkan ke Tempat Sampah (Trash)", nil, nil)
}

func (h *BuildingHandler) Restore(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID gedung tidak valid")
	}

	var propertyID int64
	if propParam := c.Params("propertyId"); propParam != "" {
		propertyID, err = strconv.ParseInt(propParam, 10, 64)
		if err != nil {
			return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
		}
	}

	var target struct {
		PropertyID      int64 `db:"PropertyId"`
		IsDeleted       bool  `db:"IsDeleted"`
		PropertyDeleted bool  `db:"PropertyDeleted"`
	}
	if err := h.DB.Get(&target, `
		SELECT b.PropertyId, b.IsDeleted, p.IsDeleted AS PropertyDeleted
		FROM dbo.Building b
		INNER JOIN dbo.Property p ON b.PropertyId = p.PropertyId
		WHERE b.BuildingId = @p1 AND b.TenantId = @p2 AND (@p3 = 0 OR b.PropertyId = @p3)
	`, id, tenantID, propertyID); err != nil || !target.IsDeleted {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Gedung di Tempat Sampah tidak ditemukan")
	}
	if target.PropertyDeleted {
		return models.SendError(c, fiber.StatusConflict, "PARENT_PROPERTY_DELETED", "Gedung tidak dapat dipulihkan karena properti induknya masih berada di Tempat Sampah")
	}

	_, err = h.DB.Exec(`
		UPDATE dbo.Building
		SET IsDeleted = 0, ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE BuildingId = @p2 AND TenantId = @p3 AND IsDeleted = 1
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Building.Restore:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulihkan gedung")
	}

	LogAudit(h.DB, tenantID, &userID, "Building", &id, "RESTORE", fiber.Map{
		"isDeleted": true,
	}, fiber.Map{
		"isDeleted": false,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Gedung berhasil dipulihkan dari Tempat Sampah", nil, nil)
}

func (h *BuildingHandler) PermanentDelete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID gedung tidak valid")
	}

	var propertyID int64
	if propParam := c.Params("propertyId"); propParam != "" {
		propertyID, err = strconv.ParseInt(propParam, 10, 64)
		if err != nil {
			return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
		}
	}

	var bld struct {
		BuildingCode string `db:"BuildingCode"`
		BuildingName string `db:"BuildingName"`
		IsDeleted    bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&bld, `
		SELECT BuildingCode, BuildingName, IsDeleted
		FROM dbo.Building
		WHERE BuildingId = @p1 AND TenantId = @p2 AND (@p3 = 0 OR PropertyId = @p3)
	`, id, tenantID, propertyID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Gedung tidak ditemukan")
	}
	if !bld.IsDeleted {
		return models.SendError(c, fiber.StatusConflict, "NOT_IN_TRASH", "Pindahkan gedung ke Tempat Sampah terlebih dahulu sebelum menghapus permanen")
	}

	var refCount int
	_ = h.DB.Get(&refCount, `
		SELECT
			(SELECT COUNT(1) FROM dbo.Unit WHERE BuildingId = @p1 AND TenantId = @p2) +
			(SELECT COUNT(1) FROM dbo.Facility WHERE BuildingId = @p1 AND TenantId = @p2)
	`, id, tenantID)
	if refCount > 0 {
		return models.SendError(c, fiber.StatusConflict, "HAS_CHILDREN", "Gedung tidak dapat dihapus permanen karena masih terhubung dengan data unit atau fasilitas. Pindahkan atau hapus permanen unit/fasilitas terkait terlebih dahulu.")
	}

	if _, err := h.DB.Exec(`
		DELETE FROM dbo.Building
		WHERE BuildingId = @p1 AND TenantId = @p2 AND IsDeleted = 1
	`, id, tenantID); err != nil {
		log.Println("SQL ERROR Building.PermanentDelete:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Gedung tidak dapat dihapus permanen karena masih direferensikan oleh data lain")
	}

	LogAudit(h.DB, tenantID, &userID, "Building", &id, "HARD_DELETE", fiber.Map{
		"buildingCode": bld.BuildingCode,
		"buildingName": bld.BuildingName,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Gedung berhasil dihapus secara permanen", nil, nil)
}