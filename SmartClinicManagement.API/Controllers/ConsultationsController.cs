using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Workflow;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

// Doctor consultation (proposal module 5) and visit-by-visit history (module 6).
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ConsultationsController : ControllerBase
{
    private readonly IConsultationService _consultations;
    private readonly IClinicAccessService _access;

    public ConsultationsController(IConsultationService consultations, IClinicAccessService access)
    {
        _consultations = consultations;
        _access = access;
    }

    // GET: api/Consultations/appointment/5
    // Everything the doctor needs before deciding: patient profile and
    // every previous visit (Visit 1, Visit 2, ...) with its prescriptions.
    [HttpGet("appointment/{appointmentId:int}")]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> GetContext(int appointmentId)
    {
        var context = await _consultations.GetContextAsync(appointmentId);

        if (User.HasRole("Doctor") &&
            await _access.GetDoctorIdForUserAsync(User.GetUserId()) != context.Appointment.DoctorID)
            throw new AccessDeniedException("This appointment belongs to another doctor.");

        return Ok(context);
    }

    // POST: api/Consultations — record + prescriptions + complete + bill.
    [HttpPost]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> Complete(CompleteConsultationDto dto)
    {
        int? doctorUserId = User.HasRole("Doctor") ? User.GetUserId() : null;

        var result = await _consultations.CompleteAsync(dto, doctorUserId);

        return Ok(result);
    }

    // GET: api/Consultations/visits/7 — a patient's visit timeline.
    [HttpGet("visits/{patientId:int}")]
    public async Task<IActionResult> GetVisits(int patientId)
    {
        await _access.EnsureCanAccessPatientAsync(User.GetRole(), User.GetUserId(), patientId);

        return Ok(await _consultations.GetVisitsAsync(patientId));
    }

    // GET: api/Consultations/my-visits — the logged-in patient's own timeline.
    [HttpGet("my-visits")]
    [Authorize(Roles = "Patient")]
    public async Task<IActionResult> GetMyVisits()
    {
        var patientId = await _access.GetPatientIdForUserAsync(User.GetUserId());

        if (patientId == null)
            return Ok(new List<VisitDto>());

        return Ok(await _consultations.GetVisitsAsync(patientId.Value));
    }
}
