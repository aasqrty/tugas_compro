USE PMS_CORE;
GO

-- 1. Pastikan role ADMIN dan STAFF tersedia di dbo.Role
IF NOT EXISTS (SELECT 1 FROM dbo.Role WHERE RoleCode = 'ADMIN')
BEGIN
    INSERT INTO dbo.Role (RoleCode, RoleName, Description)
    VALUES ('ADMIN', 'Administrator', 'Akses penuh seluruh properti, keuangan, master data, dan persetujuan request');
END
GO

IF NOT EXISTS (SELECT 1 FROM dbo.Role WHERE RoleCode = 'STAFF')
BEGIN
    INSERT INTO dbo.Role (RoleCode, RoleName, Description)
    VALUES ('STAFF', 'Operational Staff', 'Akses operasional terbatas pada satu properti penugasan dengan mekanisme approval');
END
GO

-- 2. Pastikan kolom AssignedPropertyId tersedia pada dbo.[User]
IF COL_LENGTH('dbo.[User]', 'AssignedPropertyId') IS NULL
BEGIN
    ALTER TABLE dbo.[User]
    ADD AssignedPropertyId BIGINT NULL;
END
GO

-- 3. Pastikan kolom ImageUrl tersedia pada dbo.Complaint
IF COL_LENGTH('dbo.Complaint', 'ImageUrl') IS NULL
BEGIN
    ALTER TABLE dbo.Complaint
    ADD ImageUrl NVARCHAR(500) NULL;
END
GO

-- 4. Pastikan tabel dbo.StaffRequest tersedia
IF OBJECT_ID('dbo.StaffRequest', 'U') IS NULL
BEGIN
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
    );
END
GO
