using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.DTOs.Prescriptions;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class PrescriptionsController : ControllerBase
{
    private readonly IPrescriptionService _prescriptionService;
    private readonly IClinicAccessService _access;

    public PrescriptionsController(IPrescriptionService prescriptionService, IClinicAccessService access)
    {
        _prescriptionService = prescriptionService;
        _access = access;
    }

    [HttpPost]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> Add(CreatePrescriptionDto dto)
    {
        await _access.EnsureCanAccessRecordAsync(User.GetRole(), User.GetUserId(), dto.RecordID);

        await _prescriptionService.AddPrescriptionAsync(dto);

        return Ok(new
        {
            Message = "Prescription added successfully."
        });
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = RoleGroups.Clinical)]
    public async Task<IActionResult> Update(
        int id,
        UpdatePrescriptionDto dto)
    {
        var existing = await _prescriptionService.GetPrescriptionByIdAsync(id);
        if (existing == null)
            return NotFound();

        await _access.EnsureCanAccessRecordAsync(User.GetRole(), User.GetUserId(), existing.RecordID);

        await _prescriptionService.UpdatePrescriptionAsync(id, dto);

        return Ok(new
        {
            Message = "Prescription updated successfully."
        });
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var prescription = await _prescriptionService.GetPrescriptionByIdAsync(id);

        if (prescription == null)
            return NotFound();

        await _access.EnsureCanAccessRecordAsync(User.GetRole(), User.GetUserId(), prescription.RecordID);

        return Ok(prescription);
    }

    [HttpGet("record/{recordId:int}")]
    public async Task<IActionResult> GetByMedicalRecord(int recordId)
    {
        await _access.EnsureCanAccessRecordAsync(User.GetRole(), User.GetUserId(), recordId);

        var prescriptions = await _prescriptionService
            .GetMedicalRecordPrescriptionsAsync(recordId);

        return Ok(prescriptions);
    }
}
