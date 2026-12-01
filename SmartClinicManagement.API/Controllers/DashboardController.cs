using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class DashboardController : ControllerBase
{
    private readonly IDashboardService _dashboardService;

    public DashboardController(IDashboardService dashboardService)
    {
        _dashboardService = dashboardService;
    }

    [HttpGet]
    public async Task<IActionResult> GetDashboard()
    {
        var result = await _dashboardService.GetDashboardAsync();

        return Ok(result);
    }

    // GET: api/Dashboard/reports?from=2026-11-01&to=2026-11-30
    // Patients seen, revenue, doctor load and status breakdowns (Admin).
    // Defaults to the last 30 days.
    [HttpGet("reports")]
    [Authorize(Roles = RoleGroups.Admin)]
    public async Task<IActionResult> GetReports([FromQuery] DateOnly? from, [FromQuery] DateOnly? to)
    {
        var end = to ?? DateOnly.FromDateTime(DateTime.Today);
        var start = from ?? end.AddDays(-29);

        return Ok(await _dashboardService.GetReportAsync(start, end));
    }
}
