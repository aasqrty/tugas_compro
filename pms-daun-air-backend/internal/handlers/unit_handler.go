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

type UnitHandler struct {
	DB *sqlx.DB
}

type UnitRow struct {
	UnitID            StringID  `db:"UnitId" json:"id"`
	PropertyID        StringID  `db:"PropertyId" json:"propertyId"`
	BuildingID        *StringID `db:"BuildingId" json:"buildingId"`
	BuildingName      *string   `db:"BuildingName" json:"buildingName"`
	UnitTypeID        StringID  `db:"UnitTypeId" json:"unitTypeId"`
	UnitTypeName      string    `db:"UnitTypeName" json:"unitTypeName"`
	UnitCode          string    `db:"UnitCode" json:"unitCode"`
	UnitName          string    `db:"-" json:"unitName"`
	Floor             int       `db:"Floor" json:"floor"`
	FloorNumber       int       `db:"-" json:"floorNumber"`
	Capacity          int       `db:"Capacity" json:"capacity"`
	BaseRent          float64   `db:"BaseRent" json:"baseRent"`
	BasePrice         float64   `db:"-" json:"basePrice"`
	Status            string    `db:"Status" json:"status"`
	CurrentTenantName *string   `db:"CurrentTenantName" json:"currentTenantName,omitempty"`
	IsDeleted         bool      `db:"IsDeleted" json:"isDeleted"`
}

type UnitRequest struct {
	BuildingID  NullableFlexInt64 `json:"buildingId"`
	UnitTypeID  FlexInt64         `json:"unitTypeId"`
	TypeID      FlexInt64         `json:"typeId"`
	UnitCode    string            `json:"unitCode"`
	Code        string            `json:"code"`
	UnitName    string            `json:"unitName"`
	Name        string            `json:"name"`
	Floor       FlexInt           `json:"floor"`
	FloorNumber FlexInt           `json:"floorNumber"`
	Capacity    FlexInt           `json:"capacity"`
	BaseRent    FlexFloat64       `json:"baseRent"`
	BasePrice   FlexFloat64       `json:"basePrice"`
	Price       FlexFloat64       `json:"price"`
	Status      string            `json:"status"`
}

func (h *UnitHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	statusFilter := strings.TrimSpace(c.Query("status", ""))

	deletedFlag := 0
	if middleware.IsAdmin(c) {
		qDeleted := strings.ToLower(strings.TrimSpace(c.Query("deleted", "")))
		if qDeleted == "true" || qDeleted == "1" {
			deletedFlag = 1
		}
	}

	var propertyID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		propertyID = assignedID
	} else if q := c.Query("propertyId"); q != "" {
		propertyID, _ = strconv.ParseInt(q, 10, 64)
	}

	var items []UnitRow
	err := h.DB.Select(&items, `
		SELECT u.UnitId, u.PropertyId, u.BuildingId, b.BuildingName,
		       u.UnitTypeId, ut.UnitTypeName, u.UnitCode,
		       u.Floor, u.Capacity, u.BaseRent, u.Status,
		       tenantInfo.FullName AS CurrentTenantName, u.IsDeleted
		FROM dbo.Unit u
		INNER JOIN dbo.UnitType ut ON u.UnitTypeId = ut.UnitTypeId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		OUTER APPLY (
			SELECT TOP 1 cust.FullName
			FROM dbo.RentalContract rc
			INNER JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId
			INNER JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
			WHERE rc.UnitId = u.UnitId AND rc.TenantId = u.TenantId AND rc.Status = 'ACTIVE'
			ORDER BY cc.IsPrimary DESC, rc.ContractId DESC
		) tenantInfo
		WHERE u.TenantId = @p1 AND u.IsDeleted = @p2
		  AND (@p3 = 0 OR u.PropertyId = @p3)
		  AND (@p4 = '' OR u.Status = @p4)
		ORDER BY u.UnitId DESC
	`, tenantID, deletedFlag, propertyID, statusFilter)
	if err != nil {
		log.Println("SQL ERROR Unit.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar unit")
	}
	if items == nil {
		items = []UnitRow{}
	}
	for i := range items {
		items[i].UnitName = items[i].UnitCode
		items[i].FloorNumber = items[i].Floor
		items[i].BasePrice = items[i].BaseRent
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar unit berhasil dimuat", items, nil)
}

