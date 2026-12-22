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
