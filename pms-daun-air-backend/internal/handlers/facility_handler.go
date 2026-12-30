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

type FacilityHandler struct {
	DB *sqlx.DB
}

type FacilityRow struct {
	FacilityID       StringID  `db:"FacilityId" json:"id"`
	PropertyID       StringID  `db:"PropertyId" json:"propertyId"`
	BuildingID       *StringID `db:"BuildingId" json:"buildingId"`
	BuildingName     *string   `db:"BuildingName" json:"buildingName,omitempty"`
	UnitID           *StringID `db:"UnitId" json:"unitId"`
	UnitCode         *string   `db:"UnitCode" json:"unitCode"`
	FacilityTypeID   StringID  `db:"FacilityTypeId" json:"facilityTypeId"`
	FacilityTypeCode string    `db:"FacilityTypeCode" json:"facilityTypeCode"`
	FacilityTypeName string    `db:"FacilityTypeName" json:"facilityTypeName"`
	FacilityName     string    `db:"FacilityName" json:"facilityName"`
	Name             string    `db:"-" json:"name"`
	Description      *string   `db:"Description" json:"description,omitempty"`
	Condition        string    `db:"Condition" json:"condition"`
	IsActive         bool      `db:"IsActive" json:"isActive"`
	Status           string    `db:"-" json:"status"`
	IsDeleted        bool      `db:"IsDeleted" json:"isDeleted"`
}

type FacilityRequest struct {
	BuildingID       NullableFlexInt64 `json:"buildingId"`
	UnitID           NullableFlexInt64 `json:"unitId"`
	FacilityTypeID   FlexInt64         `json:"facilityTypeId"`
	TypeID           FlexInt64         `json:"typeId"`
	FacilityTypeCode string            `json:"facilityTypeCode"`
	FacilityName     string            `json:"facilityName"`
	Name             string            `json:"name"`
	Description      *string           `json:"description"`
	Condition        string            `json:"condition"`
	IsActive         *bool             `json:"isActive"`
}

func (h *FacilityHandler) ListByProperty(c fiber.Ctx) error {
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
			return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN_PROPERTY", "Anda hanya dapat mengakses fasilitas pada properti yang ditugaskan")
		}
		propertyID = assignedID
	}

	var buildingID int64
	if q := strings.TrimSpace(c.Query("buildingId")); q != "" {
		buildingID, _ = strconv.ParseInt(q, 10, 64)
	}

	var items []FacilityRow
	err = h.DB.Select(&items, `
		SELECT f.FacilityId, f.PropertyId,
		       COALESCE(f.BuildingId, u.BuildingId) AS BuildingId,
		       b.BuildingName,
		       f.UnitId, u.UnitCode,
		       f.FacilityTypeId, ft.FacilityTypeCode, ft.FacilityTypeName,
		       f.FacilityName, f.Description, f.Condition, f.IsActive, f.IsDeleted
		FROM dbo.Facility f
		INNER JOIN dbo.FacilityType ft ON f.FacilityTypeId = ft.FacilityTypeId
		LEFT JOIN dbo.Unit u ON f.UnitId = u.UnitId
		LEFT JOIN dbo.Building b ON COALESCE(f.BuildingId, u.BuildingId) = b.BuildingId
		WHERE f.PropertyId = @p1 AND f.TenantId = @p2 AND f.IsDeleted = @p3
		  AND (@p4 = 0 OR COALESCE(f.BuildingId, u.BuildingId) = @p4)
		ORDER BY f.FacilityId DESC
	`, propertyID, tenantID, deletedFlag, buildingID)
	if err != nil {
		log.Println("SQL ERROR Facility.ListByProperty:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar fasilitas")
	}
	if items == nil {
		items = []FacilityRow{}
	}
	for i := range items {
		items[i].Name = items[i].FacilityName
		if items[i].IsActive && !items[i].IsDeleted {
			items[i].Status = "ACTIVE"
		} else {
			items[i].Status = "INACTIVE"
		}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar fasilitas berhasil dimuat", items, nil)
}

