-- =====================================================================
-- SmartCare: repair orphaned clinical records (December 2026)
--
-- Problem: the database had no foreign keys, and seed/manual SQL had
-- inserted rows pointing at patients/doctors that do not exist. A newly
-- registered patient could receive one of those IDs and "inherit"
-- someone else's medical history.
--
-- What this script does, in dependency order:
--   1. Re-keys two seed records that stored USER IDs where patient /
--      doctor IDs belong (verified 1:1 mapping, guarded by exact values).
--   2. Moves rows that cannot be re-attached into orphan_* archive
--      tables (exact copies) and removes them from the live tables.
--   3. Clears dangling optional links (set to NULL).
--
-- Safe to re-run: every step only touches rows that are still broken.
-- Restore an archived row with, for example:
--   INSERT INTO appointments SELECT * FROM orphan_appointments WHERE AppointmentID = 6;
--
-- Afterwards the API's SchemaUpgrader adds foreign keys so this cannot
-- happen again.
-- =====================================================================

USE UserManagementDb;

-- Archive tables (identical structure to the live tables) + a log.
CREATE TABLE IF NOT EXISTS orphan_patients       LIKE patients;
CREATE TABLE IF NOT EXISTS orphan_doctors        LIKE doctors;
CREATE TABLE IF NOT EXISTS orphan_appointments   LIKE appointments;
CREATE TABLE IF NOT EXISTS orphan_medicalrecords LIKE medicalrecords;
CREATE TABLE IF NOT EXISTS orphan_prescriptions  LIKE prescriptions;
CREATE TABLE IF NOT EXISTS orphan_billings       LIKE billings;
CREATE TABLE IF NOT EXISTS orphan_payments       LIKE payments;

