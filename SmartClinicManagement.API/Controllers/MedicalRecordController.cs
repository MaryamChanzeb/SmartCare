using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.MedicalRecords;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class MedicalRecordsController : ControllerBase
{
    private readonly IMedicalRecordService _medicalRecordService;
    private readonly IClinicAccessService _access;

    public MedicalRecordsController(IMedicalRecordService medicalRecordService, IClinicAccessService access)
    {
        _medicalRecordService = medicalRecordService;
        _access = access;
    }

    // GET: api/MedicalRecords
    // All completed checkup records — used by Receptionist/Admin, who
    // don't search by a single patient/doctor the way Doctor/Patient do.
    // Patient/Doctor callers get only their own records.
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        if (User.HasRole("Patient"))
        {
            var patientId = await _access.GetPatientIdForUserAsync(User.GetUserId());
            return Ok(patientId == null
                ? new List<MedicalRecordDto>()
                : await _medicalRecordService.GetPatientHistoryAsync(patientId.Value));
        }

        if (User.HasRole("Doctor"))
        {
            var doctorId = await _access.GetDoctorIdForUserAsync(User.GetUserId());
            return Ok(doctorId == null
                ? new List<MedicalRecordDto>()
                : await _medicalRecordService.GetDoctorRecordsAsync(doctorId.Value));
        }

        var records = await _medicalRecordService.GetAllRecordsAsync();

        return Ok(records);
    }

    [HttpPost]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> Create(CreateMedicalRecordDto dto)
    {
        // A doctor writes records under their own name only.
        if (User.HasRole("Doctor"))
        {
            var doctorId = await _access.GetDoctorIdForUserAsync(User.GetUserId());
            if (doctorId == null)
                throw new AccessDeniedException("No doctor profile is linked to this account.");
            dto.DoctorID = doctorId.Value;
        }

        await _medicalRecordService.CreateMedicalRecordAsync(dto);

        return Ok(new
        {
            Message = "Medical record created successfully."
        });
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> Update(int id, UpdateMedicalRecordDto dto)
    {
        await _access.EnsureCanAccessRecordAsync(User.GetRole(), User.GetUserId(), id);

        await _medicalRecordService.UpdateMedicalRecordAsync(id, dto);

        return Ok(new
        {
            Message = "Medical record updated successfully."
        });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var record = await _medicalRecordService.GetRecordByIdAsync(id);

        if (record == null)
            return NotFound();

        await _access.EnsureCanAccessPatientAsync(User.GetRole(), User.GetUserId(), record.PatientID);

        return Ok(record);
    }

    [HttpGet("patient/{patientId:int}")]
    public async Task<IActionResult> GetPatientHistory(int patientId)
    {
        await _access.EnsureCanAccessPatientAsync(User.GetRole(), User.GetUserId(), patientId);

        var records = await _medicalRecordService.GetPatientHistoryAsync(patientId);

        return Ok(records);
    }

    [HttpGet("doctor/{doctorId:int}")]
    public async Task<IActionResult> GetDoctorRecords(int doctorId)
    {
        if (User.HasRole("Patient"))
            throw new AccessDeniedException();

        if (User.HasRole("Doctor") &&
            await _access.GetDoctorIdForUserAsync(User.GetUserId()) != doctorId)
            throw new AccessDeniedException("You can only list your own records.");

        var records = await _medicalRecordService.GetDoctorRecordsAsync(doctorId);

        return Ok(records);
    }
}
