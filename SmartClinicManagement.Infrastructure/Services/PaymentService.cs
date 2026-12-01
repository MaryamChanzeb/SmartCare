using Microsoft.Extensions.Logging;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Payments;
using SmartClinicManagement.Application.Interfaces;
using SmartClinicManagement.Domain.Entities;

namespace SmartClinicManagement.Infrastructure.Services;

public class PaymentService : IPaymentService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly IEmailService _emailService;
    private readonly ILogger<PaymentService>? _logger;

    public PaymentService(
     IUnitOfWork unitOfWork,
     IEmailService emailService,
     ILogger<PaymentService>? logger = null)
    {
        _unitOfWork = unitOfWork;
        _emailService = emailService;
        _logger = logger;
    }

    public async Task<IEnumerable<PaymentDto>> GetAllAsync()
    {
        var payments = await _unitOfWork
            .Repository<Payment>()
            .GetAllAsync(x => !x.IsDeleted);

        return payments.Select(MapToDto);
    }

    public async Task<IEnumerable<PaymentDto>> GetByBillAsync(int billId)
    {
        var payments = await _unitOfWork
            .Repository<Payment>()
            .GetAllAsync(x => x.BillID == billId && !x.IsDeleted);

        return payments.Select(MapToDto);
    }

    public async Task<PaymentDto?> GetByIdAsync(int id)
    {
        var payment = await _unitOfWork
            .Repository<Payment>()
            .FirstOrDefaultAsync(x => x.PaymentID == id && !x.IsDeleted);

        if (payment == null)
            return null;

        return MapToDto(payment);
    }

    // Amount already paid on a bill. Older bills were marked "Paid" without
    // a payment row, so a Paid bill always counts as fully paid.
    public static decimal AmountPaid(Billing bill, IEnumerable<Payment> payments)
    {
        var sum = payments
            .Where(p => !p.IsDeleted && p.Status == "Success")
            .Sum(p => p.Amount ?? 0m);

        return bill.PaymentStatus == BillStatus.Paid
            ? Math.Max(sum, bill.TotalAmount)
            : sum;
    }

    public async Task<PaymentDto> ReceivePaymentAsync(ReceivePaymentDto dto)
    {
        var bill = await _unitOfWork
            .Repository<Billing>()
            .FirstOrDefaultAsync(x => x.BillID == dto.BillID && !x.IsDeleted);

        if (bill == null)
            throw new WorkflowException("Bill not found.");

        var status = string.IsNullOrWhiteSpace(dto.Status) ? "Success" : dto.Status;

        if (status == "Success")
        {
            if (bill.PaymentStatus == BillStatus.Paid)
                throw new WorkflowException("This bill is already fully paid.");

            if (dto.Amount <= 0)
                throw new WorkflowException("Payment amount must be greater than zero.");

            var existing = await _unitOfWork
                .Repository<Payment>()
                .GetAllAsync(x => x.BillID == bill.BillID && !x.IsDeleted);

            var balance = bill.TotalAmount - AmountPaid(bill, existing);

            // Small tolerance for rounding in the UI.
            if (dto.Amount > balance + 0.01m)
                throw new WorkflowException(
                    $"Payment of {dto.Amount:N2} exceeds the outstanding balance of {balance:N2}.");
        }

        var payment = new Payment
        {
            BillID = dto.BillID,
            Amount = dto.Amount,
            TransactionReference = dto.TransactionReference,
            PaymentDate = DateTime.Now,
            Status = status
        };

        await _unitOfWork.Repository<Payment>().AddAsync(payment);

        if (status == "Success")
        {
            // Generated/Pending → Partially Paid → Paid, based on the real total paid.
            var allPayments = (await _unitOfWork
                    .Repository<Payment>()
                    .GetAllAsync(x => x.BillID == bill.BillID && !x.IsDeleted))
                .Append(payment);

            var paid = allPayments
                .Where(p => p.Status == "Success")
                .Sum(p => p.Amount ?? 0m);

            bill.PaymentStatus = BillStatus.FromAmounts(bill.PaymentStatus, bill.TotalAmount, paid);
            bill.UpdatedOn = DateTime.Now;

            await _unitOfWork.Repository<Billing>().UpdateAsync(bill);
        }

        await _unitOfWork.SaveChangesAsync();

        if (status == "Success")
        {
            await TrySendReceiptAsync(bill, dto);
        }

        return MapToDto(payment);
    }

    // The payment is already committed — an SMTP problem must never turn
    // that into an error response.
    private async Task TrySendReceiptAsync(Billing bill, ReceivePaymentDto dto)
    {
        try
        {
            var appointment = await _unitOfWork
                .Repository<Appointment>()
                .GetByIdAsync(bill.AppointmentID);

            if (appointment == null) return;

            var patient = await _unitOfWork
                .Repository<Patient>()
                .GetByIdAsync(appointment.PatientID);

            if (patient == null) return;

            var user = await _unitOfWork
                .Repository<User>()
                .GetByIdAsync(patient.UserID);

            if (user == null) return;

            var statusLabel = bill.PaymentStatus == BillStatus.Paid ? "Paid in full" : "Partially paid";

            await _emailService.SendEmailAsync(
                user.Email,
                "Payment Successful",
                $@"
                    <h2>Payment Received</h2>
                    <p>Dear {user.FirstName},</p>
                    <p>Your payment has been received successfully.</p>
                    <table border='1' cellpadding='8'>
                        <tr>
                            <td><b>Amount Paid</b></td>
                            <td>{dto.Amount:N2}</td>
                        </tr>
                        <tr>
                            <td><b>Bill Status</b></td>
                            <td>{statusLabel}</td>
                        </tr>
                        <tr>
                            <td><b>Reference</b></td>
                            <td>{dto.TransactionReference}</td>
                        </tr>
                    </table>
                    <br/>
                    Thank you.");
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Payment receipt email failed for bill {BillId}", bill.BillID);
        }
    }

    private static PaymentDto MapToDto(Payment payment)
    {
        return new PaymentDto
        {
            PaymentID = payment.PaymentID,
            BillID = payment.BillID,
            TransactionReference = payment.TransactionReference,
            Amount = payment.Amount,
            PaymentDate = payment.PaymentDate,
            Status = payment.Status
        };
    }
}
