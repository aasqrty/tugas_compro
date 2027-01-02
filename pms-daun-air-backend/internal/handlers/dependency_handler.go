package handlers

import (
	"fmt"
	"log"
	"strconv"
	"strings"

	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type DependencyHandler struct {
	DB *sqlx.DB
}

type DependencyItem struct {
	ID           string `json:"id"`
	Code         string `json:"code"`
	Name         string `json:"name"`
	Status       string `json:"status"`
	IsDeleted    bool   `json:"isDeleted"`
	EntityType   string `json:"entityType"` // BUILDING | UNIT | FACILITY | EXPENSE | STAFF | CONTRACT | COMPLAINT | MAINTENANCE | STAFF_REQUEST
	ActionType   string `json:"actionType"` // DELETE_PERMANENT | SOFT_THEN_DELETE | DELETE_DIRECT | NONE
	CanAction    bool   `json:"canAction"`
	BlockReason  string `json:"blockReason,omitempty"`
	NavigatePath string `json:"navigatePath,omitempty"`
}

type DependencyGroup struct {
	Key   string           `json:"key"`
	Label string           `json:"label"`
	Items []DependencyItem `json:"items"`
}

type DependencyResponse struct {
	EntityType         string            `json:"entityType"`
	EntityID           string            `json:"entityId"`
	EntityName         string            `json:"entityName"`
	CanPermanentDelete bool              `json:"canPermanentDelete"`
	TotalBlockingCount int               `json:"totalBlockingCount"`
	Groups             []DependencyGroup `json:"groups"`
}

func isDeletableTicketStatus(status string) bool {
	upper := strings.ToUpper(strings.TrimSpace(status))
	return upper == "RESOLVED" || upper == "CLOSED" || upper == "CANCELLED"
}

// GET /api/v1/properties/:id/dependencies
func (h *DependencyHandler) GetPropertyDependencies(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID properti tidak valid")
	}

	var prop struct {
		PropertyName string `db:"PropertyName"`
		IsDeleted    bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&prop, `
		SELECT PropertyName, IsDeleted FROM dbo.Property
		WHERE PropertyId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Properti tidak ditemukan")
	}

	var groups []DependencyGroup
	hardBlockers := 0

	// 1. Gedung (Buildings)
	var buildings []struct {
		BuildingID   int64  `db:"BuildingId"`
		BuildingCode string `db:"BuildingCode"`
		BuildingName string `db:"BuildingName"`
		IsDeleted    bool   `db:"IsDeleted"`
		ChildCount   int    `db:"ChildCount"`
	}
	if err := h.DB.Select(&buildings, `
		SELECT b.BuildingId, b.BuildingCode, b.BuildingName, b.IsDeleted,
		       (SELECT COUNT(1) FROM dbo.Unit u WHERE u.BuildingId = b.BuildingId AND u.TenantId = @p2) +
		       (SELECT COUNT(1) FROM dbo.Facility f WHERE f.BuildingId = b.BuildingId AND f.TenantId = @p2) AS ChildCount
		FROM dbo.Building b
		WHERE b.PropertyId = @p1 AND b.TenantId = @p2
		ORDER BY b.BuildingId ASC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies buildings:", err)
	}
	if len(buildings) > 0 {
		items := make([]DependencyItem, 0, len(buildings))
		for _, b := range buildings {
			hardBlockers++
			status := "ACTIVE"
			actionType := "SOFT_THEN_DELETE"
			if b.IsDeleted {
				status = "TRASH"
				actionType = "DELETE_PERMANENT"
			}
			canAction := b.ChildCount == 0
			reason := ""
			if !canAction {
				reason = fmt.Sprintf("Masih memiliki %d unit/fasilitas di dalamnya. Hapus unit/fasilitas terlebih dahulu.", b.ChildCount)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(b.BuildingID, 10),
				Code:         b.BuildingCode,
				Name:         b.BuildingName,
				Status:       status,
				IsDeleted:    b.IsDeleted,
				EntityType:   "BUILDING",
				ActionType:   actionType,
				CanAction:    canAction,
				BlockReason:  reason,
				NavigatePath: "/buildings",
			})
		}
		groups = append(groups, DependencyGroup{Key: "buildings", Label: "Gedung Terkait", Items: items})
	}

	// 2. Unit / Kamar
	var units []struct {
		UnitID    int64  `db:"UnitId"`
		UnitCode  string `db:"UnitCode"`
		Status    string `db:"Status"`
		IsDeleted bool   `db:"IsDeleted"`
		FacCount  int    `db:"FacCount"`
		HistCount int    `db:"HistCount"`
	}
	if err := h.DB.Select(&units, `
		SELECT u.UnitId, u.UnitCode, u.Status, u.IsDeleted,
		       (SELECT COUNT(1) FROM dbo.Facility f WHERE f.UnitId = u.UnitId AND f.TenantId = @p2) AS FacCount,
		       (SELECT COUNT(1) FROM dbo.RentalContract rc WHERE rc.UnitId = u.UnitId AND rc.TenantId = @p2) +
		       (SELECT COUNT(1) FROM dbo.MaintenanceRequest m WHERE m.UnitId = u.UnitId AND m.TenantId = @p2) AS HistCount
		FROM dbo.Unit u
		WHERE u.PropertyId = @p1 AND u.TenantId = @p2
		ORDER BY u.UnitId ASC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies units:", err)
	}
	if len(units) > 0 {
		items := make([]DependencyItem, 0, len(units))
		for _, u := range units {
			hardBlockers++
			actionType := "SOFT_THEN_DELETE"
			if u.IsDeleted {
				actionType = "DELETE_PERMANENT"
			}
			canAction := true
			reason := ""
			if u.Status == "OCCUPIED" {
				canAction = false
				reason = "Kamar sedang dihuni (OCCUPIED)."
			} else if u.FacCount > 0 {
				canAction = false
				reason = fmt.Sprintf("Hapus %d fasilitas di kamar ini terlebih dahulu.", u.FacCount)
			} else if u.HistCount > 0 {
				canAction = false
				reason = "Kamar memiliki riwayat kontrak atau pemeliharaan."
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(u.UnitID, 10),
				Code:         u.UnitCode,
				Name:         "Unit " + u.UnitCode,
				Status:       u.Status,
				IsDeleted:    u.IsDeleted,
				EntityType:   "UNIT",
				ActionType:   actionType,
				CanAction:    canAction,
				BlockReason:  reason,
				NavigatePath: "/units",
			})
		}
		groups = append(groups, DependencyGroup{Key: "units", Label: "Unit / Kamar Terkait", Items: items})
	}

	// 3. Fasilitas
	var facilities []struct {
		FacilityID   int64  `db:"FacilityId"`
		FacilityName string `db:"FacilityName"`
		IsDeleted    bool   `db:"IsDeleted"`
		MaintCount   int    `db:"MaintCount"`
	}
	if err := h.DB.Select(&facilities, `
		SELECT f.FacilityId, f.FacilityName, f.IsDeleted,
		       (SELECT COUNT(1) FROM dbo.MaintenanceRequest m WHERE m.FacilityId = f.FacilityId AND m.TenantId = @p2) AS MaintCount
		FROM dbo.Facility f
		WHERE f.PropertyId = @p1 AND f.TenantId = @p2
		ORDER BY f.FacilityId ASC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies facilities:", err)
	}
	if len(facilities) > 0 {
		items := make([]DependencyItem, 0, len(facilities))
		for _, f := range facilities {
			hardBlockers++
			status := "ACTIVE"
			actionType := "SOFT_THEN_DELETE"
			if f.IsDeleted {
				status = "TRASH"
				actionType = "DELETE_PERMANENT"
			}
			canAction := f.MaintCount == 0
			reason := ""
			if !canAction {
				reason = "Fasilitas masih terhubung dengan riwayat tiket pemeliharaan."
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(f.FacilityID, 10),
				Code:         fmt.Sprintf("FAC-%d", f.FacilityID),
				Name:         f.FacilityName,
				Status:       status,
				IsDeleted:    f.IsDeleted,
				EntityType:   "FACILITY",
				ActionType:   actionType,
				CanAction:    canAction,
				BlockReason:  reason,
				NavigatePath: "/facilities",
			})
		}
		groups = append(groups, DependencyGroup{Key: "facilities", Label: "Fasilitas Terkait", Items: items})
	}

	// 4. Pengeluaran (Expense) — bisa dihapus langsung oleh Admin via DELETE /expenses/:id
	var expenses []struct {
		ExpenseID   int64  `db:"ExpenseId"`
		Description string `db:"Description"`
	}
	if err := h.DB.Select(&expenses, `
		SELECT ExpenseId, COALESCE(Description, 'Pengeluaran') AS Description
		FROM dbo.Expense
		WHERE PropertyId = @p1 AND TenantId = @p2
		ORDER BY ExpenseId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies expenses:", err)
	}
	if len(expenses) > 0 {
		items := make([]DependencyItem, 0, len(expenses))
		for _, e := range expenses {
			hardBlockers++
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(e.ExpenseID, 10),
				Code:         fmt.Sprintf("EXP-%d", e.ExpenseID),
				Name:         e.Description,
				Status:       "RECORDED",
				EntityType:   "EXPENSE",
				ActionType:   "DELETE_DIRECT",
				CanAction:    true,
				NavigatePath: "/expenses",
			})
		}
		groups = append(groups, DependencyGroup{Key: "expenses", Label: "Catatan Pengeluaran (Menghalangi Hapus)", Items: items})
	}

	// 5. Kontrak Sewa
	var contracts []struct {
		ContractID      int64  `db:"ContractId"`
		ContractNumber  string `db:"ContractNumber"`
		Status          string `db:"Status"`
		ActiveStayCount int    `db:"ActiveStayCount"`
	}
	if err := h.DB.Select(&contracts, `
		SELECT rc.ContractId, COALESCE(rc.ContractNumber, '') AS ContractNumber, rc.Status,
		       (SELECT COUNT(1) FROM dbo.Stay s WHERE s.ContractId = rc.ContractId AND s.TenantId = @p2 AND s.CheckOutDate IS NULL AND s.Status = 'ACTIVE') AS ActiveStayCount
		FROM dbo.RentalContract rc
		WHERE rc.PropertyId = @p1 AND rc.TenantId = @p2
		ORDER BY rc.ContractId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies contracts:", err)
	}
	if len(contracts) > 0 {
		items := make([]DependencyItem, 0, len(contracts))
		for _, rc := range contracts {
			hardBlockers++
			canDelete := rc.Status != "ACTIVE" && rc.ActiveStayCount == 0
			actionType := "NONE"
			reason := "Kontrak masih aktif atau penghuni belum Check-Out. Akhiri (Terminate) kontrak terlebih dahulu."
			if canDelete {
				actionType = "DELETE_DIRECT"
				reason = ""
			}
			code := rc.ContractNumber
			if code == "" {
				code = fmt.Sprintf("CTR-%d", rc.ContractID)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(rc.ContractID, 10),
				Code:         code,
				Name:         fmt.Sprintf("Kontrak %s", code),
				Status:       rc.Status,
				EntityType:   "CONTRACT",
				ActionType:   actionType,
				CanAction:    canDelete,
				BlockReason:  reason,
				NavigatePath: "/contracts",
			})
		}
		groups = append(groups, DependencyGroup{Key: "contracts", Label: "Kontrak Sewa Terkait", Items: items})
	}

	// 6. Keluhan
	var complaints []struct {
		ComplaintID     int64  `db:"ComplaintId"`
		ComplaintNumber string `db:"ComplaintNumber"`
		Subject         string `db:"Subject"`
		Status          string `db:"Status"`
	}
	if err := h.DB.Select(&complaints, `
		SELECT ComplaintId, COALESCE(ComplaintNumber, '') AS ComplaintNumber,
		       COALESCE(Subject, 'Keluhan') AS Subject, Status
		FROM dbo.Complaint
		WHERE PropertyId = @p1 AND TenantId = @p2
		ORDER BY ComplaintId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies complaints:", err)
	}
	if len(complaints) > 0 {
		items := make([]DependencyItem, 0, len(complaints))
		for _, cp := range complaints {
			hardBlockers++
			canDelete := isDeletableTicketStatus(cp.Status)
			actionType := "NONE"
			reason := "Keluhan masih berstatus aktif. Selesaikan (RESOLVED) terlebih dahulu."
			if canDelete {
				actionType = "DELETE_DIRECT"
				reason = ""
			}
			code := cp.ComplaintNumber
			if code == "" {
				code = fmt.Sprintf("CMP-%d", cp.ComplaintID)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(cp.ComplaintID, 10),
				Code:         code,
				Name:         cp.Subject,
				Status:       cp.Status,
				EntityType:   "COMPLAINT",
				ActionType:   actionType,
				CanAction:    canDelete,
				BlockReason:  reason,
				NavigatePath: "/complaints",
			})
		}
		groups = append(groups, DependencyGroup{Key: "complaints", Label: "Riwayat Keluhan Terkait", Items: items})
	}

	// 7. Pemeliharaan
	var maints []struct {
		RequestID     int64  `db:"RequestId"`
		RequestNumber string `db:"RequestNumber"`
		Description   string `db:"Description"`
		Status        string `db:"Status"`
	}
	if err := h.DB.Select(&maints, `
		SELECT RequestId, COALESCE(RequestNumber, '') AS RequestNumber,
		       COALESCE(Description, 'Pemeliharaan') AS Description, Status
		FROM dbo.MaintenanceRequest
		WHERE PropertyId = @p1 AND TenantId = @p2
		ORDER BY RequestId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies maintenance:", err)
	}
	if len(maints) > 0 {
		items := make([]DependencyItem, 0, len(maints))
		for _, m := range maints {
			hardBlockers++
			canDelete := isDeletableTicketStatus(m.Status)
			actionType := "NONE"
			reason := "Tiket pemeliharaan masih berjalan. Selesaikan (RESOLVED) terlebih dahulu."
			if canDelete {
				actionType = "DELETE_DIRECT"
				reason = ""
			}
			code := m.RequestNumber
			if code == "" {
				code = fmt.Sprintf("MNT-%d", m.RequestID)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(m.RequestID, 10),
				Code:         code,
				Name:         m.Description,
				Status:       m.Status,
				EntityType:   "MAINTENANCE",
				ActionType:   actionType,
				CanAction:    canDelete,
				BlockReason:  reason,
				NavigatePath: "/maintenance",
			})
		}
		groups = append(groups, DependencyGroup{Key: "maintenance", Label: "Tiket Pemeliharaan Terkait", Items: items})
	}

	// 8. Pengajuan Staff — Admin dapat langsung menghapus via DELETE /staff-requests/:id
	var staffReqs []struct {
		RequestID int64  `db:"RequestId"`
		Summary   string `db:"Summary"`
		Status    string `db:"Status"`
	}
	if err := h.DB.Select(&staffReqs, `
		SELECT RequestId, COALESCE(Summary, 'Pengajuan Staff') AS Summary, Status
		FROM dbo.StaffRequest
		WHERE PropertyId = @p1 AND TenantId = @p2
		ORDER BY RequestId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies staff_requests:", err)
	}
	if len(staffReqs) > 0 {
		items := make([]DependencyItem, 0, len(staffReqs))
		for _, sr := range staffReqs {
			hardBlockers++
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(sr.RequestID, 10),
				Code:         fmt.Sprintf("REQ-%d", sr.RequestID),
				Name:         sr.Summary,
				Status:       sr.Status,
				EntityType:   "STAFF_REQUEST",
				ActionType:   "DELETE_DIRECT",
				CanAction:    true,
				NavigatePath: "/staff-requests",
			})
		}
		groups = append(groups, DependencyGroup{Key: "staff_requests", Label: "Riwayat Pengajuan Staff", Items: items})
	}

	// 9. Akun Staff Ditugaskan (Info — otomatis dilepas saat PermanentDelete Properti)
	var staffs []struct {
		UserID   int64  `db:"UserId"`
		Username string `db:"Username"`
		Email    string `db:"Email"`
		Status   string `db:"Status"`
	}
	if err := h.DB.Select(&staffs, `
		SELECT UserId, Username, Email, Status
		FROM dbo.[User]
		WHERE AssignedPropertyId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Property.Dependencies staff:", err)
	}
	if len(staffs) > 0 {
		items := make([]DependencyItem, 0, len(staffs))
		for _, s := range staffs {
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(s.UserID, 10),
				Code:         s.Username,
				Name:         s.Email,
				Status:       s.Status,
				EntityType:   "STAFF",
				ActionType:   "NONE",
				CanAction:    false,
				BlockReason:  "Penugasan staff akan otomatis dilepas (akun tidak dihapus) saat properti dihapus permanen.",
				NavigatePath: "/staff",
			})
		}
		groups = append(groups, DependencyGroup{Key: "staff", Label: "Staff Ditugaskan (Otomatis Dilepas)", Items: items})
	}

	if groups == nil {
		groups = []DependencyGroup{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Relasi properti berhasil dimuat", DependencyResponse{
		EntityType:         "PROPERTY",
		EntityID:           strconv.FormatInt(id, 10),
		EntityName:         prop.PropertyName,
		CanPermanentDelete: prop.IsDeleted && hardBlockers == 0,
		TotalBlockingCount: hardBlockers,
		Groups:             groups,
	}, nil)
}

