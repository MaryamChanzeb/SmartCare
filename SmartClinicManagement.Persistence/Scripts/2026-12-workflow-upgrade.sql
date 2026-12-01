-- SmartCare workflow upgrade (December 2026)
--
-- The API applies these changes automatically at startup
-- (Persistence/Schema/SchemaUpgrader.cs), only when they are missing.
-- This script is the same change for running by hand, e.g. on a
-- production database where the app user has no ALTER permission.
-- All changes are additive: no data is removed or rewritten.

USE UserManagementDb;

-- 1. Link each medical record to the appointment (visit) it belongs to.
ALTER TABLE medicalrecords ADD COLUMN AppointmentID INT NULL;

-- 2. Follow-up date set by the doctor during consultation.
ALTER TABLE medicalrecords ADD COLUMN FollowUpDate DATE NULL;

-- 3. Billing states: Generated -> Pending -> Paid, or -> PartiallyPaid -> Paid.
ALTER TABLE billings
  MODIFY COLUMN PaymentStatus ENUM('Generated','Pending','PartiallyPaid','Paid') NULL DEFAULT 'Pending';
