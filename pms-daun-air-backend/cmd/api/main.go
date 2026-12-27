package main

import (
	"log"
	"os"

	"pms-daun-air-backend/internal/config"
	"pms-daun-air-backend/internal/handlers"
	"pms-daun-air-backend/internal/middleware"
	"pms-daun-air-backend/internal/models"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/cors"
	"github.com/gofiber/fiber/v3/middleware/logger"
	"github.com/gofiber/fiber/v3/middleware/recover"
	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()

	port := os.Getenv("APP_PORT")
	if port == "" {
		port = "8081"
	}
	dsn := os.Getenv("DB_DSN")
	corsOrigin := os.Getenv("CORS_ORIGIN")
	if corsOrigin == "" {
		corsOrigin = "http://localhost:5173"
	}

	db := config.ConnectDB(dsn)
	defer db.Close()
	config.EnsureDefaultAdmin(db)

	authHandler := &handlers.AuthHandler{DB: db}
	dashboardHandler := &handlers.DashboardHandler{DB: db}

	app := fiber.New(fiber.Config{
		AppName: "PMS Daun Air Corp API v1.0",
		ErrorHandler: func(c fiber.Ctx, err error) error {
			code := fiber.StatusInternalServerError
			errCode := "INTERNAL_SERVER_ERROR"
			if e, ok := err.(*fiber.Error); ok {
				code = e.Code
				errCode = "HTTP_ERROR"
			}
			return models.SendError(c, code, errCode, err.Error())
		},
	})

	app.Use(recover.New())
	app.Use(logger.New())
	app.Use(cors.New(cors.Config{
		AllowOrigins: []string{corsOrigin},
		AllowMethods: []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders: []string{"Origin", "Content-Type", "Accept", "Authorization"},
	}))

	api := app.Group("/api/v1")

	// Public Endpoints
	api.Get("/health", func(c fiber.Ctx) error {
		if err := db.Ping(); err != nil {
			return models.SendError(c, fiber.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database connection failed")
		}
		return models.SendSuccess(c, fiber.StatusOK, "PMS Daun Air API is running", fiber.Map{
			"status":   "UP",
			"database": "PMS_CORE",
			"tenant":   "Daun Air Corp.",
		}, nil)
	})
	api.Post("/auth/login", authHandler.Login)

	masterHandler := &handlers.MasterHandler{DB: db}
	propertyHandler := &handlers.PropertyHandler{DB: db}

	buildingHandler := &handlers.BuildingHandler{DB: db}
	unitHandler := &handlers.UnitHandler{DB: db}
	facilityHandler := &handlers.FacilityHandler{DB: db}

	customerHandler := &handlers.CustomerHandler{DB: db}

	contractHandler := &handlers.ContractHandler{DB: db}
	invoiceHandler := &handlers.InvoiceHandler{DB: db}

	complaintHandler := &handlers.ComplaintHandler{DB: db}
	maintenanceHandler := &handlers.MaintenanceHandler{DB: db}
	expenseHandler := &handlers.ExpenseHandler{DB: db}

	
	// Protected Endpoints (Wajib Bearer JWT + Tenant Isolation)
	protected := api.Group("", middleware.AuthRequired())
	protected.Post("/auth/logout", authHandler.Logout)
	protected.Get("/auth/me", authHandler.Me)
	protected.Get("/dashboard/summary", dashboardHandler.GetSummary)
	// Master Data Lookup & CRUD
	protected.Get("/master/property-types", masterHandler.GetPropertyTypes)
	protected.Post("/master/property-types", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.CreatePropertyType)
	protected.Put("/master/property-types/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.UpdatePropertyType)
	protected.Delete("/master/property-types/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.DeletePropertyType)

	protected.Get("/master/unit-types", masterHandler.GetUnitTypes)
	protected.Post("/master/unit-types", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.CreateUnitType)
	protected.Put("/master/unit-types/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.UpdateUnitType)
	protected.Delete("/master/unit-types/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.DeleteUnitType)

	protected.Get("/master/facility-types", masterHandler.GetFacilityTypes)
	protected.Post("/master/facility-types", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.CreateFacilityType)
	protected.Put("/master/facility-types/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.UpdateFacilityType)
	protected.Delete("/master/facility-types/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.DeleteFacilityType)

	protected.Get("/master/complaint-categories", masterHandler.GetComplaintCategories)
	protected.Post("/master/complaint-categories", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.CreateComplaintCategory)
	protected.Put("/master/complaint-categories/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.UpdateComplaintCategory)
	protected.Delete("/master/complaint-categories/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), masterHandler.DeleteComplaintCategory)
	protected.Get("/master/expense-categories", masterHandler.GetExpenseCategories)

	// Properties CRUD (Write dibatasi SUPER_ADMIN & PROPERTY_ADMIN)
	protected.Get("/properties", propertyHandler.List)
	protected.Get("/properties/:id", propertyHandler.GetByID)
	protected.Post("/properties", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), propertyHandler.Create)
	protected.Put("/properties/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), propertyHandler.Update)
	protected.Delete("/properties/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), propertyHandler.Delete)

	// Buildings CRUD
	protected.Get("/properties/:id/buildings", buildingHandler.ListByProperty)
	protected.Post("/properties/:id/buildings", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), buildingHandler.Create)
	protected.Put("/properties/:propertyId/buildings/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), buildingHandler.Update)
	protected.Delete("/properties/:propertyId/buildings/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), buildingHandler.Delete)
	protected.Put("/buildings/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), buildingHandler.Update)
	protected.Delete("/buildings/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), buildingHandler.Delete)

	// Units CRUD
	protected.Get("/properties/:id/units", unitHandler.ListByProperty)
	protected.Post("/properties/:id/units", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), unitHandler.Create)
	protected.Get("/units/:id", unitHandler.GetByID)
	protected.Put("/units/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), unitHandler.Update)
	protected.Delete("/units/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), unitHandler.Delete)

	// Facilities CRUD
	protected.Get("/properties/:id/facilities", facilityHandler.ListByProperty)
	protected.Post("/properties/:id/facilities", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), facilityHandler.Create)
	protected.Delete("/facilities/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), facilityHandler.Delete)
	protected.Put("/facilities/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), facilityHandler.Update)
	protected.Patch("/facilities/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), facilityHandler.Update)

	// Customers CRUD & Emergency Contacts
	protected.Get("/customers", customerHandler.List)
	protected.Get("/customers/:id", customerHandler.GetByID)
	protected.Post("/customers", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), customerHandler.Create)
	protected.Put("/customers/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), customerHandler.Update)
	protected.Delete("/customers/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), customerHandler.Delete)
	protected.Post("/customers/:id/contacts", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), customerHandler.AddContact)

	// Contracts & Stays CRUD
	protected.Get("/contracts", contractHandler.List)
	protected.Get("/properties/:id/contracts", contractHandler.List)
	protected.Get("/contracts/:id", contractHandler.GetByID)
	protected.Post("/contracts", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), contractHandler.Create)
	protected.Post("/properties/:id/contracts", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), contractHandler.Create)
	protected.Post("/contracts/:id/terminate", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN"), contractHandler.Terminate)
	protected.Post("/stays/check-in", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), contractHandler.CheckInStay)
	protected.Patch("/stays/:id/check-out", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), contractHandler.CheckOutStay)

	// Invoices & Payments
	protected.Get("/invoices", invoiceHandler.List)
	protected.Get("/properties/:id/invoices", invoiceHandler.List)
	protected.Get("/invoices/:id", invoiceHandler.GetByID)
	protected.Post("/invoices", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), invoiceHandler.Create)
	protected.Post("/invoices/:id/details", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), invoiceHandler.AddDetail)
	protected.Patch("/invoices/:id/issue", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), invoiceHandler.Issue)
	protected.Post("/invoices/:id/payments", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), invoiceHandler.RecordPayment)
	protected.Post("/payments", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), invoiceHandler.RecordPayment)

	// Complaints CRUD
	protected.Get("/complaints", complaintHandler.List)
	protected.Get("/properties/:id/complaints", complaintHandler.List)
	protected.Get("/complaints/:id", complaintHandler.GetByID)
	protected.Post("/complaints", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), complaintHandler.Create)
	protected.Post("/properties/:id/complaints", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), complaintHandler.Create)
	protected.Put("/complaints/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), complaintHandler.Update)
	protected.Patch("/complaints/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), complaintHandler.Update)
	protected.Patch("/complaints/:id/status", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), complaintHandler.Update)
	protected.Patch("/complaints/:id/resolve", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL"), complaintHandler.Resolve)

	// Maintenance Requests CRUD
	protected.Get("/maintenances", maintenanceHandler.List)
	protected.Get("/maintenance-requests", maintenanceHandler.List)
	protected.Get("/properties/:id/maintenances", maintenanceHandler.List)
	protected.Get("/maintenances/:id", maintenanceHandler.GetByID)
	protected.Get("/maintenance-requests/:id", maintenanceHandler.GetByID)
	protected.Post("/maintenances", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Create)
	protected.Post("/maintenance-requests", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Create)
	protected.Post("/properties/:id/maintenances", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Create)
	protected.Put("/maintenances/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Update)
	protected.Patch("/maintenances/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Update)
	protected.Patch("/maintenances/:id/status", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Update)

	protected.Put("/maintenance-requests/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Update)
	protected.Patch("/maintenance-requests/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Update)
	protected.Patch("/maintenance-requests/:id/status", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "STAFF_OPERATIONAL", "TECHNICIAN"), maintenanceHandler.Update)

	// Expenses CRUD
	protected.Get("/expenses", expenseHandler.List)
	protected.Get("/properties/:id/expenses", expenseHandler.List)
	protected.Post("/expenses", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), expenseHandler.Create)
	protected.Post("/properties/:id/expenses", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), expenseHandler.Create)
	protected.Put("/expenses/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), expenseHandler.Update)
	protected.Delete("/expenses/:id", middleware.RequireRoles("SUPER_ADMIN", "PROPERTY_ADMIN", "FINANCE"), expenseHandler.Delete)

	log.Printf("Server berjalan di http://localhost:%s/api/v1", port)
	log.Fatal(app.Listen(":" + port))


}
