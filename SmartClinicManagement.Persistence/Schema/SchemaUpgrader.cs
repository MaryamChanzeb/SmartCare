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

            await AddForeignKeysAsync(connection, log);
        }
        finally
        {
            if (openedHere)
                await connection.CloseAsync();
        }
    }

    // Referential integrity. The schema originally had no foreign keys, so
    // seed/manual SQL could leave rows pointing at patients or doctors that
    // don't exist — and a newly registered patient could then "inherit"
    // someone else's history. Each key is added only when its table has no
    // orphans; otherwise it is skipped with a warning that names the repair
    // script (Scripts/2026-12-repair-orphaned-records.sql).
    //
    // RESTRICT matches the app's soft-delete design: nothing in the app
    // hard-deletes these rows, so the keys only ever block bad data.
    private static readonly (string Name, string Table, string Column, string RefTable, string RefColumn, string OnDelete)[] ForeignKeys =
    {
        ("fk_patients_user",            "patients",       "UserID",          "users",          "UserID",        "RESTRICT"),
        ("fk_doctors_user",             "doctors",        "UserID",          "users",          "UserID",        "RESTRICT"),
        ("fk_patients_primary_doctor",  "patients",       "PrimaryDoctorID", "doctors",        "DoctorID",      "SET NULL"),
        ("fk_appointments_patient",     "appointments",   "PatientID",       "patients",       "PatientID",     "RESTRICT"),
        ("fk_appointments_doctor",      "appointments",   "DoctorID",        "doctors",        "DoctorID",      "RESTRICT"),
        ("fk_medicalrecords_patient",   "medicalrecords", "PatientID",       "patients",       "PatientID",     "RESTRICT"),
        ("fk_medicalrecords_doctor",    "medicalrecords", "DoctorID",        "doctors",        "DoctorID",      "RESTRICT"),
        ("fk_medicalrecords_appointment","medicalrecords","AppointmentID",   "appointments",   "AppointmentID", "SET NULL"),
        ("fk_prescriptions_record",     "prescriptions",  "RecordID",        "medicalrecords", "RecordID",      "RESTRICT"),
        ("fk_billings_appointment",     "billings",       "AppointmentID",   "appointments",   "AppointmentID", "RESTRICT"),
        ("fk_payments_bill",            "payments",       "BillID",          "billings",       "BillID",        "RESTRICT")
    };

    private static async Task AddForeignKeysAsync(DbConnection connection, Action<string>? log)
    {
        foreach (var fk in ForeignKeys)
        {
            if (await ForeignKeyExistsAsync(connection, fk.Table, fk.Name))
                continue;

            // Identifiers come from the constant table above, never from input.
            var orphans = Convert.ToInt64(await ScalarAsync(connection,
                $"SELECT COUNT(*) FROM `{fk.Table}` c LEFT JOIN `{fk.RefTable}` r ON r.`{fk.RefColumn}` = c.`{fk.Column}` " +
                $"WHERE c.`{fk.Column}` IS NOT NULL AND r.`{fk.RefColumn}` IS NULL"));

            if (orphans > 0)
            {
                log?.Invoke($"WARNING: {orphans} row(s) in {fk.Table}.{fk.Column} point to a missing {fk.RefTable} row; " +
                            $"foreign key {fk.Name} not added. Run Scripts/2026-12-repair-orphaned-records.sql.");
                continue;
            }

            await ExecAsync(connection,
                $"ALTER TABLE `{fk.Table}` ADD CONSTRAINT `{fk.Name}` FOREIGN KEY (`{fk.Column}`) " +
                $"REFERENCES `{fk.RefTable}` (`{fk.RefColumn}`) ON DELETE {fk.OnDelete} ON UPDATE CASCADE");

            log?.Invoke($"Added foreign key {fk.Name}");
        }
    }

    private static async Task<bool> ForeignKeyExistsAsync(DbConnection connection, string table, string name)
    {
        await using var cmd = connection.CreateCommand();
        cmd.CommandText =
            "SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS " +
            "WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(@t) " +
            "AND CONSTRAINT_TYPE = 'FOREIGN KEY' AND LOWER(CONSTRAINT_NAME) = LOWER(@n)";

        var t = cmd.CreateParameter(); t.ParameterName = "@t"; t.Value = table; cmd.Parameters.Add(t);
        var n = cmd.CreateParameter(); n.ParameterName = "@n"; n.Value = name; cmd.Parameters.Add(n);

        return Convert.ToInt64(await cmd.ExecuteScalarAsync()) > 0;
    }

    private static async Task<object?> ScalarAsync(DbConnection connection, string sql)
    {
        await using var cmd = connection.CreateCommand();
        cmd.CommandText = sql;
        return await cmd.ExecuteScalarAsync();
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
