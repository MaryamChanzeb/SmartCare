using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SmartClinicManagement.API.Extensions;
using SmartClinicManagement.Application.DTOs.Payments;
using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.API.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class PaymentsController : ControllerBase
{
    private readonly IPaymentService _paymentService;
    private readonly IBillingService _billingService;

    public PaymentsController(IPaymentService paymentService, IBillingService billingService)
    {
        _paymentService = paymentService;
        _billingService = billingService;
    }

    // Bill IDs the caller may see payments for; null = all (staff).
    private async Task<HashSet<int>?> VisibleBillIdsAsync()
    {
        if (User.HasRole("Patient"))
            return (await _billingService.GetForPatientUserAsync(User.GetUserId()))
                .Select(b => b.BillID).ToHashSet();

        if (User.HasRole("Doctor"))
            return (await _billingService.GetForDoctorUserAsync(User.GetUserId()))
                .Select(b => b.BillID).ToHashSet();

        return null;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var payments = await _paymentService.GetAllAsync();
        var visible = await VisibleBillIdsAsync();

        return Ok(visible == null ? payments : payments.Where(p => visible.Contains(p.BillID)));
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var payment = await _paymentService.GetByIdAsync(id);

        if (payment == null)
            return NotFound();

        var visible = await VisibleBillIdsAsync();
        if (visible != null && !visible.Contains(payment.BillID))
            return Forbid();

        return Ok(payment);
    }

    [HttpGet("bill/{billId:int}")]
    public async Task<IActionResult> GetByBill(int billId)
    {
        var visible = await VisibleBillIdsAsync();
        if (visible != null && !visible.Contains(billId))
            return Forbid();

        return Ok(await _paymentService.GetByBillAsync(billId));
    }

    // Receptionist records payments (full or partial) against a bill.
    // Patients and doctors cannot record payments; Admin keeps the ability
    // the Payments page already gave it.
    [HttpPost]
    [Authorize(Roles = "Admin,SuperAdmin,Receptionist,Accountant")]
    public async Task<IActionResult> ReceivePayment(ReceivePaymentDto dto)
    {
        var payment = await _paymentService.ReceivePaymentAsync(dto);

        return Ok(payment);
    }
}
