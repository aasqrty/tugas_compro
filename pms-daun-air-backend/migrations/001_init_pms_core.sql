IF DB_ID('PMS_CORE') IS NULL
BEGIN
    CREATE DATABASE PMS_CORE;
END
GO

USE PMS_CORE;
GO

-- ============================================================================
-- DOMAIN 0 & 1: SAAS TENANT ROOT & GLOBAL REFERENCE TABLES
-- ============================================================================
CREATE TABLE dbo.Tenant (
    TenantId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantCode VARCHAR(50) NOT NULL CONSTRAINT UQ_Tenant_Code UNIQUE,
    TenantName VARCHAR(150) NOT NULL,
    Email VARCHAR(150) NOT NULL,
    Phone VARCHAR(30) NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL
);

CREATE TABLE dbo.Role (
    RoleId BIGINT IDENTITY(1,1) PRIMARY KEY,
    RoleCode VARCHAR(50) NOT NULL CONSTRAINT UQ_Role_Code UNIQUE,
    RoleName VARCHAR(100) NOT NULL,
    Description NVARCHAR(255) NULL
);

CREATE TABLE dbo.PropertyType (
    PropertyTypeId BIGINT IDENTITY(1,1) PRIMARY KEY,
    PropertyTypeCode VARCHAR(50) NOT NULL CONSTRAINT UQ_PropertyType_Code UNIQUE,
    PropertyTypeName VARCHAR(100) NOT NULL,
    Description NVARCHAR(500) NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.UnitType (
    UnitTypeId BIGINT IDENTITY(1,1) PRIMARY KEY,
    UnitTypeCode VARCHAR(50) NOT NULL CONSTRAINT UQ_UnitType_Code UNIQUE,
    UnitTypeName VARCHAR(100) NOT NULL,
    Description NVARCHAR(500) NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.FacilityType (
    FacilityTypeId BIGINT IDENTITY(1,1) PRIMARY KEY,
    FacilityTypeCode VARCHAR(50) NOT NULL CONSTRAINT UQ_FacilityType_Code UNIQUE,
    FacilityTypeName VARCHAR(100) NOT NULL,
    Description NVARCHAR(500) NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.ComplaintCategory (
    ComplaintCategoryId BIGINT IDENTITY(1,1) PRIMARY KEY,
    CategoryCode VARCHAR(50) NOT NULL CONSTRAINT UQ_ComplaintCategory_Code UNIQUE,
    CategoryName VARCHAR(100) NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.ExpenseCategory (
    ExpenseCategoryId BIGINT IDENTITY(1,1) PRIMARY KEY,
    CategoryCode VARCHAR(50) NOT NULL CONSTRAINT UQ_ExpenseCategory_Code UNIQUE,
    CategoryName VARCHAR(100) NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.PaymentMethod (
    PaymentMethodId BIGINT IDENTITY(1,1) PRIMARY KEY,
    MethodCode VARCHAR(50) NOT NULL CONSTRAINT UQ_PaymentMethod_Code UNIQUE,
    MethodName VARCHAR(100) NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.NotificationType (
    NotificationTypeId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TypeCode VARCHAR(50) NOT NULL CONSTRAINT UQ_NotificationType_Code UNIQUE,
    TypeName VARCHAR(100) NOT NULL
);

CREATE TABLE dbo.NotificationChannel (
    ChannelId BIGINT IDENTITY(1,1) PRIMARY KEY,
    ChannelCode VARCHAR(50) NOT NULL CONSTRAINT UQ_NotificationChannel_Code UNIQUE,
    ChannelName VARCHAR(100) NOT NULL
);

-- ============================================================================
-- DOMAIN 2: PROPERTY HIERARCHY (COMPOSITE FK MULTI-TENANT)
-- ============================================================================
CREATE TABLE dbo.Property (
    PropertyId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL CONSTRAINT FK_Property_Tenant REFERENCES dbo.Tenant(TenantId),
    PropertyTypeId BIGINT NOT NULL CONSTRAINT FK_Property_PropertyType REFERENCES dbo.PropertyType(PropertyTypeId),
    PropertyCode VARCHAR(50) NOT NULL,
    PropertyName VARCHAR(150) NOT NULL,
    AddressLine NVARCHAR(500) NOT NULL,
    City VARCHAR(100) NOT NULL,
    Latitude DECIMAL(10,7) NULL,
    Longitude DECIMAL(10,7) NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT UQ_Property_Tenant_Code UNIQUE (TenantId, PropertyCode),
    CONSTRAINT UQ_Property_Id_Tenant UNIQUE (PropertyId, TenantId)
);

CREATE TABLE dbo.Building (
    BuildingId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    BuildingCode VARCHAR(50) NOT NULL,
    BuildingName VARCHAR(150) NOT NULL,
    FloorCount INT NOT NULL DEFAULT 1,
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Building_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT UQ_Building_Property_Code UNIQUE (PropertyId, BuildingCode),
    CONSTRAINT UQ_Building_Id_Tenant UNIQUE (BuildingId, TenantId)
);

CREATE TABLE dbo.Unit (
    UnitId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    BuildingId BIGINT NULL,
    UnitTypeId BIGINT NOT NULL CONSTRAINT FK_Unit_UnitType REFERENCES dbo.UnitType(UnitTypeId),
    UnitCode VARCHAR(50) NOT NULL,
    Floor INT NOT NULL DEFAULT 1,
    Capacity INT NOT NULL DEFAULT 1,
    BaseRent DECIMAL(18,2) NOT NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'AVAILABLE',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Unit_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT FK_Unit_Building FOREIGN KEY (BuildingId, TenantId) REFERENCES dbo.Building(BuildingId, TenantId),
    CONSTRAINT UQ_Unit_Property_Code UNIQUE (PropertyId, UnitCode),
    CONSTRAINT UQ_Unit_Id_Tenant UNIQUE (UnitId, TenantId),
    CONSTRAINT CK_Unit_Status CHECK (Status IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'))
);

-- ============================================================================
-- DOMAIN 3 & 4: CUSTOMER, USER, AUTHENTICATION & RBAC
-- ============================================================================
CREATE TABLE dbo.Customer (
    CustomerId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL CONSTRAINT FK_Customer_Tenant REFERENCES dbo.Tenant(TenantId),
    CustomerCode VARCHAR(50) NOT NULL,
    FullName VARCHAR(150) NOT NULL,
    IdentityType VARCHAR(30) NOT NULL,
    IdentityNumber VARCHAR(100) NOT NULL,
    Email VARCHAR(150) NULL,
    Phone VARCHAR(30) NOT NULL,
    Address NVARCHAR(500) NULL,
    CustomerType VARCHAR(30) NOT NULL DEFAULT 'TENANT',
    Status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT UQ_Customer_Tenant_Code UNIQUE (TenantId, CustomerCode),
    CONSTRAINT UQ_Customer_Tenant_Identity UNIQUE (TenantId, IdentityNumber),
    CONSTRAINT UQ_Customer_Id_Tenant UNIQUE (CustomerId, TenantId)
);

CREATE TABLE dbo.EmergencyContact (
    ContactId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    CustomerId BIGINT NOT NULL,
    ContactName VARCHAR(150) NOT NULL,
    Relationship VARCHAR(50) NOT NULL,
    Phone VARCHAR(30) NOT NULL,
    Priority INT NOT NULL DEFAULT 1,
    IsActive BIT NOT NULL DEFAULT 1,
    CONSTRAINT FK_EmergencyContact_Customer FOREIGN KEY (CustomerId, TenantId) REFERENCES dbo.Customer(CustomerId, TenantId)
);

CREATE TABLE dbo.[User] (
    UserId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL CONSTRAINT FK_User_Tenant REFERENCES dbo.Tenant(TenantId),
    CustomerId BIGINT NULL,
    Username VARCHAR(100) NOT NULL,
    Email VARCHAR(150) NOT NULL,
    PasswordHash VARCHAR(500) NOT NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    LastLoginDate DATETIME2(3) NULL,
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_User_Customer FOREIGN KEY (CustomerId, TenantId) REFERENCES dbo.Customer(CustomerId, TenantId),
    CONSTRAINT UQ_User_Tenant_Email UNIQUE (TenantId, Email)
);

CREATE TABLE dbo.UserRole (
    UserId BIGINT NOT NULL CONSTRAINT FK_UserRole_User REFERENCES dbo.[User](UserId),
    RoleId BIGINT NOT NULL CONSTRAINT FK_UserRole_Role REFERENCES dbo.Role(RoleId),
    AssignedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT PK_UserRole PRIMARY KEY (UserId, RoleId)
);

-- ============================================================================
-- DOMAIN 5: FACILITY & ASSET
-- ============================================================================
CREATE TABLE dbo.Facility (
    FacilityId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    UnitId BIGINT NULL,
    FacilityTypeId BIGINT NOT NULL CONSTRAINT FK_Facility_FacilityType REFERENCES dbo.FacilityType(FacilityTypeId),
    FacilityName VARCHAR(150) NOT NULL,
    Description NVARCHAR(500) NULL,
    Condition VARCHAR(50) NOT NULL DEFAULT 'GOOD',
    IsActive BIT NOT NULL DEFAULT 1,
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Facility_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT FK_Facility_Unit FOREIGN KEY (UnitId, TenantId) REFERENCES dbo.Unit(UnitId, TenantId),
    CONSTRAINT UQ_Facility_Id_Tenant UNIQUE (FacilityId, TenantId)
);

CREATE TABLE dbo.Asset (
    AssetId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    UnitId BIGINT NULL,
    AssetCode VARCHAR(50) NOT NULL,
    AssetName VARCHAR(150) NOT NULL,
    SerialNumber VARCHAR(100) NULL,
    PurchaseDate DATE NULL,
    PurchaseCost DECIMAL(18,2) NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_Asset_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId)
);

-- ============================================================================
-- DOMAIN 6: RENTAL CONTRACT, STAY & BOOKING
-- ============================================================================
CREATE TABLE dbo.RentalContract (
    ContractId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    UnitId BIGINT NOT NULL,
    ContractNumber VARCHAR(50) NOT NULL,
    StartDate DATE NOT NULL,
    EndDate DATE NOT NULL,
    RentAmount DECIMAL(18,2) NOT NULL,
    DepositAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    PaymentFrequency VARCHAR(30) NOT NULL DEFAULT 'MONTHLY',
    PaymentDueDay INT NOT NULL DEFAULT 1,
    Status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Contract_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT FK_Contract_Unit FOREIGN KEY (UnitId, TenantId) REFERENCES dbo.Unit(UnitId, TenantId),
    CONSTRAINT UQ_Contract_Tenant_Number UNIQUE (TenantId, ContractNumber),
    CONSTRAINT UQ_Contract_Id_Tenant UNIQUE (ContractId, TenantId),
    CONSTRAINT CK_Contract_Date CHECK (EndDate >= StartDate),
    CONSTRAINT CK_Contract_RentAmount CHECK (RentAmount > 0),
    CONSTRAINT CK_Contract_Status CHECK (Status IN ('DRAFT', 'ACTIVE', 'EXPIRED', 'VOID', 'TERMINATED'))
);

CREATE TABLE dbo.ContractCustomer (
    ContractId BIGINT NOT NULL,
    CustomerId BIGINT NOT NULL,
    TenantId BIGINT NOT NULL,
    IsPrimary BIT NOT NULL DEFAULT 0,
    JoinedDate DATE NOT NULL DEFAULT CAST(SYSDATETIME() AS DATE),
    CONSTRAINT PK_ContractCustomer PRIMARY KEY (ContractId, CustomerId),
    CONSTRAINT FK_ContractCustomer_Contract FOREIGN KEY (ContractId, TenantId) REFERENCES dbo.RentalContract(ContractId, TenantId),
    CONSTRAINT FK_ContractCustomer_Customer FOREIGN KEY (CustomerId, TenantId) REFERENCES dbo.Customer(CustomerId, TenantId)
);

CREATE TABLE dbo.Stay (
    StayId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    ContractId BIGINT NOT NULL,
    CustomerId BIGINT NOT NULL,
    UnitId BIGINT NOT NULL,
    CheckInDate DATETIME2(3) NOT NULL,
    CheckOutDate DATETIME2(3) NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Stay_ContractCustomer FOREIGN KEY (ContractId, CustomerId) REFERENCES dbo.ContractCustomer(ContractId, CustomerId),
    CONSTRAINT FK_Stay_Unit FOREIGN KEY (UnitId, TenantId) REFERENCES dbo.Unit(UnitId, TenantId),
    CONSTRAINT CK_Stay_Date CHECK (CheckOutDate IS NULL OR CheckOutDate >= CheckInDate),
    CONSTRAINT CK_Stay_Status CHECK (Status IN ('PENDING_CHECKIN', 'ACTIVE', 'CHECKED_OUT', 'CANCELLED'))
);

CREATE TABLE dbo.Booking (
    BookingId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    UnitId BIGINT NOT NULL,
    CustomerId BIGINT NOT NULL,
    CheckInPlan DATE NOT NULL,
    CheckOutPlan DATE NOT NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_Booking_Unit FOREIGN KEY (UnitId, TenantId) REFERENCES dbo.Unit(UnitId, TenantId)
);

-- ============================================================================
-- DOMAIN 7: BILLING & FINANCIAL TRANSACTIONS
-- ============================================================================
CREATE TABLE dbo.Invoice (
    InvoiceId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    ContractId BIGINT NULL,
    CustomerId BIGINT NOT NULL,
    InvoiceNumber VARCHAR(50) NOT NULL,
    InvoiceDate DATE NOT NULL,
    DueDate DATE NOT NULL,
    SubTotal DECIMAL(18,2) NOT NULL DEFAULT 0,
    TaxAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    DiscountAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    TotalAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    PaidAmount DECIMAL(18,2) NOT NULL DEFAULT 0,
    BalanceAmount AS (TotalAmount - PaidAmount) PERSISTED,
    Status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Invoice_Contract FOREIGN KEY (ContractId, TenantId) REFERENCES dbo.RentalContract(ContractId, TenantId),
    CONSTRAINT FK_Invoice_Customer FOREIGN KEY (CustomerId, TenantId) REFERENCES dbo.Customer(CustomerId, TenantId),
    CONSTRAINT UQ_Invoice_Tenant_Number UNIQUE (TenantId, InvoiceNumber),
    CONSTRAINT UQ_Invoice_Id_Tenant UNIQUE (InvoiceId, TenantId),
    CONSTRAINT CK_Invoice_DueDate CHECK (DueDate >= InvoiceDate),
    CONSTRAINT CK_Invoice_PaidNotExceedTotal CHECK (PaidAmount <= TotalAmount),
    CONSTRAINT CK_Invoice_Status CHECK (Status IN ('DRAFT', 'ISSUED', 'PAID', 'VOID', 'OVERDUE'))
);

CREATE TABLE dbo.InvoiceDetail (
    DetailId BIGINT IDENTITY(1,1) PRIMARY KEY,
    InvoiceId BIGINT NOT NULL,
    TenantId BIGINT NOT NULL,
    ItemDescription VARCHAR(255) NOT NULL,
    Quantity INT NOT NULL DEFAULT 1,
    UnitPrice DECIMAL(18,2) NOT NULL,
    Amount AS (Quantity * UnitPrice) PERSISTED,
    CONSTRAINT FK_InvoiceDetail_Invoice FOREIGN KEY (InvoiceId, TenantId) REFERENCES dbo.Invoice(InvoiceId, TenantId),
    CONSTRAINT CK_InvoiceDetail_Quantity CHECK (Quantity > 0),
    CONSTRAINT CK_InvoiceDetail_UnitPrice CHECK (UnitPrice >= 0)
);

CREATE TABLE dbo.Payment (
    PaymentId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    InvoiceId BIGINT NOT NULL,
    PaymentMethodId BIGINT NOT NULL CONSTRAINT FK_Payment_Method REFERENCES dbo.PaymentMethod(PaymentMethodId),
    PaymentNumber VARCHAR(50) NOT NULL,
    PaymentDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    Amount DECIMAL(18,2) NOT NULL,
    ReferenceNo VARCHAR(100) NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'VERIFIED',
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CONSTRAINT FK_Payment_Invoice FOREIGN KEY (InvoiceId, TenantId) REFERENCES dbo.Invoice(InvoiceId, TenantId)
);

-- ============================================================================
-- DOMAIN 8 & 9: MAINTENANCE & COMPLAINT MANAGEMENT
-- ============================================================================
CREATE TABLE dbo.MaintenanceRequest (
    RequestId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    UnitId BIGINT NULL,
    FacilityId BIGINT NULL,
    RequestNumber VARCHAR(50) NOT NULL,
    Description NVARCHAR(MAX) NOT NULL,
    Priority VARCHAR(30) NOT NULL DEFAULT 'NORMAL',
    Status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
    EstimatedCost DECIMAL(18,2) NULL,
    ActualCost DECIMAL(18,2) NULL,
    CompletedDate DATETIME2(3) NULL,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Maintenance_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT FK_Maintenance_Unit FOREIGN KEY (UnitId, TenantId) REFERENCES dbo.Unit(UnitId, TenantId),
    CONSTRAINT FK_Maintenance_Facility FOREIGN KEY (FacilityId, TenantId) REFERENCES dbo.Facility(FacilityId, TenantId),
    CONSTRAINT UQ_Maintenance_Tenant_Number UNIQUE (TenantId, RequestNumber),
    CONSTRAINT CK_Maintenance_CompletedDate CHECK (CompletedDate IS NULL OR CompletedDate >= CreatedDate),
    CONSTRAINT CK_Maintenance_Status CHECK (Status IN ('SUBMITTED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED', 'CANCELLED'))
);

CREATE TABLE dbo.MaintenanceAttachment (
    AttachmentId BIGINT IDENTITY(1,1) PRIMARY KEY,
    RequestId BIGINT NOT NULL CONSTRAINT FK_MaintAttach_Request REFERENCES dbo.MaintenanceRequest(RequestId),
    TenantId BIGINT NOT NULL,
    FileUrl NVARCHAR(500) NOT NULL,
    UploadedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE dbo.MaintenanceStatusHistory (
    HistoryId BIGINT IDENTITY(1,1) PRIMARY KEY,
    RequestId BIGINT NOT NULL CONSTRAINT FK_MaintHistory_Request REFERENCES dbo.MaintenanceRequest(RequestId),
    TenantId BIGINT NOT NULL,
    OldStatus VARCHAR(30) NULL,
    NewStatus VARCHAR(30) NOT NULL,
    ChangedBy BIGINT NOT NULL,
    ChangedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE dbo.Complaint (
    ComplaintId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    ComplaintCategoryId BIGINT NOT NULL CONSTRAINT FK_Complaint_Category REFERENCES dbo.ComplaintCategory(ComplaintCategoryId),
    ReporterCustomerId BIGINT NOT NULL,
    ComplaintNumber VARCHAR(50) NOT NULL,
    Subject VARCHAR(200) NOT NULL,
    Description NVARCHAR(MAX) NOT NULL,
    Severity VARCHAR(30) NOT NULL DEFAULT 'MEDIUM',
    Status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    InvestigationNotes NVARCHAR(MAX) NULL,
    ResolutionSummary NVARCHAR(MAX) NULL,
    ResolvedDate DATETIME2(3) NULL,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Complaint_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT FK_Complaint_Customer FOREIGN KEY (ReporterCustomerId, TenantId) REFERENCES dbo.Customer(CustomerId, TenantId),
    CONSTRAINT UQ_Complaint_Tenant_Number UNIQUE (TenantId, ComplaintNumber),
    CONSTRAINT CK_Complaint_ResolvedDate CHECK (ResolvedDate IS NULL OR (Status = 'RESOLVED' AND ResolvedDate >= CreatedDate))
);

CREATE TABLE dbo.ComplaintAttachment (
    AttachmentId BIGINT IDENTITY(1,1) PRIMARY KEY,
    ComplaintId BIGINT NOT NULL CONSTRAINT FK_ComplaintAttach_Complaint REFERENCES dbo.Complaint(ComplaintId),
    TenantId BIGINT NOT NULL,
    FileUrl NVARCHAR(500) NOT NULL,
    UploadedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

-- ============================================================================
-- DOMAIN 10 - 14: EXPENSE, DOCUMENTS, AUDIT & SAAS EXPANSION TABLES
-- ============================================================================
CREATE TABLE dbo.Expense (
    ExpenseId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    ExpenseCategoryId BIGINT NOT NULL CONSTRAINT FK_Expense_Category REFERENCES dbo.ExpenseCategory(ExpenseCategoryId),
    Amount DECIMAL(18,2) NOT NULL,
    ExpenseDate DATE NOT NULL,
    Description NVARCHAR(500) NOT NULL,
    Status VARCHAR(30) NOT NULL DEFAULT 'POSTED',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME(),
    CreatedBy BIGINT NULL,
    ModifiedDate DATETIME2(3) NULL,
    ModifiedBy BIGINT NULL,
    CONSTRAINT FK_Expense_Property FOREIGN KEY (PropertyId, TenantId) REFERENCES dbo.Property(PropertyId, TenantId),
    CONSTRAINT CK_Expense_Amount CHECK (Amount > 0)
);

CREATE TABLE dbo.Document (
    DocumentId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL CONSTRAINT FK_Document_Tenant REFERENCES dbo.Tenant(TenantId),
    EntityType VARCHAR(50) NOT NULL,
    EntityId BIGINT NOT NULL,
    FileName NVARCHAR(255) NOT NULL,
    FileUrl NVARCHAR(500) NOT NULL,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE dbo.AuditLog (
    AuditId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    UserId BIGINT NULL,
    TableName VARCHAR(100) NOT NULL,
    RecordId BIGINT NOT NULL,
    ActionType VARCHAR(20) NOT NULL,
    OldValues NVARCHAR(MAX) NULL,
    NewValues NVARCHAR(MAX) NULL,
    CreatedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE dbo.Meter (
    MeterId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NOT NULL,
    UnitId BIGINT NULL,
    MeterCode VARCHAR(50) NOT NULL,
    MeterType VARCHAR(30) NOT NULL
);

CREATE TABLE dbo.MeterReading (
    ReadingId BIGINT IDENTITY(1,1) PRIMARY KEY,
    MeterId BIGINT NOT NULL CONSTRAINT FK_MeterReading_Meter REFERENCES dbo.Meter(MeterId),
    TenantId BIGINT NOT NULL,
    ReadingValue DECIMAL(18,2) NOT NULL,
    ReadingDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE dbo.Notification (
    NotificationId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    NotificationTypeId BIGINT NOT NULL CONSTRAINT FK_Notification_Type REFERENCES dbo.NotificationType(NotificationTypeId),
    ChannelId BIGINT NOT NULL CONSTRAINT FK_Notification_Channel REFERENCES dbo.NotificationChannel(ChannelId),
    Recipient NVARCHAR(150) NOT NULL,
    Message NVARCHAR(MAX) NOT NULL,
    SentDate DATETIME2(3) NULL
);

CREATE TABLE dbo.Announcement (
    AnnouncementId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    PropertyId BIGINT NULL,
    Title NVARCHAR(200) NOT NULL,
    Content NVARCHAR(MAX) NOT NULL,
    PublishedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);

CREATE TABLE dbo.AiToolExecutionLog (
    LogId BIGINT IDENTITY(1,1) PRIMARY KEY,
    TenantId BIGINT NOT NULL,
    ToolName VARCHAR(100) NOT NULL,
    Payload NVARCHAR(MAX) NULL,
    ExecutedDate DATETIME2(3) NOT NULL DEFAULT SYSDATETIME()
);
GO

-- ============================================================================
-- TRIGGERS (SDD v1.0 BAB 3.3 & 4.5)
-- ============================================================================
CREATE TRIGGER trg_RentalContract_PreventOverlap
ON dbo.RentalContract
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF EXISTS (
        SELECT 1
        FROM dbo.RentalContract rc
        INNER JOIN inserted i ON rc.UnitId = i.UnitId
            AND rc.TenantId = i.TenantId
        WHERE rc.ContractId <> i.ContractId
            AND rc.Status = 'ACTIVE'
            AND i.Status = 'ACTIVE'
            AND rc.StartDate <= i.EndDate
            AND rc.EndDate >= i.StartDate
    )
    BEGIN
        RAISERROR('Unit is already contracted for an overlapping period.', 16, 1);
        ROLLBACK TRANSACTION;
        RETURN;
    END
END;
GO

CREATE TRIGGER trg_MaintenanceRequest_LogStatusChange
ON dbo.MaintenanceRequest
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF UPDATE(Status)
    BEGIN
        INSERT INTO dbo.MaintenanceStatusHistory (
            RequestId, TenantId, OldStatus, NewStatus, ChangedBy, ChangedDate
        )
        SELECT
            i.RequestId, i.TenantId, d.Status, i.Status,
            COALESCE(i.ModifiedBy, 1), SYSDATETIME()
        FROM inserted i
        INNER JOIN deleted d ON i.RequestId = d.RequestId
        WHERE i.Status <> d.Status;
    END
END;
GO

CREATE TRIGGER trg_AuditLog_PreventTamper
ON dbo.AuditLog
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    RAISERROR('AuditLog records are immutable and cannot be updated or deleted.', 16, 1);
    ROLLBACK TRANSACTION;
END;
GO

-- ============================================================================
-- SEED DATA AWAL (TENANT #1 DAUN AIR CORP. & MASTER LOOKUP)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM dbo.Tenant WHERE TenantCode = 'DAUNAIR')
BEGIN
    INSERT INTO dbo.Tenant (TenantCode, TenantName, Email, Phone, Status)
    VALUES ('DAUNAIR', 'Daun Air Corp.', 'admin@daunair.corp', '081200000001', 'ACTIVE');
END

IF NOT EXISTS (SELECT 1 FROM dbo.Role)
BEGIN
    INSERT INTO dbo.Role (RoleCode, RoleName, Description) VALUES
    ('SUPER_ADMIN', 'Super Administrator', 'Akses penuh seluruh konfigurasi dan operasional tenant'),
    ('PROPERTY_ADMIN', 'Property Administrator', 'Akses operasional properti, kontrak, dan invoice'),
    ('STAFF_OPERATIONAL', 'Operational Staff', 'Akses penanganan keluhan dan tiket pemeliharaan');
END

IF NOT EXISTS (SELECT 1 FROM dbo.PropertyType)
BEGIN
    INSERT INTO dbo.PropertyType (PropertyTypeCode, PropertyTypeName, Description) VALUES
    ('KOS', 'Rumah Kos', 'Hunian sewa kamar bulanan/tahunan'),
    ('VILLA', 'Villa', 'Properti tapak unit tunggal atau klaster'),
    ('GUESTHOUSE', 'Guest House', 'Penginapan harian/bulanan');
END

IF NOT EXISTS (SELECT 1 FROM dbo.UnitType)
BEGIN
    INSERT INTO dbo.UnitType (UnitTypeCode, UnitTypeName, Description) VALUES
    ('STD', 'Standard', 'Kamar tipe standar'),
    ('DLX', 'Deluxe', 'Kamar tipe deluxe dengan fasilitas lengkap'),
    ('VIP', 'VIP Suite', 'Kamar luas dengan fasilitas premium');
END

IF NOT EXISTS (SELECT 1 FROM dbo.FacilityType)
BEGIN
    INSERT INTO dbo.FacilityType (FacilityTypeCode, FacilityTypeName, Description) VALUES
    ('INTERNET', 'Internet & Wi-Fi', 'Koneksi jaringan internet'),
    ('COOLING', 'Pendingin Ruangan', 'AC atau kipas angin'),
    ('FURNITURE', 'Furnitur', 'Kasur, lemari, meja belajar'),
    ('SANITATION', 'Sanitasi', 'Kamar mandi dalam, water heater'),
    ('SECURITY', 'Keamanan', 'CCTV dan akses gerbang');
END

IF NOT EXISTS (SELECT 1 FROM dbo.ComplaintCategory)
BEGIN
    INSERT INTO dbo.ComplaintCategory (CategoryCode, CategoryName) VALUES
    ('FACILITY', 'Kerusakan Fasilitas'),
    ('NOISE', 'Kebisingan & Ketertiban'),
    ('CLEANLINESS', 'Kebersihan Area'),
    ('BILLING', 'Administrasi & Tagihan');
END

IF NOT EXISTS (SELECT 1 FROM dbo.ExpenseCategory)
BEGIN
    INSERT INTO dbo.ExpenseCategory (CategoryCode, CategoryName) VALUES
    ('ELECTRICITY', 'Listrik & Air'),
    ('MAINTENANCE', 'Perbaikan & Perawatan'),
    ('CLEANING', 'Kebersihan & Keamanan'),
    ('INTERNET_BILL', 'Tagihan Internet Properti');
END
GO