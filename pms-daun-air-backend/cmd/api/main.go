package main

import (
	"log"
	"os"
	"strings"
	"time"

	"pms-daun-air-backend/internal/config"
	"pms-daun-air-backend/internal/handlers"
	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/cors"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/gofiber/fiber/v3/middleware/logger"
	"github.com/gofiber/fiber/v3/middleware/recover"
	"github.com/joho/godotenv"
)

func parseCORSOrigins(raw string) []string {
	var origins []string
	for _, part := range strings.Split(raw, ",") {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}
	if len(origins) == 0 {
		return []string{"http://localhost:5173"}
	}
	return origins
}

func main() {
	_ = godotenv.Load()

	port := os.Getenv("APP_PORT")
	if port == "" {
		port = "8081"
	}
	dsn := os.Getenv("DB_DSN")
	corsOrigins := parseCORSOrigins(os.Getenv("CORS_ORIGIN"))

	db := config.ConnectDB(dsn)
	defer db.Close()
	config.EnsureDefaultAdmin(db)
	middleware.SetDB(db)

	authHandler := &handlers.AuthHandler{DB: db}
	dashboardHandler := &handlers.DashboardHandler{DB: db}

	app := fiber.New(fiber.Config{
		AppName:   "PMS Daun Air Corp API v1.0",
		BodyLimit: 10 * 1024 * 1024,
		ErrorHandler: func(c fiber.Ctx, err error) error {
			code := fiber.StatusInternalServerError
			errCode := "INTERNAL_SERVER_ERROR"
			clientMsg := "Terjadi gangguan pada server. Silakan coba beberapa saat lagi."

			if e, ok := err.(*fiber.Error); ok {
				code = e.Code
				switch code {
				case fiber.StatusBadRequest:
					errCode = "BAD_REQUEST"
					clientMsg = "Permintaan tidak valid. Periksa kembali data yang Anda kirim."
				case fiber.StatusUnauthorized:
					errCode = "UNAUTHORIZED"
					clientMsg = "Sesi Anda telah berakhir. Silakan login kembali."
				case fiber.StatusForbidden:
					errCode = "FORBIDDEN"
					clientMsg = "Anda tidak memiliki izin untuk mengakses fitur ini."
				case fiber.StatusNotFound:
					errCode = "NOT_FOUND"
					clientMsg = "Layanan atau data yang diminta tidak ditemukan."
				case fiber.StatusMethodNotAllowed:
					errCode = "METHOD_NOT_ALLOWED"
					clientMsg = "Aksi ini tidak didukung oleh server."
				case fiber.StatusTooManyRequests:
					errCode = "TOO_MANY_REQUESTS"
					clientMsg = "Terlalu banyak permintaan. Silakan tunggu sebentar lalu coba lagi."
				default:
					errCode = "HTTP_ERROR"
					if code < 500 {
						clientMsg = "Permintaan tidak dapat diproses. Silakan coba lagi."
					}
				}
			}

			log.Printf("[HTTP %d] %s %s -> %v", code, c.Method(), c.Path(), err)
			return models.SendError(c, code, errCode, clientMsg)
		},
	})

	app.Use(recover.New())
	app.Use(logger.New())
	app.Use(cors.New(cors.Config{
		AllowOrigins: corsOrigins,
		AllowMethods: []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders: []string{"Origin", "Content-Type", "Accept", "Authorization"},
	}))

	api := app.Group("/api/v1")

	// Public Endpoints
	api.Get("/health", func(c fiber.Ctx) error {
		if err := db.Ping(); err != nil {
			return models.SendError(c, fiber.StatusServiceUnavailable, "DB_UNAVAILABLE", "Layanan database sedang tidak dapat diakses")
		}
		return models.SendSuccess(c, fiber.StatusOK, "PMS Daun Air API is running", fiber.Map{
			"status":   "UP",
			"database": "PMS_CORE",
			"tenant":   "Daun Air Corp.",
		}, nil)
	})

	loginLimiter := limiter.New(limiter.Config{
		Max:        10,
		Expiration: 1 * time.Minute,
		LimitReached: func(c fiber.Ctx) error {
			return models.SendError(
				c,
				fiber.StatusTooManyRequests,
				"TOO_MANY_REQUESTS",
				"Terlalu banyak percobaan login. Silakan tunggu 1 menit lalu coba lagi.",
			)
		},
	})
	api.Post("/auth/login", loginLimiter, authHandler.Login)

	masterHandler := &handlers.MasterHandler{DB: db}
	propertyHandler := &handlers.PropertyHandler{DB: db}
	buildingHandler := &handlers.BuildingHandler{DB: db}
	unitHandler := &handlers.UnitHandler{DB: db}
	facilityHandler := &handlers.FacilityHandler{DB: db}
	customerHandler := &handlers.CustomerHandler{DB: db}
	contractHandler := &handlers.ContractHandler{DB: db}
	invoiceHandler := &handlers.InvoiceHandler{DB: db}

	complaintHandler := &handlers.ComplaintHandler{DB: db}
	app.Get("/uploads/complaints/:filename", complaintHandler.ServeImage)

	maintenanceHandler := &handlers.MaintenanceHandler{DB: db}
	expenseHandler := &handlers.ExpenseHandler{DB: db}
	staffHandler := &handlers.StaffHandler{DB: db}
	staffRequestHandler := &handlers.StaffRequestHandler{DB: db}
	notificationHandler := &handlers.NotificationHandler{DB: db}
	auditLogHandler := &handlers.AuditLogHandler{DB: db}
	dependencyHandler := &handlers.DependencyHandler{DB: db}

	// Protected Endpoints (Wajib Bearer JWT + Tenant Isolation)
	protected := api.Group("", middleware.AuthRequired())
	protected.Post("/auth/logout", authHandler.Logout)
	protected.Get("/auth/me", authHandler.Me)
	protected.Get("/dashboard/summary", middleware.RequireRoles("ADMIN", "STAFF"), dashboardHandler.GetSummary)
	protected.Get("/notifications/summary", middleware.RequireRoles("ADMIN", "STAFF"), notificationHandler.GetSummary)
	protected.Get("/audit-logs", middleware.RequireRoles("ADMIN"), auditLogHandler.List)

	// Master Data Lookup & CRUD (Khusus ADMIN)
	protected.Get("/master/property-types", middleware.RequireRoles("ADMIN"), masterHandler.GetPropertyTypes)
	protected.Post("/master/property-types", middleware.RequireRoles("ADMIN"), masterHandler.CreatePropertyType)
	protected.Put("/master/property-types/:id", middleware.RequireRoles("ADMIN"), masterHandler.UpdatePropertyType)
	protected.Delete("/master/property-types/:id", middleware.RequireRoles("ADMIN"), masterHandler.DeletePropertyType)

	protected.Get("/master/unit-types", middleware.RequireRoles("ADMIN"), masterHandler.GetUnitTypes)
	protected.Post("/master/unit-types", middleware.RequireRoles("ADMIN"), masterHandler.CreateUnitType)
	protected.Put("/master/unit-types/:id", middleware.RequireRoles("ADMIN"), masterHandler.UpdateUnitType)
	protected.Delete("/master/unit-types/:id", middleware.RequireRoles("ADMIN"), masterHandler.DeleteUnitType)

	protected.Get("/master/facility-types", middleware.RequireRoles("ADMIN"), masterHandler.GetFacilityTypes)
	protected.Post("/master/facility-types", middleware.RequireRoles("ADMIN"), masterHandler.CreateFacilityType)
	protected.Put("/master/facility-types/:id", middleware.RequireRoles("ADMIN"), masterHandler.UpdateFacilityType)
	protected.Delete("/master/facility-types/:id", middleware.RequireRoles("ADMIN"), masterHandler.DeleteFacilityType)

	protected.Get("/master/complaint-categories", middleware.RequireRoles("ADMIN", "STAFF"), masterHandler.GetComplaintCategories)
	protected.Post("/master/complaint-categories", middleware.RequireRoles("ADMIN"), masterHandler.CreateComplaintCategory)
	protected.Put("/master/complaint-categories/:id", middleware.RequireRoles("ADMIN"), masterHandler.UpdateComplaintCategory)
	protected.Delete("/master/complaint-categories/:id", middleware.RequireRoles("ADMIN"), masterHandler.DeleteComplaintCategory)
	protected.Get("/master/expense-categories", middleware.RequireRoles("ADMIN"), masterHandler.GetExpenseCategories)

	// Properties CRUD (GET terisolasi untuk STAFF, Write khusus ADMIN)
	protected.Get("/properties", middleware.RequireRoles("ADMIN", "STAFF"), propertyHandler.List)
	protected.Get("/properties/:id", middleware.RequireRoles("ADMIN", "STAFF"), propertyHandler.GetByID)
	protected.Post("/properties", middleware.RequireRoles("ADMIN"), propertyHandler.Create)
	protected.Put("/properties/:id", middleware.RequireRoles("ADMIN"), propertyHandler.Update)
	protected.Delete("/properties/:id", middleware.RequireRoles("ADMIN"), propertyHandler.Delete)
	protected.Patch("/properties/:id/restore", middleware.RequireRoles("ADMIN"), propertyHandler.Restore)
	protected.Delete("/properties/:id/permanent", middleware.RequireRoles("ADMIN"), propertyHandler.PermanentDelete)

	// Buildings CRUD (Khusus ADMIN)
	protected.Get("/properties/:id/buildings", middleware.RequireRoles("ADMIN", "STAFF"), buildingHandler.ListByProperty)
	protected.Post("/properties/:id/buildings", middleware.RequireRoles("ADMIN"), buildingHandler.Create)
	protected.Put("/properties/:propertyId/buildings/:id", middleware.RequireRoles("ADMIN"), buildingHandler.Update)
	protected.Delete("/properties/:propertyId/buildings/:id", middleware.RequireRoles("ADMIN"), buildingHandler.Delete)
	protected.Put("/buildings/:id", middleware.RequireRoles("ADMIN"), buildingHandler.Update)
	protected.Delete("/buildings/:id", middleware.RequireRoles("ADMIN"), buildingHandler.Delete)
	protected.Patch("/properties/:propertyId/buildings/:id/restore", middleware.RequireRoles("ADMIN"), buildingHandler.Restore)
	protected.Delete("/properties/:propertyId/buildings/:id/permanent", middleware.RequireRoles("ADMIN"), buildingHandler.PermanentDelete)
	protected.Patch("/buildings/:id/restore", middleware.RequireRoles("ADMIN"), buildingHandler.Restore)
	protected.Delete("/buildings/:id/permanent", middleware.RequireRoles("ADMIN"), buildingHandler.PermanentDelete)

	// Units CRUD (GET diizinkan bagi STAFF dengan isolasi assignedPropertyId, Write khusus ADMIN)
	protected.Get("/units", middleware.RequireRoles("ADMIN", "STAFF"), unitHandler.List)
	protected.Get("/properties/:id/units", middleware.RequireRoles("ADMIN", "STAFF"), unitHandler.ListByProperty)
	protected.Post("/properties/:id/units", middleware.RequireRoles("ADMIN"), unitHandler.Create)
	protected.Get("/units/:id", middleware.RequireRoles("ADMIN", "STAFF"), unitHandler.GetByID)
	protected.Put("/units/:id", middleware.RequireRoles("ADMIN"), unitHandler.Update)
	protected.Delete("/units/:id", middleware.RequireRoles("ADMIN"), unitHandler.Delete)
	protected.Patch("/units/:id/restore", middleware.RequireRoles("ADMIN"), unitHandler.Restore)
	protected.Delete("/units/:id/permanent", middleware.RequireRoles("ADMIN"), unitHandler.PermanentDelete)

	// Facilities CRUD (GET properti terisolasi bagi STAFF untuk form Maintenance, Write khusus ADMIN)
	protected.Get("/properties/:id/facilities", middleware.RequireRoles("ADMIN", "STAFF"), facilityHandler.ListByProperty)
	protected.Post("/properties/:id/facilities", middleware.RequireRoles("ADMIN"), facilityHandler.Create)
	protected.Delete("/facilities/:id", middleware.RequireRoles("ADMIN"), facilityHandler.Delete)
	protected.Put("/facilities/:id", middleware.RequireRoles("ADMIN"), facilityHandler.Update)
	protected.Patch("/facilities/:id", middleware.RequireRoles("ADMIN"), facilityHandler.Update)
	protected.Patch("/facilities/:id/restore", middleware.RequireRoles("ADMIN"), facilityHandler.Restore)
	protected.Delete("/facilities/:id/permanent", middleware.RequireRoles("ADMIN"), facilityHandler.PermanentDelete)

	// Dependency Inspector untuk Tempat Sampah (Khusus ADMIN)
	protected.Get("/properties/:id/dependencies", middleware.RequireRoles("ADMIN"), dependencyHandler.GetPropertyDependencies)
	protected.Get("/buildings/:id/dependencies", middleware.RequireRoles("ADMIN"), dependencyHandler.GetBuildingDependencies)
	protected.Get("/units/:id/dependencies", middleware.RequireRoles("ADMIN"), dependencyHandler.GetUnitDependencies)
	protected.Get("/facilities/:id/dependencies", middleware.RequireRoles("ADMIN"), dependencyHandler.GetFacilityDependencies)

	// Customers CRUD & Emergency Contacts (Write langsung khusus ADMIN; STAFF wajib via /staff-requests)
	protected.Get("/customers", middleware.RequireRoles("ADMIN", "STAFF"), customerHandler.List)
	protected.Get("/customers/:id", middleware.RequireRoles("ADMIN", "STAFF"), customerHandler.GetByID)
	protected.Post("/customers", middleware.RequireRoles("ADMIN"), customerHandler.Create)
	protected.Put("/customers/:id", middleware.RequireRoles("ADMIN"), customerHandler.Update)
	protected.Delete("/customers/:id", middleware.RequireRoles("ADMIN"), customerHandler.Delete)
	protected.Post("/customers/:id/contacts", middleware.RequireRoles("ADMIN"), customerHandler.AddContact)

	// Contracts & Stays CRUD (Write langsung khusus ADMIN; STAFF wajib via /staff-requests)
	protected.Get("/contracts", middleware.RequireRoles("ADMIN", "STAFF"), contractHandler.List)
	protected.Get("/properties/:id/contracts", middleware.RequireRoles("ADMIN", "STAFF"), contractHandler.List)
	protected.Get("/contracts/:id", middleware.RequireRoles("ADMIN", "STAFF"), contractHandler.GetByID)
	protected.Post("/contracts", middleware.RequireRoles("ADMIN"), contractHandler.Create)
	protected.Post("/properties/:id/contracts", middleware.RequireRoles("ADMIN"), contractHandler.Create)
	protected.Post("/contracts/:id/terminate", middleware.RequireRoles("ADMIN"), contractHandler.Terminate)
	protected.Delete("/contracts/:id", middleware.RequireRoles("ADMIN"), contractHandler.Delete)
	protected.Post("/stays/check-in", middleware.RequireRoles("ADMIN"), contractHandler.CheckInStay)
	protected.Patch("/stays/:id/check-out", middleware.RequireRoles("ADMIN"), contractHandler.CheckOutStay)

	// Invoices & Payments (Khusus ADMIN)
	protected.Get("/invoices", middleware.RequireRoles("ADMIN"), invoiceHandler.List)
	protected.Get("/properties/:id/invoices", middleware.RequireRoles("ADMIN"), invoiceHandler.List)
	protected.Get("/invoices/:id", middleware.RequireRoles("ADMIN"), invoiceHandler.GetByID)
	protected.Post("/invoices", middleware.RequireRoles("ADMIN"), invoiceHandler.Create)
	protected.Post("/invoices/:id/details", middleware.RequireRoles("ADMIN"), invoiceHandler.AddDetail)
	protected.Patch("/invoices/:id/issue", middleware.RequireRoles("ADMIN"), invoiceHandler.Issue)
	protected.Post("/invoices/:id/payments", middleware.RequireRoles("ADMIN"), invoiceHandler.RecordPayment)
	protected.Post("/payments", middleware.RequireRoles("ADMIN"), invoiceHandler.RecordPayment)
	protected.Post("/invoices/:id/void", middleware.RequireRoles("ADMIN"), invoiceHandler.Void)
	protected.Post("/invoices/:id/cancel", middleware.RequireRoles("ADMIN"), invoiceHandler.Void)

	// Complaints CRUD (Write langsung khusus ADMIN; STAFF wajib via /staff-requests)
	protected.Get("/complaints", middleware.RequireRoles("ADMIN", "STAFF"), complaintHandler.List)
	protected.Get("/properties/:id/complaints", middleware.RequireRoles("ADMIN", "STAFF"), complaintHandler.List)
	protected.Post("/complaints/upload-image", middleware.RequireRoles("ADMIN", "STAFF"), complaintHandler.UploadDraftImage)
	protected.Get("/complaints/:id", middleware.RequireRoles("ADMIN", "STAFF"), complaintHandler.GetByID)
	protected.Post("/complaints", middleware.RequireRoles("ADMIN"), complaintHandler.Create)
	protected.Post("/properties/:id/complaints", middleware.RequireRoles("ADMIN"), complaintHandler.Create)
	protected.Put("/complaints/:id", middleware.RequireRoles("ADMIN"), complaintHandler.Update)
	protected.Patch("/complaints/:id", middleware.RequireRoles("ADMIN"), complaintHandler.Update)
	protected.Patch("/complaints/:id/status", middleware.RequireRoles("ADMIN"), complaintHandler.Update)
	protected.Patch("/complaints/:id/resolve", middleware.RequireRoles("ADMIN"), complaintHandler.Resolve)
	protected.Delete("/complaints/:id", middleware.RequireRoles("ADMIN"), complaintHandler.Delete)
	protected.Get("/master-complaints", middleware.RequireRoles("ADMIN"), complaintHandler.MasterList)
	protected.Post("/complaints/:id/image", middleware.RequireRoles("ADMIN"), complaintHandler.UploadImage)

	// Maintenance Requests CRUD (Write langsung khusus ADMIN; STAFF wajib via /staff-requests)
	protected.Get("/maintenances", middleware.RequireRoles("ADMIN", "STAFF"), maintenanceHandler.List)
	protected.Get("/maintenance-requests", middleware.RequireRoles("ADMIN", "STAFF"), maintenanceHandler.List)
	protected.Get("/properties/:id/maintenances", middleware.RequireRoles("ADMIN", "STAFF"), maintenanceHandler.List)
	protected.Get("/maintenances/:id", middleware.RequireRoles("ADMIN", "STAFF"), maintenanceHandler.GetByID)
	protected.Get("/maintenance-requests/:id", middleware.RequireRoles("ADMIN", "STAFF"), maintenanceHandler.GetByID)
	protected.Post("/maintenances", middleware.RequireRoles("ADMIN"), maintenanceHandler.Create)
	protected.Post("/maintenance-requests", middleware.RequireRoles("ADMIN"), maintenanceHandler.Create)
	protected.Post("/properties/:id/maintenances", middleware.RequireRoles("ADMIN"), maintenanceHandler.Create)
	protected.Put("/maintenances/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Update)
	protected.Delete("/maintenance/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Delete)
	protected.Delete("/maintenances/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Delete)
	protected.Delete("/maintenance-requests/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Delete)
	protected.Patch("/maintenances/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Update)
	protected.Patch("/maintenances/:id/status", middleware.RequireRoles("ADMIN"), maintenanceHandler.Update)
	protected.Put("/maintenance-requests/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Update)
	protected.Patch("/maintenance-requests/:id", middleware.RequireRoles("ADMIN"), maintenanceHandler.Update)
	protected.Patch("/maintenance-requests/:id/status", middleware.RequireRoles("ADMIN"), maintenanceHandler.Update)
	protected.Post("/maintenance/:id/cancel", middleware.RequireRoles("ADMIN"), maintenanceHandler.Cancel)
	protected.Post("/maintenances/:id/cancel", middleware.RequireRoles("ADMIN"), maintenanceHandler.Cancel)
	protected.Post("/maintenance-requests/:id/cancel", middleware.RequireRoles("ADMIN"), maintenanceHandler.Cancel)

	// Expenses CRUD (Khusus ADMIN)
	protected.Get("/expenses", middleware.RequireRoles("ADMIN"), expenseHandler.List)
	protected.Get("/properties/:id/expenses", middleware.RequireRoles("ADMIN"), expenseHandler.List)
	protected.Post("/expenses", middleware.RequireRoles("ADMIN"), expenseHandler.Create)
	protected.Post("/properties/:id/expenses", middleware.RequireRoles("ADMIN"), expenseHandler.Create)
	protected.Put("/expenses/:id", middleware.RequireRoles("ADMIN"), expenseHandler.Update)
	protected.Post("/expenses/:id/void", middleware.RequireRoles("ADMIN"), expenseHandler.Void)
	protected.Delete("/expenses/:id", middleware.RequireRoles("ADMIN"), expenseHandler.Delete)

	// Staff Account Management (Khusus ADMIN)
	protected.Get("/staff", middleware.RequireRoles("ADMIN"), staffHandler.List)
	protected.Post("/staff", middleware.RequireRoles("ADMIN"), staffHandler.Create)
	protected.Put("/staff/:id", middleware.RequireRoles("ADMIN"), staffHandler.Update)
	protected.Delete("/staff/:id", middleware.RequireRoles("ADMIN"), staffHandler.Delete)

	// Staff Approval Requests
	protected.Get("/staff-requests", middleware.RequireRoles("ADMIN", "STAFF"), staffRequestHandler.List)
	protected.Post("/staff-requests", middleware.RequireRoles("ADMIN", "STAFF"), staffRequestHandler.Create)
	protected.Delete("/staff-requests/:id", middleware.RequireRoles("ADMIN", "STAFF"), staffRequestHandler.Delete)
	protected.Patch("/staff-requests/:id/review", middleware.RequireRoles("ADMIN"), staffRequestHandler.Review)

	log.Printf("Server berjalan di http://localhost:%s/api/v1", port)
	log.Fatal(app.Listen(":" + port))
}