func (h *UnitHandler) ListByProperty(c fiber.Ctx) error {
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
		if !ok || propertyID != assignedID {
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda hanya dapat mengakses unit pada properti yang ditugaskan")
		}
		propertyID = assignedID
	}

	statusFilter := strings.TrimSpace(c.Query("status", ""))
	var items []UnitRow
	err = h.DB.Select(&items, `
		SELECT u.UnitId, u.PropertyId, u.BuildingId, b.BuildingName,
		       u.UnitTypeId, ut.UnitTypeName, u.UnitCode,
		       u.Floor, u.Capacity, u.BaseRent, u.Status,
		       tenantInfo.FullName AS CurrentTenantName, u.IsDeleted
		FROM dbo.Unit u
		INNER JOIN dbo.UnitType ut ON u.UnitTypeId = ut.UnitTypeId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		OUTER APPLY (
			SELECT TOP 1 cust.FullName
			FROM dbo.RentalContract rc
			INNER JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId
			INNER JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
			WHERE rc.UnitId = u.UnitId AND rc.TenantId = u.TenantId AND rc.Status = 'ACTIVE'
			ORDER BY cc.IsPrimary DESC, rc.ContractId DESC
		) tenantInfo
		WHERE u.PropertyId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = @p3
		  AND (@p4 = '' OR u.Status = @p4)
		ORDER BY u.UnitId DESC
	`, propertyID, tenantID, deletedFlag, statusFilter)
	if err != nil {
		log.Println("SQL ERROR Unit.ListByProperty:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar unit")
	}
	if items == nil {
		items = []UnitRow{}
	}
	for i := range items {
		items[i].UnitName = items[i].UnitCode
		items[i].FloorNumber = items[i].Floor
		items[i].BasePrice = items[i].BaseRent
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar unit berhasil dimuat", items, nil)
}

func (h *UnitHandler) GetByID(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID unit tidak valid")
	}

	var staffPropID int64
	if middleware.IsStaff(c) {
		assignedID, ok := middleware.GetAssignedPropertyID(c)
		if !ok {
			return models.SendError(c, fiber.StatusForbidden, "UNASSIGNED_PROPERTY", "Akun staff belum ditugaskan ke properti mana pun")
		}
		staffPropID = assignedID
	}

	var item UnitRow
	err = h.DB.Get(&item, `
		SELECT u.UnitId, u.PropertyId, u.BuildingId, b.BuildingName,
		       u.UnitTypeId, ut.UnitTypeName, u.UnitCode,
		       u.Floor, u.Capacity, u.BaseRent, u.Status,
		       tenantInfo.FullName AS CurrentTenantName, u.IsDeleted
		FROM dbo.Unit u
		INNER JOIN dbo.UnitType ut ON u.UnitTypeId = ut.UnitTypeId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		OUTER APPLY (
			SELECT TOP 1 cust.FullName
			FROM dbo.RentalContract rc
			INNER JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId
			INNER JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
			WHERE rc.UnitId = u.UnitId AND rc.TenantId = u.TenantId AND rc.Status = 'ACTIVE'
			ORDER BY cc.IsPrimary DESC, rc.ContractId DESC
		) tenantInfo
		WHERE u.UnitId = @p1 AND u.TenantId = @p2 AND u.IsDeleted = 0
		  AND (@p3 = 0 OR u.PropertyId = @p3)
	`, id, tenantID, staffPropID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}
	item.UnitName = item.UnitCode
	item.FloorNumber = item.Floor
	item.BasePrice = item.BaseRent

	return models.SendSuccess(c, fiber.StatusOK, "Detail unit berhasil dimuat", item, nil)
}