func (h *FacilityHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	propertyID, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var req FacilityRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	facilityName := strings.TrimSpace(req.FacilityName)
	if facilityName == "" {
		facilityName = strings.TrimSpace(req.Name)
	}

	facilityTypeID := int64(req.FacilityTypeID)
	if facilityTypeID == 0 {
		facilityTypeID = int64(req.TypeID)
	}
	typeCode := strings.TrimSpace(strings.ToUpper(req.FacilityTypeCode))
	if facilityTypeID == 0 && typeCode != "" {
		_ = h.DB.Get(&facilityTypeID, `
			SELECT TOP 1 FacilityTypeId FROM dbo.FacilityType
			WHERE FacilityTypeCode = @p1 OR FacilityTypeName LIKE @p2
			ORDER BY FacilityTypeId ASC
		`, typeCode, "%"+typeCode+"%")
		if facilityTypeID == 0 {
			mappedCode := ""
			switch typeCode {
			case "HVAC":
				mappedCode = "COOLING"
			case "PLUMBING":
				mappedCode = "SANITATION"
			}
			if mappedCode != "" {
				_ = h.DB.Get(&facilityTypeID, `SELECT TOP 1 FacilityTypeId FROM dbo.FacilityType WHERE FacilityTypeCode = @p1`, mappedCode)
			}
		}
	}
	if facilityTypeID == 0 {
		_ = h.DB.Get(&facilityTypeID, `SELECT TOP 1 FacilityTypeId FROM dbo.FacilityType WHERE IsActive = 1 ORDER BY FacilityTypeId ASC`)
	}

	req.Condition = strings.TrimSpace(strings.ToUpper(req.Condition))
	if req.Condition == "" {
		req.Condition = "GOOD"
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	if facilityTypeID == 0 || facilityName == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Tipe fasilitas dan nama fasilitas wajib diisi")
	}

	var validBuildingID *int64
	var buildingName *string
	if req.BuildingID.Value != nil && *req.BuildingID.Value > 0 {
		var bName string
		err := h.DB.Get(&bName, `
			SELECT BuildingName FROM dbo.Building
			WHERE BuildingId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
		`, *req.BuildingID.Value, propertyID, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Gedung yang dipilih tidak termasuk dalam properti ini")
		}
		bID := *req.BuildingID.Value
		validBuildingID = &bID
		buildingName = &bName
	}

	var validUnitID *int64
	var unitCode *string
	if req.UnitID.Value != nil && *req.UnitID.Value > 0 {
		var unitInfo struct {
			UnitCode   string `db:"UnitCode"`
			BuildingID *int64 `db:"BuildingId"`
		}
		err := h.DB.Get(&unitInfo, `
			SELECT UnitCode, BuildingId FROM dbo.Unit
			WHERE UnitId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
		`, *req.UnitID.Value, propertyID, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak termasuk dalam properti ini")
		}
		if validBuildingID != nil && unitInfo.BuildingID != nil && *unitInfo.BuildingID != *validBuildingID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak berada pada gedung tersebut")
		}
		if validBuildingID == nil && unitInfo.BuildingID != nil {
			bID := *unitInfo.BuildingID
			validBuildingID = &bID
		}
		uID := *req.UnitID.Value
		validUnitID = &uID
		uCode := unitInfo.UnitCode
		unitCode = &uCode
	}

	if validBuildingID != nil && buildingName == nil {
		var bName string
		if err := h.DB.Get(&bName, `SELECT BuildingName FROM dbo.Building WHERE BuildingId = @p1`, *validBuildingID); err == nil {
			buildingName = &bName
		}
	}

	var newID int64
	err = h.DB.Get(&newID, `
		INSERT INTO dbo.Facility (
			TenantId, PropertyId, BuildingId, UnitId, FacilityTypeId,
			FacilityName, Description, Condition, IsActive, IsDeleted, CreatedBy
		)
		OUTPUT INSERTED.FacilityId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, @p9, 0, @p10)
	`, tenantID, propertyID, validBuildingID, validUnitID, facilityTypeID, facilityName, req.Description, req.Condition, isActive, userID)
	if err != nil {
		log.Println("SQL ERROR Facility.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat fasilitas (pastikan properti dan tipe fasilitas valid)")
	}

	var resolvedTypeCode string
	_ = h.DB.Get(&resolvedTypeCode, `SELECT FacilityTypeCode FROM dbo.FacilityType WHERE FacilityTypeId = @p1`, facilityTypeID)

	return models.SendSuccess(c, fiber.StatusCreated, "Fasilitas berhasil ditambahkan", fiber.Map{
		"id":               strconv.FormatInt(newID, 10),
		"propertyId":       strconv.FormatInt(propertyID, 10),
		"buildingId":       formatIDPtr(validBuildingID),
		"buildingName":     buildingName,
		"unitId":           formatIDPtr(validUnitID),
		"unitCode":         unitCode,
		"facilityTypeId":   strconv.FormatInt(facilityTypeID, 10),
		"facilityTypeCode": resolvedTypeCode,
		"facilityName":     facilityName,
		"name":             facilityName,
		"description":      req.Description,
		"condition":        req.Condition,
		"isActive":         isActive,
		"status":           "ACTIVE",
		"isDeleted":        false,
	}, nil)
}

