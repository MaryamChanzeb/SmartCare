using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using SmartClinicManagement.Persistence.Context;

namespace SmartClinicManagement.Persistence.Schema;

// The database schema is managed outside EF migrations, so the few
// additive changes the workflow features need are applied here at startup.
// Every step checks information_schema first, so this is safe to run on
// every start and on databases that were already upgraded by hand with
// Scripts/2026-12-workflow-upgrade.sql. Nothing is ever dropped or renamed.
public static class SchemaUpgrader
{
    public static async Task UpgradeAsync(ApplicationDbContext context, Action<string>? log = null)
    {
        var connection = context.Database.GetDbConnection();
        var openedHere = connection.State != ConnectionState.Open;

        if (openedHere)
            await connection.OpenAsync();

        try
        {
            // Medical record ↔ appointment link (visit traceability).
            if (!await ColumnExistsAsync(connection, "medicalrecords", "AppointmentID"))
            {
                await ExecAsync(connection, "ALTER TABLE medicalrecords ADD COLUMN AppointmentID INT NULL");
                log?.Invoke("Added medicalrecords.AppointmentID");
            }

            // Follow-up date set during consultation.
            if (!await ColumnExistsAsync(connection, "medicalrecords", "FollowUpDate"))
            {
                await ExecAsync(connection, "ALTER TABLE medicalrecords ADD COLUMN FollowUpDate DATE NULL");
                log?.Invoke("Added medicalrecords.FollowUpDate");
            }

            // Billing status enum: add Generated + PartiallyPaid, keep the existing values.
            var billStatusType = await ColumnTypeAsync(connection, "billings", "PaymentStatus");
            if (billStatusType != null &&
                billStatusType.StartsWith("enum", StringComparison.OrdinalIgnoreCase) &&
                !billStatusType.Contains("'PartiallyPaid'", StringComparison.OrdinalIgnoreCase))
            {
                await ExecAsync(connection,
                    "ALTER TABLE billings MODIFY COLUMN PaymentStatus " +
                    "ENUM('Generated','Pending','PartiallyPaid','Paid') NULL DEFAULT 'Pending'");
                log?.Invoke("Extended billings.PaymentStatus enum");
            }
        }
        finally
        {
            if (openedHere)
                await connection.CloseAsync();
        }
    }

    private static async Task<bool> ColumnExistsAsync(DbConnection connection, string table, string column) =>
        await ColumnTypeAsync(connection, table, column) != null;

    private static async Task<string?> ColumnTypeAsync(DbConnection connection, string table, string column)
    {
        await using var cmd = connection.CreateCommand();
        cmd.CommandText =
            "SELECT COLUMN_TYPE FROM information_schema.COLUMNS " +
            "WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(@t) AND LOWER(COLUMN_NAME) = LOWER(@c) LIMIT 1";

        var t = cmd.CreateParameter(); t.ParameterName = "@t"; t.Value = table; cmd.Parameters.Add(t);
        var c = cmd.CreateParameter(); c.ParameterName = "@c"; c.Value = column; cmd.Parameters.Add(c);

        var result = await cmd.ExecuteScalarAsync();
        return result == null || result is DBNull ? null : Convert.ToString(result);
    }

    private static async Task ExecAsync(DbConnection connection, string sql)
    {
        await using var cmd = connection.CreateCommand();
        cmd.CommandText = sql;
        await cmd.ExecuteNonQueryAsync();
    }
}
