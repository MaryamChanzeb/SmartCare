using SmartClinicManagement.Application.DTOs.MedicalRecords;

namespace SmartClinicManagement.Application.Interfaces;

public interface IMedicalRecordService
{
    Task CreateMedicalRecordAsync(CreateMedicalRecordDto dto);

    Task UpdateMedicalRecordAsync(int id, UpdateMedicalRecordDto dto);

    Task<MedicalRecordDto?> GetRecordByIdAsync(int id);

    Task<List<MedicalRecordDto>> GetPatientHistoryAsync(int patientId);

    Task<List<MedicalRecordDto>> GetDoctorRecordsAsync(int doctorId);

    // All non-deleted records — a medical record only ever exists after a
    // checkup/appointment is completed, so this is effectively "all
    // completed checkup records." Used by Receptionist/Admin.
    Task<List<MedicalRecordDto>> GetAllRecordsAsync();
}

// Resolves "who is the caller" for record-level access checks, so a
// Patient can only reach their own clinical data and a Doctor only the
// patients they actually treat.
public interface IClinicAccessService
{
    Task<int?> GetPatientIdForUserAsync(int userId);

    Task<int?> GetDoctorIdForUserAsync(int userId);

    // Throws AccessDeniedException when the caller may not see this patient.
    Task EnsureCanAccessPatientAsync(string? role, int userId, int patientId);

    // Throws AccessDeniedException when the caller may not see this record.
    Task EnsureCanAccessRecordAsync(string? role, int userId, int recordId);
}

// Doctor consultation (proposal module 5): turns a checked-in appointment
// into a medical record + prescriptions + generated bill in one step.
public interface IConsultationService
{
    Task<SmartClinicManagement.Application.DTOs.Workflow.ConsultationContextDto>
        GetContextAsync(int appointmentId);

    Task<SmartClinicManagement.Application.DTOs.Workflow.ConsultationResultDto>
        CompleteAsync(SmartClinicManagement.Application.DTOs.Workflow.CompleteConsultationDto dto, int? doctorUserIdOrNullForAdmin);

    // Visit 1, Visit 2 ... for a patient, each with its prescriptions.
    Task<List<SmartClinicManagement.Application.DTOs.Workflow.VisitDto>>
        GetVisitsAsync(int patientId);
}