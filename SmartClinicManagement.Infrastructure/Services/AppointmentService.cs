using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Appointments;
using SmartClinicManagement.Application.Interfaces;
using SmartClinicManagement.Domain.Entities;
using SmartClinicManagement.Infrastructure.Helpers;

namespace SmartClinicManagement.Infrastructure.Services;

public class AppointmentService : IAppointmentService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly IEmailService _emailService;
    private readonly ILogger<AppointmentService> _logger;
    private readonly ClinicSettings _clinic;

    public AppointmentService(
    IUnitOfWork unitOfWork,
    IEmailService emailService,
    ILogger<AppointmentService> logger,
    IOptions<ClinicSettings> clinicOptions)
    {
        _unitOfWork = unitOfWork;
        _emailService = emailService;
        _logger = logger;
        _clinic = clinicOptions.Value;
    }

    private int SlotMinutes => _clinic.SlotMinutes > 0 ? _clinic.SlotMinutes : 30;

    // Two appointments conflict when they are closer together than one slot
    // length — this catches overlaps like 10:00 vs 10:15, not just exact
    // duplicates. Cancelled appointments never hold a slot.
    private async Task EnsureNoConflictAsync(
        int doctorId, int patientId, DateOnly date, TimeOnly time, int? ignoreAppointmentId)
    {
        var sameDay = await _unitOfWork
            .Repository<Appointment>()
            .GetAllAsync(x =>
                x.AppointmentDate == date &&
                (x.DoctorID == doctorId || x.PatientID == patientId) &&
                x.Status != AppointmentStatus.Cancelled &&
                !x.IsDeleted);

        foreach (var other in sameDay)
        {
            if (ignoreAppointmentId.HasValue && other.AppointmentID == ignoreAppointmentId.Value)
                continue;

            var gap = Math.Abs((other.AppointmentTime.ToTimeSpan() - time.ToTimeSpan()).TotalMinutes);
            if (gap >= SlotMinutes)
                continue;

            if (other.DoctorID == doctorId)
                throw new WorkflowException(
                    $"The doctor already has an appointment at {other.AppointmentTime:HH\\:mm} on {date:dd MMM yyyy}. Please choose another slot.");

            throw new WorkflowException(
                $"This patient already has an appointment at {other.AppointmentTime:HH\\:mm} on {date:dd MMM yyyy}.");
        }
    }

    private static AppointmentDto Map(Appointment a) => new()
    {
        AppointmentID = a.AppointmentID,
        DoctorID = a.DoctorID,
        PatientID = a.PatientID,
        AppointmentDate = a.AppointmentDate,
        AppointmentTime = a.AppointmentTime,
        AppointmentType = a.AppointmentType,
        Status = a.Status,
        Notes = a.Notes
    };

    private async Task<Appointment> LoadAsync(int id)
    {
        var appointment = await _unitOfWork.Repository<Appointment>().GetByIdAsync(id);
        if (appointment == null || appointment.IsDeleted)
            throw new WorkflowException("Appointment not found.");
        return appointment;
    }

    public async Task<List<AppointmentDto>> GetAppointmentsForCallerAsync(string? role, int userId)
    {
        if (string.Equals(role, "Patient", StringComparison.OrdinalIgnoreCase))
        {
            var patient = await _unitOfWork.Repository<Patient>()
                .FirstOrDefaultAsync(x => x.UserID == userId && !x.IsDeleted);
            if (patient == null) return new List<AppointmentDto>();

            return (await _unitOfWork.Repository<Appointment>()
                    .GetAllAsync(x => x.PatientID == patient.PatientID && !x.IsDeleted))
                .Select(Map).ToList();
        }

        if (string.Equals(role, "Doctor", StringComparison.OrdinalIgnoreCase))
        {
            var doctor = await _unitOfWork.Repository<Doctor>()
                .FirstOrDefaultAsync(x => x.UserID == userId && !x.IsDeleted);
            if (doctor == null) return new List<AppointmentDto>();

            return (await _unitOfWork.Repository<Appointment>()
                    .GetAllAsync(x => x.DoctorID == doctor.DoctorID && !x.IsDeleted))
                .Select(Map).ToList();
        }

        return await GetAllAppointmentsAsync();
    }

    public async Task<SmartClinicManagement.Application.DTOs.Workflow.DoctorAvailabilityDto>
        GetAvailableSlotsAsync(int doctorId, DateOnly date)
    {
        var doctor = await _unitOfWork.Repository<Doctor>()
            .FirstOrDefaultAsync(x => x.DoctorID == doctorId && !x.IsDeleted);
        if (doctor == null)
            throw new WorkflowException("Doctor not found.");

        var result = new SmartClinicManagement.Application.DTOs.Workflow.DoctorAvailabilityDto
        {
            DoctorID = doctorId,
            Date = date,
            SlotMinutes = SlotMinutes
        };

        var today = DateOnly.FromDateTime(DateTime.Now);
        if (date < today || !string.Equals(doctor.Status, "Active", StringComparison.OrdinalIgnoreCase))
            return result;

        var open = TimeOnly.TryParse(_clinic.OpeningTime, out var o) ? o : new TimeOnly(9, 0);
        var close = TimeOnly.TryParse(_clinic.ClosingTime, out var c) ? c : new TimeOnly(17, 0);

        var taken = (await _unitOfWork.Repository<Appointment>()
                .GetAllAsync(x =>
                    x.DoctorID == doctorId &&
                    x.AppointmentDate == date &&
                    x.Status != AppointmentStatus.Cancelled &&
                    !x.IsDeleted))
            .Select(x => x.AppointmentTime.ToTimeSpan())
            .ToList();

        var now = TimeOnly.FromDateTime(DateTime.Now);

        for (var t = open; t.AddMinutes(SlotMinutes) <= close && t >= open; t = t.AddMinutes(SlotMinutes))
        {
            var booked = taken.Any(x => Math.Abs((x - t.ToTimeSpan()).TotalMinutes) < SlotMinutes);
            var past = date == today && t <= now;

            result.Slots.Add(new SmartClinicManagement.Application.DTOs.Workflow.TimeSlotDto
            {
                Time = t,
                Available = !booked && !past,
                Reason = booked ? "Booked" : past ? "Past" : null
            });

            // Guard against TimeOnly wrapping past midnight.
            if (t.AddMinutes(SlotMinutes) < t) break;
        }

        return result;
    }

    public async Task CheckInAppointmentAsync(int id)
    {
        var appointment = await LoadAsync(id);

        if (appointment.AppointmentDate != DateOnly.FromDateTime(DateTime.Today))
            throw new WorkflowException("Only today's appointments can be checked in.");

        AppointmentStatus.EnsureTransition(appointment.Status, AppointmentStatus.CheckedIn);

        appointment.Status = AppointmentStatus.CheckedIn;
        appointment.UpdatedOn = DateTime.UtcNow;

        await _unitOfWork.Repository<Appointment>().UpdateAsync(appointment);
        await _unitOfWork.SaveChangesAsync();
    }

    public async Task CompleteAppointmentAsync(int id)
    {
        var appointment = await LoadAsync(id);

        AppointmentStatus.EnsureTransition(appointment.Status, AppointmentStatus.Completed);

        appointment.Status = AppointmentStatus.Completed;
        appointment.UpdatedOn = DateTime.UtcNow;

        await _unitOfWork.Repository<Appointment>().UpdateAsync(appointment);
        await _unitOfWork.SaveChangesAsync();
    }

    public async Task<SmartClinicManagement.Application.DTOs.Workflow.DoctorQueueDto?>
        GetDoctorQueueAsync(int doctorUserId)
    {
        var doctor = await _unitOfWork.Repository<Doctor>()
            .FirstOrDefaultAsync(x => x.UserID == doctorUserId && !x.IsDeleted);
        if (doctor == null)
            return null;

        var today = DateOnly.FromDateTime(DateTime.Today);

        var todays = await _unitOfWork.Repository<Appointment>()
            .GetAllAsync(x => x.DoctorID == doctor.DoctorID && x.AppointmentDate == today && !x.IsDeleted);

        var patientIds = todays.Select(a => a.PatientID).Distinct().ToList();

        var patients = await _unitOfWork.Repository<Patient>()
            .GetAllAsync(x => patientIds.Contains(x.PatientID), x => x.User!);

        var visitCounts = (await _unitOfWork.Repository<MedicalRecord>()
                .GetAllAsync(x => patientIds.Contains(x.PatientID) && !x.IsDeleted))
            .GroupBy(x => x.PatientID)
            .ToDictionary(g => g.Key, g => g.Count());

        SmartClinicManagement.Application.DTOs.Workflow.QueueItemDto ToItem(Appointment a)
        {
            var p = patients.FirstOrDefault(x => x.PatientID == a.PatientID);
            return new SmartClinicManagement.Application.DTOs.Workflow.QueueItemDto
            {
                AppointmentID = a.AppointmentID,
                PatientID = a.PatientID,
                PatientName = p?.User != null ? $"{p.User.FirstName} {p.User.LastName}".Trim() : $"Patient #{a.PatientID}",
                Gender = p?.User?.Gender,
                DateOfBirth = p?.User?.DateOfBirth,
                AppointmentTime = a.AppointmentTime,
                AppointmentType = a.AppointmentType,
                Status = a.Status,
                PreviousVisits = visitCounts.TryGetValue(a.PatientID, out var n) ? n : 0
            };
        }

        return new SmartClinicManagement.Application.DTOs.Workflow.DoctorQueueDto
        {
            DoctorID = doctor.DoctorID,
            Date = today,
            CheckedIn = todays
                .Where(a => a.Status == AppointmentStatus.CheckedIn)
                .OrderBy(a => a.UpdatedOn ?? DateTime.MaxValue)
                .ThenBy(a => a.AppointmentTime)
                .Select(ToItem).ToList(),
            Upcoming = todays
                .Where(a => a.Status == AppointmentStatus.Booked || a.Status == AppointmentStatus.Confirmed)
                .OrderBy(a => a.AppointmentTime)
                .Select(ToItem).ToList(),
            CompletedToday = todays.Count(a => a.Status == AppointmentStatus.Completed)
        };
    }


    public async Task<List<AppointmentDto>> GetAllAppointmentsAsync()
    {
        var appointments = await _unitOfWork
            .Repository<Appointment>()
            .GetAllAsync(x => !x.IsDeleted);

        return appointments.Select(a => new AppointmentDto
        {
            AppointmentID = a.AppointmentID,
            DoctorID = a.DoctorID,
            PatientID = a.PatientID,
            AppointmentDate = a.AppointmentDate,
            AppointmentTime = a.AppointmentTime,
            AppointmentType = a.AppointmentType,
            Status = a.Status,
            Notes = a.Notes
        }).ToList();
    }

    public async Task<AppointmentDto?> GetAppointmentByIdAsync(int id)
    {
        var appointment = await _unitOfWork
            .Repository<Appointment>()
            .FirstOrDefaultAsync(x => x.AppointmentID == id && !x.IsDeleted);

        if (appointment == null)
            return null;

        return new AppointmentDto
        {
            AppointmentID = appointment.AppointmentID,
            DoctorID = appointment.DoctorID,
            PatientID = appointment.PatientID,
            AppointmentDate = appointment.AppointmentDate,
            AppointmentTime = appointment.AppointmentTime,
            AppointmentType = appointment.AppointmentType,
            Status = appointment.Status,
            Notes = appointment.Notes
        };
    }

    public async Task<EmailSendResult> BookAppointmentAsync(BookAppointmentDto dto)
    {
        var doctor = await _unitOfWork
            .Repository<Doctor>()
            .FirstOrDefaultAsync(x => x.DoctorID == dto.DoctorID && !x.IsDeleted);

        if (doctor == null)
            throw new WorkflowException("Doctor not found.");

        if (!string.Equals(doctor.Status, "Active", StringComparison.OrdinalIgnoreCase))
            throw new WorkflowException("This doctor is not currently accepting appointments.");

        var patientExists = await _unitOfWork
            .Repository<Patient>()
            .AnyAsync(x => x.PatientID == dto.PatientID && !x.IsDeleted);

        if (!patientExists)
            throw new WorkflowException("Patient not found.");

        if (dto.AppointmentDate < DateOnly.FromDateTime(DateTime.Today))
            throw new WorkflowException("Appointment date cannot be in the past.");

        if (dto.AppointmentDate == DateOnly.FromDateTime(DateTime.Today) &&
            dto.AppointmentTime <= TimeOnly.FromDateTime(DateTime.Now))
            throw new WorkflowException("That time has already passed today. Please pick a later slot.");

        // Prevents duplicate AND overlapping bookings, for the doctor and the patient.
        await EnsureNoConflictAsync(dto.DoctorID, dto.PatientID, dto.AppointmentDate, dto.AppointmentTime, null);

        var appointment = new Appointment
        {
            DoctorID = dto.DoctorID,
            PatientID = dto.PatientID,
            AppointmentDate = dto.AppointmentDate,
            AppointmentTime = dto.AppointmentTime,
            AppointmentType = dto.AppointmentType,
            Notes = dto.Notes,
            Status = "Scheduled"
        };

        await _unitOfWork
            .Repository<Appointment>()
            .AddAsync(appointment);

        await _unitOfWork.SaveChangesAsync();

        // Booking itself already succeeded above — only the email outcome
        // is reported here, without ever undoing the booking.
        return await SendAppointmentEmailAsync(
            appointment,
            "Appointment Confirmation",
            "Your appointment has been booked successfully.");
    }

    public async Task<EmailSendResult?> UpdateAppointmentAsync(int id, UpdateAppointmentDto dto)
    {
        var appointment = await _unitOfWork
            .Repository<Appointment>()
            .GetByIdAsync(id);

        if (appointment == null || appointment.IsDeleted)
            throw new WorkflowException("Appointment not found.");

        // Reschedule = date and/or time actually changing on an existing appointment.
        var isReschedule =
            appointment.AppointmentDate != dto.AppointmentDate ||
            appointment.AppointmentTime != dto.AppointmentTime;

        // Workflow: the status may only move along the allowed path
        // (Booked → Confirmed → Checked-In → Completed, or → Cancelled).
        var requestedStatus = string.IsNullOrWhiteSpace(dto.Status) ? appointment.Status : dto.Status;
        AppointmentStatus.EnsureTransition(appointment.Status, requestedStatus);

        if (isReschedule)
        {
            if (AppointmentStatus.IsFinal(appointment.Status))
                throw new WorkflowException(
                    $"A {AppointmentStatus.Display(appointment.Status).ToLower()} appointment cannot be rescheduled.");

            if (dto.AppointmentDate < DateOnly.FromDateTime(DateTime.Today))
                throw new WorkflowException("Appointment date cannot be in the past.");

            await EnsureNoConflictAsync(
                appointment.DoctorID, appointment.PatientID,
                dto.AppointmentDate, dto.AppointmentTime, id);
        }

        if (!string.Equals(appointment.Status, requestedStatus, StringComparison.OrdinalIgnoreCase) &&
            requestedStatus == AppointmentStatus.CheckedIn &&
            dto.AppointmentDate != DateOnly.FromDateTime(DateTime.Today))
            throw new WorkflowException("Only today's appointments can be checked in.");

        dto.Status = requestedStatus;

        // The UI's "Confirm" action goes through this same generic update
        // endpoint (only sending Status = "Confirmed"), rather than the
        // dedicated /confirm endpoint below, so that transition is detected
        // here too.
        var isNewlyConfirmed =
            appointment.Status != "Confirmed" &&
            dto.Status == "Confirmed";

        appointment.AppointmentDate = dto.AppointmentDate;
        appointment.AppointmentTime = dto.AppointmentTime;
        appointment.AppointmentType = dto.AppointmentType;
        appointment.Status = dto.Status;
        appointment.Notes = dto.Notes;
        appointment.UpdatedOn = DateTime.UtcNow;

        await _unitOfWork
            .Repository<Appointment>()
            .UpdateAsync(appointment);

        await _unitOfWork.SaveChangesAsync();

        if (isReschedule)
        {
            return await SendAppointmentEmailAsync(
                appointment,
                "Appointment Rescheduled",
                "Your appointment has been rescheduled. Please find the updated details below.");
        }

        if (isNewlyConfirmed)
        {
            return await SendAppointmentEmailAsync(
                appointment,
                "Appointment Confirmed",
                "Your appointment has been confirmed successfully.");
        }

        // No notification applies to this particular update — there is no
        // email outcome to report.
        return null;
    }
    public async Task<EmailSendResult> ConfirmAppointmentAsync(int id)
    {
        var appointment = await _unitOfWork
            .Repository<Appointment>()
            .GetByIdAsync(id);

        if (appointment == null || appointment.IsDeleted)
            throw new WorkflowException("Appointment not found.");

        AppointmentStatus.EnsureTransition(appointment.Status, AppointmentStatus.Confirmed);

        appointment.Status = "Confirmed";
        appointment.UpdatedOn = DateTime.UtcNow;

        await _unitOfWork
            .Repository<Appointment>()
            .UpdateAsync(appointment);

        await _unitOfWork.SaveChangesAsync();

        return await SendAppointmentEmailAsync(
            appointment,
            "Appointment Confirmed",
            "Your appointment has been confirmed successfully.");
    }
    public async Task<EmailSendResult> CancelAppointmentAsync(int id)
    {
        var appointment = await _unitOfWork
            .Repository<Appointment>()
            .GetByIdAsync(id);

        if (appointment == null || appointment.IsDeleted)
            throw new WorkflowException("Appointment not found.");

        AppointmentStatus.EnsureTransition(appointment.Status, AppointmentStatus.Cancelled);

        appointment.Status = "Cancelled";
        appointment.UpdatedOn = DateTime.UtcNow;

        await _unitOfWork
            .Repository<Appointment>()
            .UpdateAsync(appointment);

        await _unitOfWork.SaveChangesAsync();

        return await SendAppointmentEmailAsync(
            appointment,
            "Appointment Cancelled",
            "Your appointment has been cancelled successfully.");
    }

    // Shared helper for all appointment-related notifications. The email
    // send never throws (TrySendEmailAsync) and its real result is
    // returned to the caller, so a delivery failure is logged and reported
    // honestly without ever breaking the underlying appointment operation,
    // which has already been committed by the time this runs.
    private async Task<EmailSendResult> SendAppointmentEmailAsync(
        Appointment appointment,
        string subject,
        string introMessage)
    {
        var patient = await _unitOfWork
            .Repository<Patient>()
            .GetByIdAsync(appointment.PatientID);

        if (patient == null)
            return EmailSendResult.Fail("Patient record not found; could not determine the notification recipient.");

        var patientUser = await _unitOfWork
            .Repository<User>()
            .GetByIdAsync(patient.UserID);

        if (patientUser == null)
            return EmailSendResult.Fail("Patient's user account not found; could not determine the notification recipient.");

        var doctor = await _unitOfWork
            .Repository<Doctor>()
            .FirstOrDefaultAsync(
                d => d.DoctorID == appointment.DoctorID,
                d => d.User,
                d => d.User.Department);

        var doctorName = doctor?.User != null
            ? $"Dr. {doctor.User.FirstName} {doctor.User.LastName}"
            : "N/A";

        var departmentName = doctor?.User?.Department?.DepartmentName ?? string.Empty;

        var patientName = $"{patientUser.FirstName} {patientUser.LastName}".Trim();

        var body = EmailTemplates.AppointmentNotification(
            patientName,
            doctorName,
            departmentName,
            appointment.AppointmentDate,
            appointment.AppointmentTime,
            appointment.Status,
            subject,
            introMessage);

        var result = await _emailService.TrySendEmailAsync(patientUser.Email, subject, body);

        if (!result.Success)
        {
            _logger.LogError(
                "Failed to send appointment email for Appointment {AppointmentId}: {Error}",
                appointment.AppointmentID,
                result.ErrorMessage);
        }

        return result;
    }
}
