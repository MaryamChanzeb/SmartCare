using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Appointments;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AppointmentsController : ControllerBase
{
    private readonly IAppointmentService _appointmentService;
    private readonly IClinicAccessService _access;

    public AppointmentsController(IAppointmentService appointmentService, IClinicAccessService access)
    {
        _appointmentService = appointmentService;
        _access = access;
    }

    // Patients and doctors may only act on their own appointments.
    private async Task EnsureOwnAsync(AppointmentDto appointment)
    {
        if (User.HasRole("Patient"))
        {
            if (await _access.GetPatientIdForUserAsync(User.GetUserId()) != appointment.PatientID)
                throw new AccessDeniedException("This is not your appointment.");
        }
        else if (User.HasRole("Doctor"))
        {
            if (await _access.GetDoctorIdForUserAsync(User.GetUserId()) != appointment.DoctorID)
                throw new AccessDeniedException("This appointment belongs to another doctor.");
        }
    }

    private async Task<AppointmentDto> LoadOwnAsync(int id)
    {
        var appointment = await _appointmentService.GetAppointmentByIdAsync(id)
            ?? throw new WorkflowException("Appointment not found.");
        await EnsureOwnAsync(appointment);
        return appointment;
    }

    // GET: api/Appointments
    // Scoped server-side: Patient → own, Doctor → own, staff → all.
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var appointments = await _appointmentService
            .GetAppointmentsForCallerAsync(User.GetRole(), User.GetUserId());

        return Ok(appointments);
    }

    // GET: api/Appointments/available-slots?doctorId=1&date=2026-12-05
    [HttpGet("available-slots")]
    public async Task<IActionResult> GetAvailableSlots([FromQuery] int doctorId, [FromQuery] DateOnly date)
    {
        return Ok(await _appointmentService.GetAvailableSlotsAsync(doctorId, date));
    }

    // GET: api/Appointments/queue — the logged-in doctor's queue for today.
    [HttpGet("queue")]
    [Authorize(Roles = "Doctor")]
    public async Task<IActionResult> GetMyQueue()
    {
        var queue = await _appointmentService.GetDoctorQueueAsync(User.GetUserId());

        if (queue == null)
            return NotFound(new { Message = "No doctor profile is linked to this account." });

        return Ok(queue);
    }

    // GET: api/Appointments/5
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var appointment = await _appointmentService.GetAppointmentByIdAsync(id);

        if (appointment == null)
            return NotFound(new
            {
                Message = "Appointment not found."
            });

        await EnsureOwnAsync(appointment);

        return Ok(appointment);
    }

    [HttpPut("{id:int}/confirm")]
    [Authorize(Roles = RoleGroups.Front)]
    public async Task<IActionResult> Confirm(int id)
    {
        var emailResult = await _appointmentService.ConfirmAppointmentAsync(id);

        if (!emailResult.Success)
        {
            return Ok(new
            {
                message = $"Appointment confirmed successfully, but the notification email could not be sent: {emailResult.ErrorMessage}",
                EmailSent = false
            });
        }

        return Ok(new
        {
            message = "Appointment confirmed successfully and the notification email was sent.",
            EmailSent = true
        });
    }

    // PUT: api/Appointments/5/check-in — Confirmed → Checked-In on arrival.
    [HttpPut("{id:int}/check-in")]
    [Authorize(Roles = RoleGroups.Front)]
    public async Task<IActionResult> CheckIn(int id)
    {
        await _appointmentService.CheckInAppointmentAsync(id);

        return Ok(new { Message = "Patient checked in. The doctor's queue has been updated." });
    }

    // PUT: api/Appointments/5/complete — Checked-In → Completed.
    [HttpPut("{id:int}/complete")]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> Complete(int id)
    {
        await LoadOwnAsync(id);
        await _appointmentService.CompleteAppointmentAsync(id);

        return Ok(new { Message = "Appointment marked as completed." });
    }

    // POST: api/Appointments
    [HttpPost]
    public async Task<IActionResult> BookAppointment(BookAppointmentDto dto)
    {
        // A patient can only ever book for themselves.
        if (User.HasRole("Patient"))
        {
            var myPatientId = await _access.GetPatientIdForUserAsync(User.GetUserId());

            if (myPatientId == null)
                throw new WorkflowException("No patient profile is linked to this account.");

            dto.PatientID = myPatientId.Value;
        }
        else if (User.HasRole("Doctor"))
        {
            throw new AccessDeniedException("Doctors cannot book appointments. Please ask the reception desk.");
        }

        var emailResult = await _appointmentService.BookAppointmentAsync(dto);

        // The appointment itself is always booked at this point — only the
        // email outcome varies, and we report it honestly.
        if (!emailResult.Success)
        {
            return Ok(new
            {
                Message = $"Appointment booked successfully, but the confirmation email could not be sent: {emailResult.ErrorMessage}",
                EmailSent = false
            });
        }

        return Ok(new
        {
            Message = "Appointment booked successfully and the confirmation email was sent.",
            EmailSent = true
        });
    }

    // PUT: api/Appointments/5
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateAppointment(int id, UpdateAppointmentDto dto)
    {
        // Patients cancel through /cancel; they can't edit appointments directly.
        if (User.HasRole("Patient"))
            throw new AccessDeniedException("Please contact the reception desk to change your appointment.");

        var existing = await LoadOwnAsync(id);

        // A doctor can only move their own appointment's status (e.g. to
        // Completed) — not reschedule it.
        if (User.HasRole("Doctor") &&
            (existing.AppointmentDate != dto.AppointmentDate || existing.AppointmentTime != dto.AppointmentTime))
            throw new AccessDeniedException("Only the reception desk can reschedule appointments.");

        var emailResult = await _appointmentService.UpdateAppointmentAsync(id, dto);

        // Null means this particular update (no reschedule / no fresh
        // confirmation) never triggers a notification email at all.
        if (emailResult == null)
        {
            return Ok(new
            {
                Message = "Appointment updated successfully."
            });
        }

        if (!emailResult.Success)
        {
            return Ok(new
            {
                Message = $"Appointment updated successfully, but the notification email could not be sent: {emailResult.ErrorMessage}",
                EmailSent = false
            });
        }

        return Ok(new
        {
            Message = "Appointment updated successfully and the notification email was sent.",
            EmailSent = true
        });
    }

    // PUT: api/Appointments/5/cancel
    [HttpPut("{id:int}/cancel")]
    public async Task<IActionResult> CancelAppointment(int id)
    {
        if (User.HasRole("Doctor"))
            throw new AccessDeniedException("Doctors cannot cancel appointments. Please ask the reception desk.");

        await LoadOwnAsync(id);

        var emailResult = await _appointmentService.CancelAppointmentAsync(id);

        if (!emailResult.Success)
        {
            return Ok(new
            {
                Message = $"Appointment cancelled successfully, but the notification email could not be sent: {emailResult.ErrorMessage}",
                EmailSent = false
            });
        }

        return Ok(new
        {
            Message = "Appointment cancelled successfully and the notification email was sent.",
            EmailSent = true
        });
    }
}