CREATE TABLE IF NOT EXISTS orphan_archive_log (
  LogID      INT AUTO_INCREMENT PRIMARY KEY,
  TableName  VARCHAR(64)  NOT NULL,
  RowID      INT          NOT NULL,
  Reason     VARCHAR(255) NOT NULL,
  ArchivedOn DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

START TRANSACTION;

-- ---------------------------------------------------------------------
-- 1. Re-key records that stored user IDs instead of patient/doctor IDs.
--    Record 2: user 20 (Amna Jameel)  -> patient 6, user 16 (Dr. Fahad Khan)   -> doctor 4
--    Record 3: user 19 (Raza Ali)     -> patient 5, user 17 (Dr. Javeria Ali)  -> doctor 5
-- ---------------------------------------------------------------------
UPDATE medicalrecords m
JOIN patients p ON p.UserID = m.PatientID
JOIN doctors  d ON d.UserID = m.DoctorID
SET m.PatientID = p.PatientID,
    m.DoctorID  = d.DoctorID,
    m.UpdatedOn = NOW()
WHERE (m.RecordID, m.PatientID, m.DoctorID) IN ((2, 20, 16), (3, 19, 17))
  -- only while the stored values really are broken (not real patient/doctor IDs)
  AND NOT EXISTS (SELECT 1 FROM patients x WHERE x.PatientID = m.PatientID)
  AND NOT EXISTS (SELECT 1 FROM doctors  y WHERE y.DoctorID  = m.DoctorID);

-- ---------------------------------------------------------------------
-- 2a. Patients / doctors whose user account no longer exists.
-- ---------------------------------------------------------------------
INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'patients', p.PatientID, CONCAT('UserID ', p.UserID, ' does not exist')
FROM patients p LEFT JOIN users u ON u.UserID = p.UserID WHERE u.UserID IS NULL;
INSERT INTO orphan_patients SELECT p.* FROM patients p LEFT JOIN users u ON u.UserID = p.UserID WHERE u.UserID IS NULL;
DELETE p FROM patients p LEFT JOIN users u ON u.UserID = p.UserID WHERE u.UserID IS NULL;

INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'doctors', d.DoctorID, CONCAT('UserID ', d.UserID, ' does not exist')
FROM doctors d LEFT JOIN users u ON u.UserID = d.UserID WHERE u.UserID IS NULL;
INSERT INTO orphan_doctors SELECT d.* FROM doctors d LEFT JOIN users u ON u.UserID = d.UserID WHERE u.UserID IS NULL;
DELETE d FROM doctors d LEFT JOIN users u ON u.UserID = d.UserID WHERE u.UserID IS NULL;

-- ---------------------------------------------------------------------
-- 2b. Appointments for a patient or doctor that does not exist.
-- ---------------------------------------------------------------------
INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'appointments', a.AppointmentID,
       CONCAT('PatientID ', a.PatientID, ' / DoctorID ', a.DoctorID, ' does not exist')
FROM appointments a
LEFT JOIN patients p ON p.PatientID = a.PatientID
LEFT JOIN doctors  d ON d.DoctorID  = a.DoctorID
WHERE p.PatientID IS NULL OR d.DoctorID IS NULL;

INSERT INTO orphan_appointments
SELECT a.* FROM appointments a
LEFT JOIN patients p ON p.PatientID = a.PatientID
LEFT JOIN doctors  d ON d.DoctorID  = a.DoctorID
WHERE p.PatientID IS NULL OR d.DoctorID IS NULL;

DELETE a FROM appointments a
LEFT JOIN patients p ON p.PatientID = a.PatientID
LEFT JOIN doctors  d ON d.DoctorID  = a.DoctorID
WHERE p.PatientID IS NULL OR d.DoctorID IS NULL;

-- ---------------------------------------------------------------------
-- 2c. Medical records for a patient or doctor that does not exist.
-- ---------------------------------------------------------------------
INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'medicalrecords', m.RecordID,
       CONCAT('PatientID ', m.PatientID, ' / DoctorID ', m.DoctorID, ' does not exist')
FROM medicalrecords m
LEFT JOIN patients p ON p.PatientID = m.PatientID
LEFT JOIN doctors  d ON d.DoctorID  = m.DoctorID
WHERE p.PatientID IS NULL OR d.DoctorID IS NULL;

INSERT INTO orphan_medicalrecords
SELECT m.* FROM medicalrecords m
LEFT JOIN patients p ON p.PatientID = m.PatientID
LEFT JOIN doctors  d ON d.DoctorID  = m.DoctorID
WHERE p.PatientID IS NULL OR d.DoctorID IS NULL;

DELETE m FROM medicalrecords m
LEFT JOIN patients p ON p.PatientID = m.PatientID
LEFT JOIN doctors  d ON d.DoctorID  = m.DoctorID
WHERE p.PatientID IS NULL OR d.DoctorID IS NULL;

-- A record whose appointment is gone keeps its clinical content; only the link is cleared.
UPDATE medicalrecords m
LEFT JOIN appointments a ON a.AppointmentID = m.AppointmentID
SET m.AppointmentID = NULL
WHERE m.AppointmentID IS NOT NULL AND a.AppointmentID IS NULL;

-- ---------------------------------------------------------------------
-- 2d. Prescriptions whose medical record does not exist.
-- ---------------------------------------------------------------------
INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'prescriptions', x.PrescriptionID, CONCAT('RecordID ', x.RecordID, ' does not exist')
FROM prescriptions x LEFT JOIN medicalrecords m ON m.RecordID = x.RecordID WHERE m.RecordID IS NULL;
INSERT INTO orphan_prescriptions
SELECT x.* FROM prescriptions x LEFT JOIN medicalrecords m ON m.RecordID = x.RecordID WHERE m.RecordID IS NULL;
DELETE x FROM prescriptions x LEFT JOIN medicalrecords m ON m.RecordID = x.RecordID WHERE m.RecordID IS NULL;

-- ---------------------------------------------------------------------
-- 2e. Bills whose appointment does not exist, then their payments.
-- ---------------------------------------------------------------------
INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'billings', b.BillID, CONCAT('AppointmentID ', b.AppointmentID, ' does not exist')
FROM billings b LEFT JOIN appointments a ON a.AppointmentID = b.AppointmentID WHERE a.AppointmentID IS NULL;
INSERT INTO orphan_billings
SELECT b.* FROM billings b LEFT JOIN appointments a ON a.AppointmentID = b.AppointmentID WHERE a.AppointmentID IS NULL;
DELETE b FROM billings b LEFT JOIN appointments a ON a.AppointmentID = b.AppointmentID WHERE a.AppointmentID IS NULL;

INSERT INTO orphan_archive_log (TableName, RowID, Reason)
SELECT 'payments', y.PaymentID, CONCAT('BillID ', y.BillID, ' does not exist')
FROM payments y LEFT JOIN billings b ON b.BillID = y.BillID WHERE b.BillID IS NULL;
INSERT INTO orphan_payments
SELECT y.* FROM payments y LEFT JOIN billings b ON b.BillID = y.BillID WHERE b.BillID IS NULL;
DELETE y FROM payments y LEFT JOIN billings b ON b.BillID = y.BillID WHERE b.BillID IS NULL;

-- ---------------------------------------------------------------------
-- 3. Optional link to a doctor that no longer exists.
-- ---------------------------------------------------------------------
UPDATE patients p
LEFT JOIN doctors d ON d.DoctorID = p.PrimaryDoctorID
SET p.PrimaryDoctorID = NULL
WHERE p.PrimaryDoctorID IS NOT NULL AND d.DoctorID IS NULL;

COMMIT;

-- Summary
SELECT TableName, COUNT(*) AS ArchivedRows FROM orphan_archive_log GROUP BY TableName;