// GET /api/v1/buildings/:id/dependencies
func (h *DependencyHandler) GetBuildingDependencies(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID gedung tidak valid")
	}

	var bld struct {
		BuildingName string `db:"BuildingName"`
		IsDeleted    bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&bld, `
		SELECT BuildingName, IsDeleted FROM dbo.Building
		WHERE BuildingId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Gedung tidak ditemukan")
	}

	var groups []DependencyGroup
	blockers := 0

	// 1. Unit di gedung ini
	var units []struct {
		UnitID    int64  `db:"UnitId"`
		UnitCode  string `db:"UnitCode"`
		Status    string `db:"Status"`
		IsDeleted bool   `db:"IsDeleted"`
		FacCount  int    `db:"FacCount"`
		HistCount int    `db:"HistCount"`
	}
	if err := h.DB.Select(&units, `
		SELECT u.UnitId, u.UnitCode, u.Status, u.IsDeleted,
		       (SELECT COUNT(1) FROM dbo.Facility f WHERE f.UnitId = u.UnitId AND f.TenantId = @p2) AS FacCount,
		       (SELECT COUNT(1) FROM dbo.RentalContract rc WHERE rc.UnitId = u.UnitId AND rc.TenantId = @p2) +
		       (SELECT COUNT(1) FROM dbo.MaintenanceRequest m WHERE m.UnitId = u.UnitId AND m.TenantId = @p2) AS HistCount
		FROM dbo.Unit u
		WHERE u.BuildingId = @p1 AND u.TenantId = @p2
		ORDER BY u.UnitId ASC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Building.Dependencies units:", err)
	}
	if len(units) > 0 {
		items := make([]DependencyItem, 0, len(units))
		for _, u := range units {
			blockers++
			actionType := "SOFT_THEN_DELETE"
			if u.IsDeleted {
				actionType = "DELETE_PERMANENT"
			}
			canAction := true
			reason := ""
			if u.Status == "OCCUPIED" {
				canAction = false
				reason = "Kamar sedang dihuni (OCCUPIED)."
			} else if u.FacCount > 0 {
				canAction = false
				reason = fmt.Sprintf("Hapus %d fasilitas di kamar ini terlebih dahulu.", u.FacCount)
			} else if u.HistCount > 0 {
				canAction = false
				reason = "Kamar memiliki riwayat kontrak atau pemeliharaan."
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(u.UnitID, 10),
				Code:         u.UnitCode,
				Name:         "Unit " + u.UnitCode,
				Status:       u.Status,
				IsDeleted:    u.IsDeleted,
				EntityType:   "UNIT",
				ActionType:   actionType,
				CanAction:    canAction,
				BlockReason:  reason,
				NavigatePath: "/units",
			})
		}
		groups = append(groups, DependencyGroup{Key: "units", Label: "Unit / Kamar di Gedung Ini", Items: items})
	}

	// 2. Fasilitas di gedung ini
	var facilities []struct {
		FacilityID   int64  `db:"FacilityId"`
		FacilityName string `db:"FacilityName"`
		IsDeleted    bool   `db:"IsDeleted"`
		MaintCount   int    `db:"MaintCount"`
	}
	if err := h.DB.Select(&facilities, `
		SELECT f.FacilityId, f.FacilityName, f.IsDeleted,
		       (SELECT COUNT(1) FROM dbo.MaintenanceRequest m WHERE m.FacilityId = f.FacilityId AND m.TenantId = @p2) AS MaintCount
		FROM dbo.Facility f
		WHERE f.BuildingId = @p1 AND f.TenantId = @p2
		ORDER BY f.FacilityId ASC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Building.Dependencies facilities:", err)
	}
	if len(facilities) > 0 {
		items := make([]DependencyItem, 0, len(facilities))
		for _, f := range facilities {
			blockers++
			status := "ACTIVE"
			actionType := "SOFT_THEN_DELETE"
			if f.IsDeleted {
				status = "TRASH"
				actionType = "DELETE_PERMANENT"
			}
			canAction := f.MaintCount == 0
			reason := ""
			if !canAction {
				reason = "Fasilitas masih terhubung dengan riwayat tiket pemeliharaan."
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(f.FacilityID, 10),
				Code:         fmt.Sprintf("FAC-%d", f.FacilityID),
				Name:         f.FacilityName,
				Status:       status,
				IsDeleted:    f.IsDeleted,
				EntityType:   "FACILITY",
				ActionType:   actionType,
				CanAction:    canAction,
				BlockReason:  reason,
				NavigatePath: "/facilities",
			})
		}
		groups = append(groups, DependencyGroup{Key: "facilities", Label: "Fasilitas di Gedung Ini", Items: items})
	}

	if groups == nil {
		groups = []DependencyGroup{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Relasi gedung berhasil dimuat", DependencyResponse{
		EntityType:         "BUILDING",
		EntityID:           strconv.FormatInt(id, 10),
		EntityName:         bld.BuildingName,
		CanPermanentDelete: bld.IsDeleted && blockers == 0,
		TotalBlockingCount: blockers,
		Groups:             groups,
	}, nil)
}

// GET /api/v1/units/:id/dependencies
func (h *DependencyHandler) GetUnitDependencies(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID unit tidak valid")
	}

	var unit struct {
		UnitCode  string `db:"UnitCode"`
		IsDeleted bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&unit, `
		SELECT UnitCode, IsDeleted FROM dbo.Unit
		WHERE UnitId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Unit tidak ditemukan")
	}

	var groups []DependencyGroup
	blockers := 0

	// 1. Fasilitas di unit ini
	var facilities []struct {
		FacilityID   int64  `db:"FacilityId"`
		FacilityName string `db:"FacilityName"`
		IsDeleted    bool   `db:"IsDeleted"`
		MaintCount   int    `db:"MaintCount"`
	}
	if err := h.DB.Select(&facilities, `
		SELECT f.FacilityId, f.FacilityName, f.IsDeleted,
		       (SELECT COUNT(1) FROM dbo.MaintenanceRequest m WHERE m.FacilityId = f.FacilityId AND m.TenantId = @p2) AS MaintCount
		FROM dbo.Facility f
		WHERE f.UnitId = @p1 AND f.TenantId = @p2
		ORDER BY f.FacilityId ASC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Unit.Dependencies facilities:", err)
	}
	if len(facilities) > 0 {
		items := make([]DependencyItem, 0, len(facilities))
		for _, f := range facilities {
			blockers++
			status := "ACTIVE"
			actionType := "SOFT_THEN_DELETE"
			if f.IsDeleted {
				status = "TRASH"
				actionType = "DELETE_PERMANENT"
			}
			canAction := f.MaintCount == 0
			reason := ""
			if !canAction {
				reason = "Fasilitas masih terhubung dengan riwayat tiket pemeliharaan."
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(f.FacilityID, 10),
				Code:         fmt.Sprintf("FAC-%d", f.FacilityID),
				Name:         f.FacilityName,
				Status:       status,
				IsDeleted:    f.IsDeleted,
				EntityType:   "FACILITY",
				ActionType:   actionType,
				CanAction:    canAction,
				BlockReason:  reason,
				NavigatePath: "/facilities",
			})
		}
		groups = append(groups, DependencyGroup{Key: "facilities", Label: "Fasilitas di Kamar Ini", Items: items})
	}

	// 2. Kontrak Sewa di unit ini
	var contracts []struct {
		ContractID      int64  `db:"ContractId"`
		ContractNumber  string `db:"ContractNumber"`
		Status          string `db:"Status"`
		ActiveStayCount int    `db:"ActiveStayCount"`
	}
	if err := h.DB.Select(&contracts, `
		SELECT rc.ContractId, COALESCE(rc.ContractNumber, '') AS ContractNumber, rc.Status,
		       (SELECT COUNT(1) FROM dbo.Stay s WHERE s.ContractId = rc.ContractId AND s.TenantId = @p2 AND s.CheckOutDate IS NULL AND s.Status = 'ACTIVE') AS ActiveStayCount
		FROM dbo.RentalContract rc
		WHERE rc.UnitId = @p1 AND rc.TenantId = @p2
		ORDER BY rc.ContractId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Unit.Dependencies contracts:", err)
	}
	if len(contracts) > 0 {
		items := make([]DependencyItem, 0, len(contracts))
		for _, rc := range contracts {
			blockers++
			canDelete := rc.Status != "ACTIVE" && rc.ActiveStayCount == 0
			actionType := "NONE"
			reason := "Kontrak masih aktif atau penghuni belum Check-Out. Akhiri (Terminate) kontrak terlebih dahulu."
			if canDelete {
				actionType = "DELETE_DIRECT"
				reason = ""
			}
			code := rc.ContractNumber
			if code == "" {
				code = fmt.Sprintf("CTR-%d", rc.ContractID)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(rc.ContractID, 10),
				Code:         code,
				Name:         fmt.Sprintf("Kontrak %s", code),
				Status:       rc.Status,
				EntityType:   "CONTRACT",
				ActionType:   actionType,
				CanAction:    canDelete,
				BlockReason:  reason,
				NavigatePath: "/contracts",
			})
		}
		groups = append(groups, DependencyGroup{Key: "contracts", Label: "Kontrak Sewa Terkait", Items: items})
	}

	// 3. Pemeliharaan di unit ini
	var maints []struct {
		RequestID     int64  `db:"RequestId"`
		RequestNumber string `db:"RequestNumber"`
		Description   string `db:"Description"`
		Status        string `db:"Status"`
	}
	if err := h.DB.Select(&maints, `
		SELECT RequestId, COALESCE(RequestNumber, '') AS RequestNumber,
		       COALESCE(Description, 'Pemeliharaan') AS Description, Status
		FROM dbo.MaintenanceRequest
		WHERE UnitId = @p1 AND TenantId = @p2
		ORDER BY RequestId DESC
	`, id, tenantID); err != nil {
		log.Println("SQL WARN Unit.Dependencies maintenance:", err)
	}
	if len(maints) > 0 {
		items := make([]DependencyItem, 0, len(maints))
		for _, m := range maints {
			blockers++
			canDelete := isDeletableTicketStatus(m.Status)
			actionType := "NONE"
			reason := "Tiket pemeliharaan masih berjalan. Selesaikan (RESOLVED) terlebih dahulu."
			if canDelete {
				actionType = "DELETE_DIRECT"
				reason = ""
			}
			code := m.RequestNumber
			if code == "" {
				code = fmt.Sprintf("MNT-%d", m.RequestID)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(m.RequestID, 10),
				Code:         code,
				Name:         m.Description,
				Status:       m.Status,
				EntityType:   "MAINTENANCE",
				ActionType:   actionType,
				CanAction:    canDelete,
				BlockReason:  reason,
				NavigatePath: "/maintenance",
			})
		}
		groups = append(groups, DependencyGroup{Key: "maintenance", Label: "Tiket Pemeliharaan Terkait", Items: items})
	}

	if groups == nil {
		groups = []DependencyGroup{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Relasi unit berhasil dimuat", DependencyResponse{
		EntityType:         "UNIT",
		EntityID:           strconv.FormatInt(id, 10),
		EntityName:         "Unit " + unit.UnitCode,
		CanPermanentDelete: unit.IsDeleted && blockers == 0,
		TotalBlockingCount: blockers,
		Groups:             groups,
	}, nil)
}

