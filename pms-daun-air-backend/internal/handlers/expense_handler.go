package handlers

import (
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/jmoiron/sqlx"
)

type ExpenseHandler struct {
	DB *sqlx.DB
}

type ExpenseRow struct {
	ExpenseID         StringID `db:"ExpenseId" json:"id"`
	TenantID          StringID `db:"TenantId" json:"tenantId"`
	PropertyID        StringID `db:"PropertyId" json:"propertyId"`
	PropertyName      string   `db:"PropertyName" json:"propertyName"`
	ExpenseCategoryID StringID `db:"ExpenseCategoryId" json:"expenseCategoryId"`
	CategoryName      string   `db:"CategoryName" json:"categoryName"`
	Category          string   `db:"-" json:"category"`
	Amount            float64  `db:"Amount" json:"amount"`
	ExpenseDate       string   `db:"ExpenseDate" json:"expenseDate"`
	Description       string   `db:"Description" json:"description"`
	Status            string   `db:"Status" json:"status"`
}

type ExpenseRequest struct {
	PropertyID        FlexInt64   `json:"propertyId"`
	ExpenseCategoryID FlexInt64   `json:"expenseCategoryId"`
	CategoryID        FlexInt64   `json:"categoryId"`
	Category          string      `json:"category"`
	CategoryName      string      `json:"categoryName"`
	Amount            FlexFloat64 `json:"amount"`
	ExpenseDate       string      `json:"expenseDate"`
	Date              string      `json:"date"`
	Description       string      `json:"description"`
	Notes             string      `json:"notes"`
	Status            string      `json:"status"`
}

type VoidExpenseRequest struct {
	Reason     string `json:"reason"`
	VoidReason string `json:"voidReason"`
}

