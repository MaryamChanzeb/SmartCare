using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.Interfaces;
using SmartClinicManagement.Domain.Entities;

namespace SmartClinicManagement.Infrastructure.Services;

// Record-level access rules (proposal: role-based access control):
//   Patient → only their own patient profile / records / prescriptions
//   Doctor  → patients they treat (primary doctor or any appointment with them)
//   Staff   → everything (Admin, Receptionist, ...)
public class ClinicAccessService : IClinicAccessService
{
    private readonly IUnitOfWork _unitOfWork;

    public ClinicAccessService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    private static bool Is(string? role, string expected) =>
        string.Equals(role, expected, StringComparison.OrdinalIgnoreCase);

    public async Task<int?> GetPatientIdForUserAsync(int userId)
    {
        var patient = await _unitOfWork.Repository<Patient>()
            .FirstOrDefaultAsync(x => x.UserID == userId && !x.IsDeleted);
        return patient?.PatientID;
    }

    public async Task<int?> GetDoctorIdForUserAsync(int userId)
    {
        var doctor = await _unitOfWork.Repository<Doctor>()
            .FirstOrDefaultAsync(x => x.UserID == userId && !x.IsDeleted);
        return doctor?.DoctorID;
    }

    public async Task EnsureCanAccessPatientAsync(string? role, int userId, int patientId)
    {
        if (Is(role, "Patient"))
        {
            if (await GetPatientIdForUserAsync(userId) != patientId)
                throw new AccessDeniedException("You can only view your own records.");
            return;
        }

        if (Is(role, "Doctor"))
        {
            var doctorId = await GetDoctorIdForUserAsync(userId);
            if (doctorId == null)
                throw new AccessDeniedException();

            var isPrimary = await _unitOfWork.Repository<Patient>()
                .AnyAsync(x => x.PatientID == patientId && x.PrimaryDoctorID == doctorId);

            var hasAppointment = isPrimary || await _unitOfWork.Repository<Appointment>()
                .AnyAsync(x => x.PatientID == patientId && x.DoctorID == doctorId && !x.IsDeleted);

            if (!hasAppointment)
                throw new AccessDeniedException("This patient is not assigned to you.");
        }

        // Admin, Receptionist and other staff roles: allowed.
    }

    public async Task EnsureCanAccessRecordAsync(string? role, int userId, int recordId)
    {
        var record = await _unitOfWork.Repository<MedicalRecord>()
            .FirstOrDefaultAsync(x => x.RecordID == recordId && !x.IsDeleted);

        if (record == null)
            throw new WorkflowException("Medical record not found.");

        await EnsureCanAccessPatientAsync(role, userId, record.PatientID);
    }
}
