using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.DTOs.Doctors;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class DoctorsController : ControllerBase
{
    private readonly IDoctorService _doctorService;

    public DoctorsController(IDoctorService doctorService)
    {
        _doctorService = doctorService;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var doctors = await _doctorService.GetAllAsync();
        return Ok(doctors);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        var doctor = await _doctorService.GetByIdAsync(id);

        if (doctor == null)
            return NotFound();

        return Ok(doctor);
    }

    [HttpPost]
    [Authorize(Roles = RoleGroups.Admin)]
    public async Task<IActionResult> Create(CreateDoctorDto dto)
    {
        await _doctorService.CreateAsync(dto);

        return Ok(new
        {
            Message = "Doctor created successfully."
        });
    }


    [HttpPost("register")]
    [Authorize(Roles = RoleGroups.Admin)]
    public async Task<IActionResult> Register(RegisterDoctorDto dto)
    {
        await _doctorService.RegisterDoctorAsync(dto);

        return Ok(new
        {
            Message = "Doctor registered successfully."
        });
    }

    // Admin edits any doctor; a doctor may edit only their own professional
    // profile (used by the Profile page), and can't re-link it to another user.
    [HttpPut("{id}")]
    [Authorize(Roles = "Admin,SuperAdmin,Doctor")]
    public async Task<IActionResult> Update(int id, UpdateDoctorDto dto)
    {
        if (User.HasRole("Doctor"))
        {
            var existing = await _doctorService.GetByIdAsync(id);

            if (existing == null)
                return NotFound();

            if (existing.UserID != User.GetUserId())
                return Forbid();

            dto.UserID = existing.UserID;
        }

        await _doctorService.UpdateAsync(id, dto);

        return Ok(new
        {
            Message = "Doctor updated successfully."
        });
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = RoleGroups.Admin)]
    public async Task<IActionResult> Delete(int id)
    {
        await _doctorService.DeleteAsync(id);

        return Ok(new
        {
            Message = "Doctor deleted successfully."
        });
    }
}