func (h *ExpenseHandler) List(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "20"))
	status := strings.TrimSpace(c.Query("status", ""))
	search := strings.TrimSpace(c.Query("search", ""))

	var propertyID int64
	if p := c.Params("id"); p != "" {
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
		FROM dbo.Expense e
		INNER JOIN dbo.ExpenseCategory ec ON e.ExpenseCategoryId = ec.ExpenseCategoryId
		WHERE e.TenantId = @p1 AND e.IsDeleted = 0
		  AND (@p2 = 0 OR e.PropertyId = @p2)
		  AND (@p3 = '' OR e.Status = @p3)
		  AND (@p4 = '' OR e.Description LIKE @p5 OR ec.CategoryName LIKE @p5)
	`, tenantID, propertyID, status, search, searchPattern)

	var items []ExpenseRow
	err := h.DB.Select(&items, `
		SELECT e.ExpenseId, e.TenantId, e.PropertyId, p.PropertyName,
		       e.ExpenseCategoryId, ec.CategoryName,
		       e.Amount, CONVERT(VARCHAR(10), e.ExpenseDate, 23) AS ExpenseDate,
		       e.Description, e.Status
		FROM dbo.Expense e
		INNER JOIN dbo.Property p ON e.PropertyId = p.PropertyId
		INNER JOIN dbo.ExpenseCategory ec ON e.ExpenseCategoryId = ec.ExpenseCategoryId
		WHERE e.TenantId = @p1 AND e.IsDeleted = 0
		  AND (@p2 = 0 OR e.PropertyId = @p2)
		  AND (@p3 = '' OR e.Status = @p3)
		  AND (@p4 = '' OR e.Description LIKE @p5 OR ec.CategoryName LIKE @p5)
		ORDER BY e.ExpenseDate DESC, e.ExpenseId DESC
		OFFSET @p6 ROWS FETCH NEXT @p7 ROWS ONLY
	`, tenantID, propertyID, status, search, searchPattern, offset, limit)
	if err != nil {
		log.Println("SQL ERROR Expense.List:", err)
		return models.SendError(c, fiber.StatusInternalServerError, "DB_ERROR", "Gagal memuat daftar pengeluaran")
	}
	if items == nil {
		items = []ExpenseRow{}
	}
	for i := range items {
		items[i].Category = items[i].CategoryName
	}

	return models.SendSuccess(c, fiber.StatusOK, "Daftar pengeluaran berhasil dimuat", items, &models.PaginationMeta{
		Page:  page,
		Limit: limit,
		Total: total,
	})
}

func (h *ExpenseHandler) Create(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)

	var req ExpenseRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	propertyID := int64(req.PropertyID)
	if p := c.Params("id"); p != "" {
		propertyID, _ = strconv.ParseInt(p, 10, 64)
	}
	if propertyID == 0 {
		_ = h.DB.Get(&propertyID, `SELECT TOP 1 PropertyId FROM dbo.Property WHERE TenantId = @p1 AND IsDeleted = 0 ORDER BY PropertyId ASC`, tenantID)
	}

	categoryName := strings.TrimSpace(req.Category)
	if categoryName == "" {
		categoryName = strings.TrimSpace(req.CategoryName)
	}
	categoryID := int64(req.ExpenseCategoryID)
	if categoryID == 0 {
		categoryID = int64(req.CategoryID)
	}
	if categoryID == 0 && categoryName != "" {
		_ = h.DB.Get(&categoryID, `
			SELECT TOP 1 ExpenseCategoryId
			FROM dbo.ExpenseCategory
			WHERE CategoryName = @p1 OR CategoryCode = @p1
			ORDER BY ExpenseCategoryId ASC
		`, categoryName)
		if categoryID == 0 {
			var cnt int
			_ = h.DB.Get(&cnt, `SELECT COUNT(1) FROM dbo.ExpenseCategory`)
			genCode := fmt.Sprintf("EXP_CAT_%02d", cnt+1)
			_ = h.DB.Get(&categoryID, `
				INSERT INTO dbo.ExpenseCategory (CategoryCode, CategoryName, IsActive)
				OUTPUT INSERTED.ExpenseCategoryId
				VALUES (@p1, @p2, 1)
			`, genCode, categoryName)
		}
	}
	if categoryID == 0 {
		_ = h.DB.Get(&categoryID, `SELECT TOP 1 ExpenseCategoryId FROM dbo.ExpenseCategory ORDER BY ExpenseCategoryId ASC`)
	}
	if categoryName == "" && categoryID > 0 {
		_ = h.DB.Get(&categoryName, `SELECT CategoryName FROM dbo.ExpenseCategory WHERE ExpenseCategoryId = @p1`, categoryID)
	}

	amount := float64(req.Amount)
	expenseDate := strings.TrimSpace(req.ExpenseDate)
	if expenseDate == "" {
		expenseDate = strings.TrimSpace(req.Date)
	}
	if len(expenseDate) >= 10 {
		expenseDate = expenseDate[:10]
	}
	if expenseDate == "" {
		expenseDate = time.Now().Format("2006-01-02")
	}

	description := strings.TrimSpace(req.Description)
	if description == "" {
		description = strings.TrimSpace(req.Notes)
	}
	status := strings.TrimSpace(strings.ToUpper(req.Status))
	if status == "" {
		status = "POSTED"
	}

	if propertyID == 0 || categoryID == 0 || amount <= 0 || description == "" {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Properti, kategori, nominal (> 0), dan deskripsi wajib diisi")
	}

	var newID int64
	err := h.DB.Get(&newID, `
		INSERT INTO dbo.Expense (
			TenantId, PropertyId, ExpenseCategoryId, Amount, ExpenseDate,
			Description, Status, IsDeleted, CreatedBy
		)
		OUTPUT INSERTED.ExpenseId
		VALUES (@p1, @p2, @p3, @p4, @p5, @p6, @p7, 0, @p8)
	`, tenantID, propertyID, categoryID, amount, expenseDate, description, status, userID)
	if err != nil {
		log.Println("SQL ERROR Expense.Create:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal mencatat pengeluaran")
	}

	LogAudit(h.DB, tenantID, &userID, "Expense", &newID, "CREATE", nil, fiber.Map{
		"propertyId":        propertyID,
		"expenseCategoryId": categoryID,
		"categoryName":      categoryName,
		"amount":            amount,
		"expenseDate":       expenseDate,
		"description":       description,
		"status":            status,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusCreated, "Pengeluaran berhasil dicatat", fiber.Map{
		"id":                strconv.FormatInt(newID, 10),
		"propertyId":        strconv.FormatInt(propertyID, 10),
		"expenseCategoryId": strconv.FormatInt(categoryID, 10),
		"categoryName":      categoryName,
		"category":          categoryName,
		"amount":            amount,
		"expenseDate":       expenseDate,
		"description":       description,
		"status":            status,
	}, nil)
}

func (h *ExpenseHandler) Update(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pengeluaran tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat mengubah data pengeluaran")
	}

	var currentStatus string
	if err := h.DB.Get(&currentStatus, `
		SELECT Status FROM dbo.Expense
		WHERE ExpenseId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pengeluaran tidak ditemukan")
	}
	if strings.EqualFold(currentStatus, "VOID") || strings.EqualFold(currentStatus, "CANCELLED") {
		return models.SendError(c, fiber.StatusConflict, "EXPENSE_VOIDED", "Pengeluaran yang sudah dibatalkan (VOID) tidak dapat diubah lagi")
	}

	var req ExpenseRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	categoryID := int64(req.ExpenseCategoryID)
	if categoryID == 0 {
		categoryID = int64(req.CategoryID)
	}
	amount := float64(req.Amount)
	expenseDate := strings.TrimSpace(req.ExpenseDate)
	if len(expenseDate) >= 10 {
		expenseDate = expenseDate[:10]
	}
	description := strings.TrimSpace(req.Description)
	status := strings.TrimSpace(strings.ToUpper(req.Status))

	res, err := h.DB.Exec(`
		UPDATE dbo.Expense
		SET ExpenseCategoryId = CASE WHEN @p1 > 0 THEN @p1 ELSE ExpenseCategoryId END,
		    Amount = CASE WHEN @p2 > 0 THEN @p2 ELSE Amount END,
		    ExpenseDate = COALESCE(NULLIF(@p3, ''), ExpenseDate),
		    Description = COALESCE(NULLIF(@p4, ''), Description),
		    Status = COALESCE(NULLIF(@p5, ''), Status),
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p6
		WHERE ExpenseId = @p7 AND TenantId = @p8 AND IsDeleted = 0
	`, categoryID, amount, expenseDate, description, status, userID, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Expense.Update:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal memperbarui pengeluaran")
	}

	rows, _ := res.RowsAffected()
	if rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pengeluaran tidak ditemukan")
	}

	return models.SendSuccess(c, fiber.StatusOK, "Pengeluaran berhasil diperbarui", fiber.Map{"id": id}, nil)
}

