package handlers

import (
	"log"
	"strconv"
	"strings"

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
}

type FacilityRequest struct {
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

	var items []FacilityRow
	err = h.DB.Select(&items, `
		SELECT f.FacilityId, f.PropertyId, f.UnitId, u.UnitCode,
		       f.FacilityTypeId, ft.FacilityTypeCode, ft.FacilityTypeName,
		       f.FacilityName, f.Description, f.Condition, f.IsActive
		FROM dbo.Facility f
		INNER JOIN dbo.FacilityType ft ON f.FacilityTypeId = ft.FacilityTypeId
		LEFT JOIN dbo.Unit u ON f.UnitId = u.UnitId
		WHERE f.PropertyId = @p1 AND f.TenantId = @p2 AND f.IsDeleted = 0
		ORDER BY f.FacilityId DESC
	`, propertyID, tenantID)
	if err != nil {
		log.Println("SQL ERROR Facility.ListByProperty:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar fasilitas")
	}
	if items == nil {
		items = []FacilityRow{}
	}
	for i := range items {
		items[i].Name = items[i].FacilityName
		if items[i].IsActive {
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

	var unitCode *string
	if req.UnitID.Value != nil && *req.UnitID.Value > 0 {
		var uCode string
		err := h.DB.Get(&uCode, `
			SELECT UnitCode FROM dbo.Unit
			WHERE UnitId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
		`, *req.UnitID.Value, propertyID, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak termasuk dalam properti ini")
		}
		unitCode = &uCode
	}

	var newID int64
	err = h.DB.Get(&newID, `
		INSERT INTO dbo.Facility (TenantId, PropertyId, UnitId, FacilityTypeId, FacilityName, Description, Condition, IsActive, IsDeleted, CreatedBy)
		OUTPUT INSERTED.FacilityId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, @p8, 0, @p9)
	`, tenantID, propertyID, req.UnitID.Value, facilityTypeID, facilityName, req.Description, req.Condition, isActive, userID)
	if err != nil {
		log.Println("SQL ERROR Facility.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membuat fasilitas (pastikan properti dan tipe fasilitas valid)")
	}

	var resolvedTypeCode string
	_ = h.DB.Get(&resolvedTypeCode, `SELECT FacilityTypeCode FROM dbo.FacilityType WHERE FacilityTypeId = @p1`, facilityTypeID)

	return models.SendSuccess(c, fiber.StatusCreated, "Fasilitas berhasil ditambahkan", fiber.Map{
		"id":               strconv.FormatInt(newID, 10),
		"propertyId":       strconv.FormatInt(propertyID, 10),
		"unitId":           formatIDPtr(req.UnitID.Value),
		"unitCode":         unitCode,
		"facilityTypeId":   strconv.FormatInt(facilityTypeID, 10),
		"facilityTypeCode": resolvedTypeCode,
		"facilityName":     facilityName,
		"name":             facilityName,
		"description":      req.Description,
		"condition":        req.Condition,
		"isActive":         isActive,
		"status":           "ACTIVE",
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

	return models.SendSuccess(c, fiber.StatusOK, "Fasilitas berhasil dihapus", nil, nil)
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

	var validUnitID *int64
	if req.UnitID.Value != nil && *req.UnitID.Value > 0 {
		var uCode string
		err := h.DB.Get(&uCode, `
			SELECT UnitCode FROM dbo.Unit
			WHERE UnitId = @p1 AND PropertyId = @p2 AND TenantId = @p3 AND IsDeleted = 0
		`, *req.UnitID.Value, propertyID, tenantID)
		if err != nil {
			return models.SendError(c, fiber.StatusUnprocessableEntity, "HIERARCHY_MISMATCH", "Unit yang dipilih tidak termasuk dalam properti ini")
		}
		validUnitID = req.UnitID.Value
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
			    UnitId = @p6,
			    ModifiedDate = SYSDATETIME(),
			    ModifiedBy = @p7
			WHERE FacilityId = @p8 AND TenantId = @p9 AND IsDeleted = 0
		`, facilityName, condition, req.Description, req.IsActive, facilityTypeID, validUnitID, userID, id, tenantID)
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
			    UnitId = COALESCE(@p6, UnitId),
			    ModifiedDate = SYSDATETIME(),
			    ModifiedBy = @p7
			WHERE FacilityId = @p8 AND TenantId = @p9 AND IsDeleted = 0
		`, facilityName, condition, req.Description, req.IsActive, facilityTypeID, validUnitID, userID, id, tenantID)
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
		"unitId":         formatIDPtr(validUnitID),
		"facilityTypeId": strconv.FormatInt(facilityTypeID, 10),
	}, nil)
}