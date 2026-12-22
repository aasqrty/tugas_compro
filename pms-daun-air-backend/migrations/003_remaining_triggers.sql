IF OBJECT_ID('dbo.trg_MaintenanceRequest_LogStatusChange', 'TR') IS NOT NULL
    DROP TRIGGER dbo.trg_MaintenanceRequest_LogStatusChange;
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

IF OBJECT_ID('dbo.trg_AuditLog_PreventTamper', 'TR') IS NOT NULL
    DROP TRIGGER dbo.trg_AuditLog_PreventTamper;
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