func (h *ExpenseHandler) Void(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pengeluaran tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat membatalkan (Void) pengeluaran")
	}

	var req VoidExpenseRequest
	if err := c.Bind().Body(&req); err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON tidak valid")
	}

	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		reason = strings.TrimSpace(req.VoidReason)
	}
	if len([]rune(reason)) < 3 {
		return models.SendError(c, fiber.StatusUnprocessableEntity, "VALIDATION_ERROR", "Alasan pembatalan (Void) wajib diisi minimal 3 karakter")
	}

	var meta struct {
		PropertyID  int64   `db:"PropertyId"`
		Amount      float64 `db:"Amount"`
		Description string  `db:"Description"`
		Status      string  `db:"Status"`
	}
	if err := h.DB.Get(&meta, `
		SELECT PropertyId, Amount, COALESCE(Description, '') AS Description, Status
		FROM dbo.Expense
		WHERE ExpenseId = @p1 AND TenantId = @p2 AND IsDeleted = 0
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pengeluaran tidak ditemukan")
	}

	upperStatus := strings.ToUpper(strings.TrimSpace(meta.Status))
	if upperStatus == "VOID" || upperStatus == "CANCELLED" {
		return models.SendError(c, fiber.StatusConflict, "ALREADY_VOID", "Pengeluaran ini sudah berstatus dibatalkan (VOID)")
	}

	updatedDesc := strings.TrimSpace(meta.Description)
	if updatedDesc != "" {
		updatedDesc = fmt.Sprintf("%s [VOID: %s]", updatedDesc, reason)
	} else {
		updatedDesc = fmt.Sprintf("[VOID: %s]", reason)
	}

	if _, err := h.DB.Exec(`
		UPDATE dbo.Expense
		SET Status = 'VOID',
		    Description = @p1,
		    ModifiedDate = SYSDATETIME(),
		    ModifiedBy = @p2
		WHERE ExpenseId = @p3 AND TenantId = @p4 AND IsDeleted = 0
	`, updatedDesc, userID, id, tenantID); err != nil {
		log.Println("SQL ERROR Expense.Void:", err)
		return models.SendError(c, fiber.StatusConflict, "CONFLICT", "Gagal membatalkan pengeluaran (pastikan constraint Status mendukung 'VOID')")
	}

	LogAudit(h.DB, tenantID, &userID, "Expense", &id, "VOID", fiber.Map{
		"propertyId":  meta.PropertyID,
		"amount":      meta.Amount,
		"description": meta.Description,
		"status":      meta.Status,
	}, fiber.Map{
		"propertyId":  meta.PropertyID,
		"amount":      meta.Amount,
		"description": updatedDesc,
		"status":      "VOID",
		"voidReason":  reason,
	}, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Pengeluaran berhasil dibatalkan (VOID)", fiber.Map{
		"id":          strconv.FormatInt(id, 10),
		"status":      "VOID",
		"description": updatedDesc,
	}, nil)
}

func (h *ExpenseHandler) Delete(c fiber.Ctx) error {
	tenantID, _ := c.Locals("tenantId").(int64)
	userID, _ := c.Locals("userId").(int64)
	id, err := strconv.ParseInt(c.Params("id"), 10, 64)
	if err != nil {
		return models.SendError(c, fiber.StatusBadRequest, "INVALID_ID", "ID pengeluaran tidak valid")
	}

	if middleware.IsStaff(c) {
		return models.SendError(c, fiber.StatusForbidden, "FORBIDDEN", "Hanya Administrator yang dapat menghapus pengeluaran")
	}

	var meta struct {
		PropertyID  int64   `db:"PropertyId"`
		Amount      float64 `db:"Amount"`
		Description string  `db:"Description"`
		Status      string  `db:"Status"`
		IsDeleted   bool    `db:"IsDeleted"`
	}
	if err := h.DB.Get(&meta, `
		SELECT PropertyId, Amount, COALESCE(Description, '') AS Description, Status, IsDeleted
		FROM dbo.Expense
		WHERE ExpenseId = @p1 AND TenantId = @p2
	`, id, tenantID); err != nil {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pengeluaran tidak ditemukan")
	}

	res, err := h.DB.Exec(`
		DELETE FROM dbo.Expense
		WHERE ExpenseId = @p1 AND TenantId = @p2
	`, id, tenantID)
	if err != nil {
		log.Println("SQL ERROR Expense.Delete:", err)
		return models.SendError(c, fiber.StatusConflict, "FK_CONSTRAINT", "Pengeluaran tidak dapat dihapus karena masih terhubung dengan data lain di database.")
	}

	if rows, _ := res.RowsAffected(); rows == 0 {
		return models.SendError(c, fiber.StatusNotFound, "NOT_FOUND", "Pengeluaran tidak ditemukan")
	}

	LogAudit(h.DB, tenantID, &userID, "Expense", &id, "HARD_DELETE", fiber.Map{
		"propertyId":  meta.PropertyID,
		"amount":      meta.Amount,
		"description": meta.Description,
		"status":      meta.Status,
		"wasDeleted":  meta.IsDeleted,
	}, nil, c.IP())

	return models.SendSuccess(c, fiber.StatusOK, "Pengeluaran berhasil dihapus permanen", nil, nil)
}