func (h *FacilityHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID fasilitas tidak valid")
	}

	res, err := h.DB.Exec(`
		UPDATE dbo.Facility
		SET IsDeleted = 1, IsActive = 0, ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE FacilityId = @p2 AND TenantId = @p3 AND IsDeleted = 0
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Facility.Delete:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal menghapus fasilitas")
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Fasilitas tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Facility", &id, "SOFT_DELETE", fiber.Map{
		"isDeleted": false,
	}, fiber.Map{
		"isDeleted": true,
		"isActive":  false,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Fasilitas berhasil dipindahkan ke Tempat Sampah (Trash)", nil, nil)
}

func (h *FacilityHandler) Restore(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID fasilitas tidak valid")
	}

	var target struct {
		IsDeleted       bool  `db:"IsDeleted"`
		PropertyDeleted bool  `db:"PropertyDeleted"`
		BuildingDeleted *bool `db:"BuildingDeleted"`
		UnitDeleted     *bool `db:"UnitDeleted"`
	}
	if err := h.DB.Get(&target, `
		SELECT f.IsDeleted,
		       p.IsDeleted AS PropertyDeleted,
		       b.IsDeleted AS BuildingDeleted,
		       u.IsDeleted AS UnitDeleted
		FROM dbo.Facility f
		INNER JOIN dbo.Property p ON f.PropertyId = p.PropertyId
		LEFT JOIN dbo.Unit u ON f.UnitId = u.UnitId
		LEFT JOIN dbo.Building b ON COALESCE(f.BuildingId, u.BuildingId) = b.BuildingId
		WHERE f.FacilityId = @p1 AND f.TenantId = @p2
	`, id, tenantID); err != nil || !target.IsDeleted {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Fasilitas di Tempat Sampah tidak ditemukan")
	}
	if target.PropertyDeleted {
		return models.SendError(c, fiber.StatusConflict, "PARENT_PROPERTY_DELETED", "Fasilitas tidak dapat dipulihkan karena properti induknya masih berada di Tempat Sampah")
	}
	if target.BuildingDeleted != nil && *target.BuildingDeleted {
		return models.SendError(c, fiber.StatusConflict, "PARENT_BUILDING_DELETED", "Fasilitas tidak dapat dipulihkan karena gedung induknya masih berada di Tempat Sampah")
	}
	if target.UnitDeleted != nil && *target.UnitDeleted {
		return models.SendError(c, fiber.StatusConflict, "PARENT_UNIT_DELETED", "Fasilitas tidak dapat dipulihkan karena unit induknya masih berada di Tempat Sampah")
	}

	_, err = h.DB.Exec(`
		UPDATE dbo.Facility
		SET IsDeleted = 0, IsActive = 1, ModifiedDate = SYSDATETIME(), ModifiedBy = @p1
		WHERE FacilityId = @p2 AND TenantId = @p3 AND IsDeleted = 1
	`, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Facility.Restore:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memulihkan fasilitas")
	}

	LogAudit(h.DB, tenantID, &userID, "Facility", &id, "RESTORE", fiber.Map{
		"isDeleted": true,
	}, fiber.Map{
		"isDeleted": false,
		"isActive":  true,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Fasilitas berhasil dipulihkan dari Tempat Sampah", nil, nil)
}

func (h *FacilityHandler) PermanentDelete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID fasilitas tidak valid")
	}

	var fac struct {
		FacilityName string `db:"FacilityName"`
		IsDeleted    bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&fac, `
		SELECT FacilityName, IsDeleted
		FROM dbo.Facility
		WHERE FacilityId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Fasilitas tidak ditemukan")
	}
	if !fac.IsDeleted {
		return models.SendError(c, fiber.StatusConflict, "NOT_IN_TRASH", "Pindahkan fasilitas ke Tempat Sampah terlebih dahulu sebelum menghapus permanen")
	}

	var refCount int
	_ = h.DB.Get(&refCount, `
		SELECT COUNT(1) FROM dbo.MaintenanceRequest
		WHERE FacilityId = @p1 AND TenantId = @p2
	`, id, tenantID)
	if refCount > 0 {
		return models.SendError(c, fiber.StatusConflict, "HAS_HISTORY", "Fasilitas tidak dapat dihapus permanen karena memiliki riwayat tiket pemeliharaan (Maintenance).")
	}

	if _, err := h.DB.Exec(`
		DELETE FROM dbo.Facility
		WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 1
	`, id, tenantID); err != nil {
		log.Println("SQL ERROR Facility.PermanentDelete:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Fasilitas tidak dapat dihapus permanen karena masih direferensikan oleh data lain")
	}

	LogAudit(h.DB, tenantID, &userID, "Facility", &id, "HARD_DELETE", fiber.Map{
		"facilityName": fac.FacilityName,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Fasilitas berhasil dihapus secara permanen", nil, nil)
}

func (h *FacilityHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID fasilitas tidak valid")
	}

	var req FacilityRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	var propertyID int64
	err = h.DB.Get(&propertyID, `
		SELECT PropertyId FROM dbo.Facility
		WHERE FacilityId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, id, tenantID)
	if err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Fasilitas tidak ditemukan")
	}

	facilityName := strings.TrimSpace(req.FacilityName)
	if facilityName == "" {
		facilityName = strings.TrimSpace(req.Name)
	}
	condition := strings.TrimSpace(strings.ToUpper(req.Condition))

	facilityTypeID := int64(req.FacilityTypeID)
	if facilityTypeID == 0 {
		facilityTypeID = int64(req.TypeID)
	}
	typeCode := strings.TrimSpace(strings.ToUpper(req.FacilityTypeCode))
	if facilityTypeID == 0 && typeCode != "" {
		_ = h.DB.Get(&facilityTypeID, `
			SELECT TOP 1 FacilityTypeId FROM dbo.FacilityType
			WHERE FacilityTypeCode = @p1 OR FacilityTypeName LIKE @p2
			ORDER BY FacilityTypeId ASC
		`, typeCode, "%"+typeCode+"%")
		if facilityTypeID == 0 {
			mappedCode := ""
			switch typeCode {
			case "HVAC":
				mappedCode = "COOLING"
			case "PLUMBING":
				mappedCode = "SANITATION"
			}
			if mappedCode != "" {
				_ = h.DB.Get(&facilityTypeID, `SELECT TOP 1 FacilityTypeId FROM dbo.FacilityType WHERE FacilityTypeCode = @p1`, mappedCode)
			}
		}
	}

	var validBuildingID *int64
	if req.BuildingID.Value != nil && *req.BuildingID.Value > 0 {
		var exists int
		err := h.DB.Get(&exists, `
			SELECT COUNT(1) FROM dbo.Building
			WHERE BuildingId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
		`, *req.BuildingID.Value, propertyID, tenantID)
		if err != nil || exists == 0 {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Gedung yang dipilih tidak termasuk dalam properti ini")
		}
		bID := *req.BuildingID.Value
		validBuildingID = &bID
	}

	var validUnitID *int64
	if req.UnitID.Value != nil && *req.UnitID.Value > 0 {
		var unitInfo struct {
			BuildingID *int64 `db:"BuildingId"`
		}
		err := h.DB.Get(&unitInfo, `
			SELECT BuildingId FROM dbo.Unit
			WHERE UnitId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
		`, *req.UnitID.Value, propertyID, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak termasuk dalam properti ini")
		}
		if validBuildingID != nil && unitInfo.BuildingID != nil && *unitInfo.BuildingID != *validBuildingID {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak berada pada gedung tersebut")
		}
		if validBuildingID == nil && unitInfo.BuildingID != nil {
			bID := *unitInfo.BuildingID
			validBuildingID = &bID
		}
		uID := *req.UnitID.Value
		validUnitID = &uID
	}

	var rowsAffected int64
	if c.Method() == fiber.MethodPut {
		res, execErr := h.DB.Exec(`
			UPDATE dbo.Facility
			SET FacilityName = COALESCE(NULLIF(@p1, ''), FacilityName),
			    Condition = COALESCE(NULLIF(@p2, ''), Condition),
			    Description = NULLIF(@p3, ''),
			    IsActive = COALESCE(@p4, IsActive),
			    FacilityTypeId = COALESCE(NULLIF(@p5, 0), FacilityTypeId),
			    BuildingId = @p6,
			    UnitId = @p7,
			    ModifiedDate = SYSDATETIME(),
			    ModifiedBy = @p8
			WHERE FacilityId = @p9 AND TenantId = @p10 AND IsDeleted = 0
		`, facilityName, condition, req.Description, req.IsActive, facilityTypeID, validBuildingID, validUnitID, userID, id, tenantID)
		if execErr != nil {
			log.Println("SQL ERROR Facility.Update (PUT):", execErr)
			return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui fasilitas")
		}
		rowsAffected, _ = res.RowsAffected()
	} else {
		res, execErr := h.DB.Exec(`
			UPDATE dbo.Facility
			SET FacilityName = COALESCE(NULLIF(@p1, ''), FacilityName),
			    Condition = COALESCE(NULLIF(@p2, ''), Condition),
			    Description = COALESCE(@p3, Description),
			    IsActive = COALESCE(@p4, IsActive),
			    FacilityTypeId = COALESCE(NULLIF(@p5, 0), FacilityTypeId),
			    BuildingId = COALESCE(@p6, BuildingId),
			    UnitId = COALESCE(@p7, UnitId),
			    ModifiedDate = SYSDATETIME(),
			    ModifiedBy = @p8
			WHERE FacilityId = @p9 AND TenantId = @p10 AND IsDeleted = 0
		`, facilityName, condition, req.Description, req.IsActive, facilityTypeID, validBuildingID, validUnitID, userID, id, tenantID)
		if execErr != nil {
			log.Println("SQL ERROR Facility.Update (PATCH):", execErr)
			return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui kondisi fasilitas")
		}
		rowsAffected, _ = res.RowsAffected()
	}

	if rowsAffected == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Fasilitas tidak ditemukan")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Fasilitas berhasil diperbarui", fiber.Map{
		"id":             strconv.FormatInt(id, 10),
		"name":           facilityName,
		"condition":      condition,
		"buildingId":     formatIDPtr(validBuildingID),
		"unitId":         formatIDPtr(validUnitID),
		"facilityTypeId": strconv.FormatInt(facilityTypeID, 10),
	}, nil)
}