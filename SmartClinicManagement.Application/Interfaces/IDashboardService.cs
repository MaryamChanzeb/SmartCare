using SmartClinicManagement.Application.DTOs.Dashboard;

namespace SmartClinicManagement.Application.Interfaces;

public interface IDashboardService
{
    Task<DashboardDto> GetDashboardAsync();

    // Admin reports: patients seen, revenue, doctor load, status breakdowns.
    Task<SmartClinicManagement.Application.DTOs.Workflow.ClinicReportDto>
        GetReportAsync(DateOnly from, DateOnly to);
}