func (h *UnitHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	propertyID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var req UnitRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	unitCode := strings.TrimSpace(req.UnitCode)
	if unitCode == "" {
		unitCode = strings.TrimSpace(req.Code)
	}
	if unitCode == "" {
		unitCode = strings.TrimSpace(req.UnitName)
	}
	if unitCode == "" {
		unitCode = strings.TrimSpace(req.Name)
	}

	unitTypeID := int64(req.UnitTypeID)
	if unitTypeID == 0 {
		unitTypeID = int64(req.TypeID)
	}
	if unitTypeID == 0 {
		_ = h.DB.Get(&unitTypeID, `SELECT TOP 1 UnitTypeId FROM dbo.UnitType WHERE IsActive = 1 ORDER BY UnitTypeId ASC`)
	}

	floor := int(req.Floor)
	if floor <= 0 {
		floor = int(req.FloorNumber)
	}
	if floor <= 0 {
		floor = 1
	}

	capacity := int(req.Capacity)
	if capacity <= 0 {
		capacity = 1
	}

	baseRent := float64(req.BaseRent)
	if baseRent == 0 {
		baseRent = float64(req.BasePrice)
	}
	if baseRent == 0 {
		baseRent = float64(req.Price)
	}

	if req.Status == "" {
		req.Status = "AVAILABLE"
	}

	if unitTypeID == 0 || unitCode == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tipe unit dan kode unit wajib diisi")
	}

	// Validasi hierarki: jika buildingId diisi, pastikan gedung milik propertyId yang sama
	if req.BuildingID.Value != nil {
		if *req.BuildingID.Value == 0 {
			req.BuildingID.Value = nil
		} else {
			var validBuilding int
			_ = h.DB.Get(&validBuilding, `
				SELECT COUNT(1) FROM dbo.Building
				WHERE BuildingId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
			`, *req.BuildingID.Value, propertyID, tenantID)
			if validBuilding == 0 {
				return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Gedung yang dipilih tidak termasuk dalam properti ini")
			}
		}
	}

	var newID int64
	err = h.DB.Get(&newID, `
		INSERT INTO dbo.Unit (TenantId, PropertyId, BuildingId, UnitTypeId, UnitCode, Floor, Capacity, BaseRent, Status, IsDeleted, CreatedBy)
		OUTPUT INSERTED.UnitId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, 0, @p10)
	`, tenantID, propertyID, req.BuildingID.Value, unitTypeID, unitCode, floor, capacity, baseRent, req.Status, userID)
	if err != nil {
		log.Println("SQL ERROR Unit.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat unit (kode unit mungkin sudah dipakai atau tipe unit tidak valid)")
	}

	var unitTypeName string
	_ = h.DB.Get(&unitTypeName, `SELECT UnitTypeName FROM dbo.UnitType WHERE UnitTypeId = @p1`, unitTypeID)
	var buildingName *string
	if req.BuildingID.Value != nil && *req.BuildingID.Value > 0 {
		var bName string
		if err := h.DB.Get(&bName, `SELECT BuildingName FROM dbo.Building WHERE BuildingId = @p1`, *req.BuildingID.Value); err == nil {
			buildingName = &bName
		}
	}

	return models.SendSuccess(c, fiber.StatusCreated, "Unit berhasil ditambahkan", fiber.Map{
		"id":           strconv.FormatInt(newID, 10),
		"propertyId":   strconv.FormatInt(propertyID, 10),
		"buildingId":   formatIDPtr(req.BuildingID.Value),
		"buildingName": buildingName,
		"unitTypeId":   strconv.FormatInt(unitTypeID, 10),
		"unitTypeName": unitTypeName,
		"unitCode":     unitCode,
		"unitName":     unitCode,
		"floor":        floor,
		"floorNumber":  floor,
		"capacity":     capacity,
		"baseRent":     baseRent,
		"basePrice":    baseRent,
		"status":       req.Status,
		"isDeleted":    false,
	}, nil)
}

