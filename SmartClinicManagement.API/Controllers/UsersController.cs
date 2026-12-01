using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Users;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class UsersController : ControllerBase
{
    private readonly IUserService _userService;
    private readonly IUnitOfWork _unitOfWork;

    public UsersController(IUserService userService, IUnitOfWork unitOfWork)
    {
        _userService = userService;
        _unitOfWork = unitOfWork;
    }

    // A patient only needs their own account plus doctors' names; they
    // must not receive every user's contact details.
    private static bool PatientMaySee(UserDto u, int myUserId) =>
        u.UserID == myUserId ||
        string.Equals(u.RoleName, "Doctor", StringComparison.OrdinalIgnoreCase);

    // GET: api/users
    [HttpGet]
    public async Task<IActionResult> GetAllUsers()
    {
        var users = await _userService.GetAllAsync();

        if (User.HasRole("Patient"))
        {
            var me = User.GetUserId();
            return Ok(users.Where(u => PatientMaySee(u, me)));
        }

        return Ok(users);
    }

    // GET: api/users/5
    [HttpGet("{id}")]
    public async Task<IActionResult> GetUserById(int id)
    {
        var user = await _userService.GetByIdAsync(id);

        if (user == null)
            return NotFound("User not found.");

        if (User.HasRole("Patient") && !PatientMaySee(user, User.GetUserId()))
            return Forbid();

        return Ok(user);
    }

    // POST: api/users
    [HttpPost]
    [Authorize(Roles = RoleGroups.Admin)]
    public async Task<IActionResult> CreateUser(CreateUserDto dto)
    {
        AccountCreationResult result;

        try
        {
            result = await _userService.CreateAsync(dto);
        }
        catch (DuplicateEmailException ex)
        {
            // Clean, expected validation failure — never a raw exception.
            return BadRequest(new { Message = ex.Message });
        }

        // The user account itself is always created at this point — only
        // the email outcome varies, and we report it honestly instead of
        // always claiming "email sent".
        if (!result.Email.Success)
        {
            return Ok(new
            {
                UserID = result.UserId,
                Message = $"User created successfully, but the welcome email could not be sent: {result.Email.ErrorMessage}",
                EmailSent = false
            });
        }

        return Ok(new
        {
            UserID = result.UserId,
            Message = "User created successfully and the welcome email was sent.",
            EmailSent = true
        });
    }

    // PUT: api/users/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(int id, UpdateUserDto dto)
    {
        // Admins edit anyone. Everyone else may only edit their own profile,
        // and never their own role, department, status or login email —
        // otherwise the Profile page could be used to self-promote to Admin.
        if (!User.HasRole("Admin", "SuperAdmin"))
        {
            if (id != User.GetUserId())
                return Forbid();

            var current = await _unitOfWork.Repository<SmartClinicManagement.Domain.Entities.User>()
                .GetByIdAsync(id);

            if (current == null)
                return NotFound("User not found.");

            dto.RoleID = current.RoleID;
            dto.DepartmentID = current.DepartmentID;
            dto.Status = current.Status;
            dto.Email = current.Email;
        }

        await _userService.UpdateAsync(id, dto);

        return Ok(new
        {
            Message = "User updated successfully."
        });
    }

    // DELETE: api/users/5
    [HttpDelete("{id}")]
    [Authorize(Roles = RoleGroups.Admin)]
    public async Task<IActionResult> DeleteUser(int id)
    {
        await _userService.DeleteAsync(id);

        return Ok(new
        {
            Message = "User deleted successfully."
        });
    }

}
