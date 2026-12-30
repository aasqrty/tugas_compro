package config

import (
	"log"
	"os"
	"strings"

	"github.com/jmoiron/sqlx"
	_ "github.com/microsoft/go-mssqldb"
	"golang.org/x/crypto/bcrypt"
)

func ConnectDB(dsn string) *sqlx.DB {
	db, err := sqlx.Connect("sqlserver", dsn)
	if err != nil {
		log.Fatalf("Gagal terhubung ke SQL Server: %v", err)
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(10)
	log.Println("Berhasil terhubung ke database SQL Server (PMS_CORE)")
	return db
}

func EnsureDefaultAdmin(db *sqlx.DB) {
	ensureSchemaExtensions(db)

	var tenantID int64
	if err := db.Get(&tenantID, `SELECT TOP 1 TenantId FROM dbo.Tenant WHERE TenantCode = 'DAUNAIR'`); err != nil {
		log.Printf("Peringatan: Tenant DAUNAIR belum ditemukan: %v", err)
		return
	}

	adminEmail := strings.TrimSpace(strings.ToLower(os.Getenv("ADMIN_INITIAL_EMAIL")))
	if adminEmail == "" {
		adminEmail = "admin@daunair.corp"
	}

	var count int
	_ = db.Get(&count, `SELECT COUNT(1) FROM dbo.[User] WHERE TenantId = @p1 AND LOWER(Email) = @p2`, tenantID, adminEmail)
	if count > 0 {
		return
	}

	initialPassword := strings.TrimSpace(os.Getenv("ADMIN_INITIAL_PASSWORD"))
	if initialPassword == "" {
		log.Printf("Info: Akun %s belum ada dan ADMIN_INITIAL_PASSWORD tidak diset; melewati pembuatan admin otomatis.", adminEmail)
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(initialPassword), 12)
	if err != nil {
		log.Printf("Gagal generate hash admin: %v", err)
		return
	}

	var userID int64
	err = db.Get(&userID, `
		INSERT INTO dbo.[User] (TenantId, Username, Email, PasswordHash, Status)
		OUTPUT INSERTED.UserId
		VALUES (@p1, @p2, @p3, @p4, 'ACTIVE')
	`, tenantID, "Admin Daun Air", adminEmail, string(hash))
	if err != nil {
		log.Printf("Gagal membuat akun default admin: %v", err)
		return
	}

	_, err = db.Exec(`
		INSERT INTO dbo.UserRole (UserId, RoleId)
		SELECT TOP 1 @p1, RoleId FROM dbo.Role WHERE RoleCode IN ('ADMIN', 'SUPER_ADMIN') ORDER BY CASE WHEN RoleCode = 'ADMIN' THEN 0 ELSE 1 END
	`, userID)
	if err != nil {
		log.Printf("Gagal menetapkan role ADMIN: %v", err)
		return
	}

	log.Printf("Akun default ADMIN berhasil diinisialisasi untuk %s", adminEmail)
}

func ensureSchemaExtensions(db *sqlx.DB) {
	queries := []string{
		`IF NOT EXISTS (SELECT 1 FROM dbo.Role WHERE RoleCode = 'ADMIN')
		 INSERT INTO dbo.Role (RoleCode, RoleName, Description)
		 VALUES ('ADMIN', 'Administrator', 'Akses penuh seluruh properti, keuangan, master data, dan persetujuan request');`,

		`IF NOT EXISTS (SELECT 1 FROM dbo.Role WHERE RoleCode = 'STAFF')
		 INSERT INTO dbo.Role (RoleCode, RoleName, Description)
		 VALUES ('STAFF', 'Operational Staff', 'Akses operasional terbatas pada satu properti penugasan dengan mekanisme approval');`,

		`IF COL_LENGTH('dbo.[User]', 'AssignedPropertyId') IS NULL
		 ALTER TABLE dbo.[User] ADD AssignedPropertyId BIGINT NULL;`,

		`IF COL_LENGTH('dbo.Complaint', 'ImageUrl') IS NULL
		 ALTER TABLE dbo.Complaint ADD ImageUrl NVARCHAR(500) NULL;`,

		`IF COL_LENGTH('dbo.Facility', 'BuildingId') IS NULL
		 ALTER TABLE dbo.Facility ADD BuildingId BIGINT NULL;`,

		`IF OBJECT_ID('dbo.StaffRequest', 'U') IS NULL
		 CREATE TABLE dbo.StaffRequest (
			RequestId BIGINT IDENTITY(1,1) PRIMARY KEY,
			TenantId BIGINT NOT NULL CONSTRAINT FK_StaffRequest_Tenant REFERENCES dbo.Tenant(TenantId),
			PropertyId BIGINT NOT NULL,
			RequestedBy BIGINT NOT NULL CONSTRAINT FK_StaffRequest_Requester REFERENCES dbo.[User](UserId),
			EntityType VARCHAR(50) NOT NULL,
			ActionType VARCHAR(30) NOT NULL DEFAULT 'CREATE',
			TargetEntityId BIGINT NULL,
			Summary NVARCHAR(500) NOT NULL,
			PayloadJson NVARCHAR(MAX) NOT NULL,
			Status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
			ReviewedBy BIGINT NULL CONSTRAINT FK_StaffRequest_Reviewer REFERENCES dbo.[User](UserId),
			ReviewedDate DATETIME2(3) NULL,
			ReviewNote NVARCHAR(500) NULL,
			CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
			CONSTRAINT FK_StaffRequest_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
			CONSTRAINT CK_StaffRequest_Status CHECK (Status IN ('PENDING', 'ACCEPTED', 'REJECTED'))
		 );`,

		`IF OBJECT_ID('dbo.RevokedToken', 'U') IS NULL
		 CREATE TABLE dbo.RevokedToken (
			Jti VARCHAR(100) NOT NULL PRIMARY KEY,
			ExpiresAt DATETIME2(3) NOT NULL,
			RevokedAt DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
		 );`,

		`IF OBJECT_ID('dbo.AuditLog', 'U') IS NULL
		 CREATE TABLE dbo.AuditLog (
			AuditId BIGINT IDENTITY(1,1) PRIMARY KEY,
			TenantId BIGINT NOT NULL,
			UserId BIGINT NULL,
			TableName VARCHAR(100) NOT NULL,
			RecordId BIGINT NOT NULL,
			ActionType VARCHAR(20) NOT NULL,
			OldValues NVARCHAR(MAX) NULL,
			NewValues NVARCHAR(MAX) NULL,
			IpAddress VARCHAR(64) NULL,
			CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
		 );`,

		`IF COL_LENGTH('dbo.AuditLog', 'IpAddress') IS NULL
		 ALTER TABLE dbo.AuditLog ADD IpAddress VARCHAR(64) NULL;`,
	}

	for _, q := range queries {
		if _, err := db.Exec(q); err != nil {
			log.Printf("Peringatan bootstrap skema: %v", err)
		}
	}
}