func (h *UnitHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID unit tidak valid")
	}

	var existing struct {
		PropertyID int64   `db:"PropertyId"`
		BuildingID *int64  `db:"BuildingId"`
		UnitTypeID int64   `db:"UnitTypeId"`
		UnitCode   string  `db:"UnitCode"`
		Floor      int     `db:"Floor"`
		Capacity   int     `db:"Capacity"`
		BaseRent   float64 `db:"BaseRent"`
		Status     string  `db:"Status"`
	}
	if err := h.DB.Get(&existing, `
		SELECT PropertyId, BuildingId, UnitTypeId, UnitCode, Floor, Capacity, BaseRent, Status
		FROM dbo.Unit WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}

	var rawMap map[string]any
	_ = c.Bind().Body(&rawMap)

	var req UnitRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	unitCode := strings.TrimSpace(req.UnitCode)
	if unitCode == "" {
		unitCode = strings.TrimSpace(req.Code)
	}
	if unitCode == "" {
		unitCode = strings.TrimSpace(req.UnitName)
	}
	if unitCode == "" {
		unitCode = strings.TrimSpace(req.Name)
	}
	if unitCode == "" {
		unitCode = existing.UnitCode
	}

	unitTypeID := int64(req.UnitTypeID)
	if unitTypeID == 0 {
		unitTypeID = int64(req.TypeID)
	}
	if unitTypeID == 0 {
		unitTypeID = existing.UnitTypeID
	}

	floor := int(req.Floor)
	if floor <= 0 {
		floor = int(req.FloorNumber)
	}
	if floor <= 0 {
		floor = existing.Floor
	}

	capacity := int(req.Capacity)
	if capacity <= 0 {
		capacity = existing.Capacity
	}

	baseRent := float64(req.BaseRent)
	if baseRent == 0 {
		baseRent = float64(req.BasePrice)
	}
	if baseRent == 0 {
		baseRent = float64(req.Price)
	}
	if baseRent == 0 {
		baseRent = existing.BaseRent
	}

	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = existing.Status
	}

	buildingID := existing.BuildingID
	if _, hasBuildingKey := rawMap["buildingId"]; hasBuildingKey {
		buildingID = req.BuildingID.Value
	}

	if buildingID != nil {
		if *buildingID == 0 {
			buildingID = nil
		} else {
			var validBuilding int
			_ = h.DB.Get(&validBuilding, `
				SELECT COUNT(1) FROM dbo.Building
				WHERE BuildingId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
			`, *buildingID, existing.PropertyID, tenantID)
			if validBuilding == 0 {
				return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Gedung yang dipilih tidak termasuk dalam properti unit ini")
			}
		}
	}

	_, err = h.DB.Exec(`
		UPDATE dbo.Unit
		SET BuildingId = @p1, UnitTypeId = @p2, UnitCode = @p3, Floor = @p4,
		    Capacity = @p5, BaseRent = @p6, Status = @p7,
		    ModifiedDate = SYSDATETIME(), ModifiedBy = @p8
		WHERE UnitId = @p9 AND TenantId = @p10 AND IsDeleted = 0
	`, buildingID, unitTypeID, unitCode, floor, capacity, baseRent, status, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Unit.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui unit")
	}

	var updated UnitRow
	if err := h.DB.Get(&updated, `
		SELECT u.UnitId, u.PropertyId, u.BuildingId, b.BuildingName,
		       u.UnitTypeId, ut.UnitTypeName, u.UnitCode,
		       u.Floor, u.Capacity, u.BaseRent, u.Status,
		       tenantInfo.FullName AS CurrentTenantName, u.IsDeleted
		FROM dbo.Unit u
		INNER JOIN dbo.UnitType ut ON u.UnitTypeId = ut.UnitTypeId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		OUTER APPLY (
			SELECT TOP 1 cust.FullName
			FROM dbo.RentalContract rc
			INNER JOIN dbo.ContractCustomer cc ON rc.ContractId = cc.ContractId
			INNER JOIN dbo.Customer cust ON cc.CustomerId = cust.CustomerId
			WHERE rc.UnitId = u.UnitId AND rc.TenantId = u.TenantId AND rc.Status = 'ACTIVE'
			ORDER BY cc.IsPrimary DESC, rc.ContractId DESC
		) tenantInfo
		WHERE u.UnitId = @p1 AND u.TenantId = @p2
	`, id, tenantID); err == nil {
		updated.UnitName = updated.UnitCode
		updated.FloorNumber = updated.Floor
		updated.BasePrice = updated.BaseRent
		return models.SendSuccess(c, fiber.StatusOK, "Unit berhasil diperbarui", updated, nil)
	}

	return models.SendSuccess(c, fiber.StatusOK, "Unit berhasil diperbarui", fiber.Map{"id": strconv.FormatInt(id, 10)}, nil)
}

func (h *UnitHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID unit tidak valid")
	}

	var unitStatus string
	if err := h.DB.Get(&unitStatus, `SELECT Status FROM dbo.Unit WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 0`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}
	if unitStatus == "OCCUPIED" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "UNIT_OCCUPIED", "Unit berstatus OCCUPIED tidak dapat dihapus")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Unit
		SET IsDeleted = 1, Status = 'INACTIVE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3 AND IsDeleted = 0
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Unit.Delete:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus unit")
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Unit", &id, "SOFT_DELETE", fiber.Map{
		"isDeleted": false,
		"status":    unitStatus,
	}, fiber.Map{
		"isDeleted": true,
		"status":    "INACTIVE",
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Unit berhasil dipindahkan ke Tempat Sampah (Trash)", nil, nil)
}

func (h *UnitHandler) Restore(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID unit tidak valid")
	}

	var target struct {
		IsDeleted       bool  `db:"IsDeleted"`
		PropertyDeleted bool  `db:"PropertyDeleted"`
		BuildingDeleted *bool `db:"BuildingDeleted"`
	}
	if err := h.DB.Get(&target, `
		SELECT u.IsDeleted, p.IsDeleted AS PropertyDeleted, b.IsDeleted AS BuildingDeleted
		FROM dbo.Unit u
		INNER JOIN dbo.Property p ON u.PropertyId = p.PropertyId
		LEFT JOIN dbo.Building b ON u.BuildingId = b.BuildingId
		WHERE u.UnitId = @p1 AND u.TenantId = @p2
	`, id, tenantID); err != nil || !target.IsDeleted {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit di Tempat Sampah tidak ditemukan")
	}
	if target.PropertyDeleted {
		return models.SendError(c, fiber.StatusConflict, "PARENT_PROPERTY_DELETED", "Unit tidak dapat dipulihkan karena properti induknya masih berada di Tempat Sampah")
	}
	if target.BuildingDeleted != nil && *target.BuildingDeleted {
		return models.SendError(c, fiber.StatusConflict, "PARENT_BUILDING_DELETED", "Unit tidak dapat dipulihkan karena gedung induknya masih berada di Tempat Sampah. Pulihkan gedung terlebih dahulu.")
	}

	_, err = h.DB.Exec(`
		UPDATE dbo.Unit
		SET IsDeleted = 0, Status = 'AVAILABLE', ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE UnitId = @p2 AND TenantId = @p3 AND IsDeleted = 1
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Unit.Restore:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulihkan unit")
	}

	LogAudit(h.DB, tenantID, &userID, "Unit", &id, "RESTORE", fiber.Map{
		"isDeleted": true,
	}, fiber.Map{
		"isDeleted": false,
		"status":    "AVAILABLE",
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Unit berhasil dipulihkan dari Tempat Sampah", nil, nil)
}

func (h *UnitHandler) PermanentDelete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID unit tidak valid")
	}

	var unit struct {
		UnitCode  string `db:"UnitCode"`
		IsDeleted bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&unit, `
		SELECT UnitCode, IsDeleted
		FROM dbo.Unit
		WHERE UnitId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}
	if !unit.IsDeleted {
		return models.SendError(c, fiber.StatusConflict, "NOT_IN_TRASH", "Pindahkan unit ke Tempat Sampah terlebih dahulu sebelum menghapus permanen")
	}

	var refCount int
	_ = h.DB.Get(&refCount, `
		SELECT
			(SELECT COUNT(1) FROM dbo.RentalContract WHERE UnitId = @p1 AND TenantId = @p2) +
			(SELECT COUNT(1) FROM dbo.Facility WHERE UnitId = @p1 AND TenantId = @p2)
	`, id, tenantID)
	if refCount > 0 {
		return models.SendError(c, fiber.StatusConflict, "HAS_HISTORY", "Unit tidak dapat dihapus permanen karena memiliki riwayat kontrak atau masih terhubung dengan fasilitas.")
	}

	if _, err := h.DB.Exec(`
		DELETE FROM dbo.Unit
		WHERE UnitId = @p1 AND TenantId = @p2 AND IsDeleted = 1
	`, id, tenantID); err != nil {
		log.Println("SQL ERROR Unit.PermanentDelete:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Unit tidak dapat dihapus permanen karena masih direferensikan oleh data transaksi lain")
	}

	LogAudit(h.DB, tenantID, &userID, "Unit", &id, "HARD_DELETE", fiber.Map{
		"unitCode": unit.UnitCode,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Unit berhasil dihapus secara permanen", nil, nil)
}