// GET /api/v1/facilities/:id/dependencies
func (h *DependencyHandler) GetFacilityDependencies(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID fasilitas tidak valid")
	}

	var fac struct {
		FacilityName string `db:"FacilityName"`
		IsDeleted    bool   `db:"IsDeleted"`
	}
	if err := h.DB.Get(&fac, `
		SELECT FacilityName, IsDeleted FROM dbo.Facility
		WHERE FacilityId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Fasilitas tidak ditemukan")
	}

	var groups []DependencyGroup
	blockers := 0

	var maints []struct {
		RequestID     int64  `db:"RequestId"`
		RequestNumber string `db:"RequestNumber"`
		Description   string `db:"Description"`
		Status        string `db:"Status"`
	}
	if err := h.DB.Select(&maints, `
		SELECT RequestId, COALESCE(RequestNumber, '') AS RequestNumber,
		       COALESCE(Description, 'Pemeliharaan') AS Description, Status
		FROM dbo.MaintenanceRequest
		WHERE FacilityId = @p1 AND TenantId = @p2
		ORDER BY RequestId DESC
	`, id, tenantID); err == nil && len(maints) > 0 {
		items := make([]DependencyItem, 0, len(maints))
		for _, m := range maints {
			blockers++
			canDelete := isDeletableTicketStatus(m.Status)
			actionType := "NONE"
			reason := "Tiket pemeliharaan masih berjalan. Selesaikan (RESOLVED) terlebih dahulu."
			if canDelete {
				actionType = "DELETE_DIRECT"
				reason = ""
			}
			code := m.RequestNumber
			if code == "" {
				code = fmt.Sprintf("MNT-%d", m.RequestID)
			}
			items = append(items, DependencyItem{
				ID:           strconv.FormatInt(m.RequestID, 10),
				Code:         code,
				Name:         m.Description,
				Status:       m.Status,
				EntityType:   "MAINTENANCE",
				ActionType:   actionType,
				CanAction:    canDelete,
				BlockReason:  reason,
				NavigatePath: "/maintenance",
			})
		}
		groups = append(groups, DependencyGroup{Key: "maintenance", Label: "Tiket Pemeliharaan Terkait", Items: items})
	}

	if groups == nil {
		groups = []DependencyGroup{}
	}

	return models.SendSuccess(c, fiber.StatusOK, "Relasi fasilitas berhasil dimuat", DependencyResponse{
		EntityType:         "FACILITY",
		EntityID:           strconv.FormatInt(id, 10),
		EntityName:         fac.FacilityName,
		CanPermanentDelete: fac.IsDeleted && blockers == 0,
		TotalBlockingCount: blockers,
		Groups:             groups,
	}, nil)
}