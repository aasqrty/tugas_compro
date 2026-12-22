package config

import (
	"log"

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
	var tenantID int64
	if err := db.Get(&tenantID, `SELECT TOP 1 TenantId FROM dbo.Tenant WHERE TenantCode = 'DAUNAIR'`); err != nil {
		log.Printf("Peringatan: Tenant DAUNAIR belum ditemukan: %v", err)
		return
	}

	var count int
	_ = db.Get(&count, `SELECT COUNT(1) FROM dbo.[User] WHERE TenantId = @p1 AND Email = @p2`, tenantID, "admin@daunair.corp")
	if count > 0 {
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte("Admin123!"), 12)
	if err != nil {
		log.Printf("Gagal generate hash admin: %v", err)
		return
	}

	var userID int64
	err = db.Get(&userID, `
		INSERT INTO dbo.[User] (TenantId, Username, Email, PasswordHash, Status)
		OUTPUT INSERTED.UserId
		VALUES (@p1, @p2, @p3, @p4, 'ACTIVE')
	`, tenantID, "Admin Daun Air", "admin@daunair.corp", string(hash))
	if err != nil {
		log.Printf("Gagal membuat akun default admin: %v", err)
		return
	}

	_, err = db.Exec(`
		INSERT INTO dbo.UserRole (UserId, RoleId)
		SELECT @p1, RoleId FROM dbo.Role WHERE RoleCode = 'SUPER_ADMIN'
	`, userID)
	if err != nil {
		log.Printf("Gagal menetapkan role SUPER_ADMIN: %v", err)
		return
	}

	log.Println("Akun default SUPER_ADMIN berhasil dibuat: admin@daunair.corp / Admin123!")
}