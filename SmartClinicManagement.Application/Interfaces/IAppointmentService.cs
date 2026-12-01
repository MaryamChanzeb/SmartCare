
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Appointments;
public interface IAppointmentService
{
    // Returns the real outcome of the confirmation email sent after a successful booking.
    Task<EmailSendResult> BookAppointmentAsync(BookAppointmentDto dto);

    // Null when the update was neither a reschedule nor a fresh
    // confirmation — no notification email is sent in that case, so there
    // is no delivery outcome to report.
    Task<EmailSendResult?> UpdateAppointmentAsync(int id, UpdateAppointmentDto dto);

    Task<EmailSendResult> ConfirmAppointmentAsync(int id);

    Task<EmailSendResult> CancelAppointmentAsync(int id);

    Task<AppointmentDto?> GetAppointmentByIdAsync(int id);

    Task<List<AppointmentDto>> GetAllAppointmentsAsync();

    // ---- Workflow additions (proposal: Appointment Scheduling & Check-In) ----

    // Appointments scoped to the caller: Patient → own, Doctor → own,
    // everyone else → all (same as GetAllAppointmentsAsync).
    Task<List<AppointmentDto>> GetAppointmentsForCallerAsync(string? role, int userId);

    // The doctor's bookable slots on a date, inside clinic opening hours.
    Task<SmartClinicManagement.Application.DTOs.Workflow.DoctorAvailabilityDto>
        GetAvailableSlotsAsync(int doctorId, DateOnly date);

    // Confirmed → Checked-In (receptionist, on patient arrival).
    Task CheckInAppointmentAsync(int id);

    // Checked-In → Completed.
    Task CompleteAppointmentAsync(int id);

    // Today's queue for the doctor linked to the given user.
    Task<SmartClinicManagement.Application.DTOs.Workflow.DoctorQueueDto?>
        GetDoctorQueueAsync(int doctorUserId);
}