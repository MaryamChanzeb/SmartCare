using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Dashboard;
using SmartClinicManagement.Application.DTOs.Workflow;
using SmartClinicManagement.Application.Interfaces;
using SmartClinicManagement.Domain.Entities;

namespace SmartClinicManagement.Infrastructure.Services;

public class DashboardService : IDashboardService
{
    private readonly IUnitOfWork _unitOfWork;

    public DashboardService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<DashboardDto> GetDashboardAsync()
    {
        var today = DateOnly.FromDateTime(DateTime.Today);

        var bills = await _unitOfWork.Repository<Billing>().GetAllAsync(x => !x.IsDeleted);
        var payments = await _unitOfWork.Repository<Payment>()
            .GetAllAsync(x => !x.IsDeleted && x.Status == "Success");

        var paidByBill = payments
            .GroupBy(p => p.BillID)
            .ToDictionary(g => g.Key, g => g.Sum(p => p.Amount ?? 0m));

        decimal PaidOn(Billing b) => b.PaymentStatus == BillStatus.Paid
            ? Math.Max(b.TotalAmount, paidByBill.GetValueOrDefault(b.BillID))
            : paidByBill.GetValueOrDefault(b.BillID);

        return new DashboardDto
        {
            TotalUsers = await _unitOfWork
                .Repository<User>()
                .CountAsync(x => !x.IsDeleted),

            TotalDepartments = await _unitOfWork
                .Repository<Department>()
                .CountAsync(x => !x.IsDeleted),

            TotalRoles = await _unitOfWork
                .Repository<Role>()
                .CountAsync(x => !x.IsDeleted),

            TotalDoctors = await _unitOfWork
                .Repository<Doctor>()
                .CountAsync(x => !x.IsDeleted),

            TotalPatients = await _unitOfWork
                .Repository<Patient>()
                .CountAsync(x => !x.IsDeleted),

            TotalAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted),

            TotalMedicalRecords = await _unitOfWork
                .Repository<MedicalRecord>()
                .CountAsync(x => !x.IsDeleted),

            TotalPrescriptions = await _unitOfWork
                .Repository<Prescription>()
                .CountAsync(x => !x.IsDeleted),

            TotalBills = bills.Count,

            TotalPayments = await _unitOfWork
                .Repository<Payment>()
                .CountAsync(x => !x.IsDeleted),

            // Fully paid bills plus whatever has been collected on partially paid ones.
            TotalRevenue = bills.Sum(PaidOn),

            PendingBills = bills.Count(b => b.PaymentStatus == BillStatus.Pending),

            PaidBills = bills.Count(b => b.PaymentStatus == BillStatus.Paid),

            GeneratedBills = bills.Count(b => b.PaymentStatus == BillStatus.Generated),

            PartiallyPaidBills = bills.Count(b => b.PaymentStatus == BillStatus.PartiallyPaid),

            OutstandingAmount = bills
                .Where(b => b.PaymentStatus != BillStatus.Paid)
                .Sum(b => Math.Max(0, b.TotalAmount - PaidOn(b))),

            ScheduledAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted && x.Status == "Scheduled"),

            ConfirmedAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted && x.Status == AppointmentStatus.Confirmed),

            CheckedInAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted && x.Status == AppointmentStatus.CheckedIn),

            TodayAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted && x.AppointmentDate == today),

            CompletedAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted && x.Status == "Completed"),

            CancelledAppointments = await _unitOfWork
                .Repository<Appointment>()
                .CountAsync(x => !x.IsDeleted && x.Status == "Cancelled"),

            // Previously computed but never assigned — the Revenue Trend
            // chart was always empty.
            MonthlyRevenue = BuildMonthlyRevenue(bills, payments)
        };
    }

    // Revenue for the last 6 months (oldest first). Paid bills without
    // payment rows (older data) are bucketed by their CreatedOn; actual
    // payments by their PaymentDate.
    private static List<MonthlyRevenuePointDto> BuildMonthlyRevenue(
        List<Billing> bills, List<Payment> payments)
    {
        const int monthCount = 6;

        var rangeStart = new DateTime(DateTime.Today.Year, DateTime.Today.Month, 1)
            .AddMonths(-(monthCount - 1));

        var billsWithPayments = payments.Select(p => p.BillID).ToHashSet();

        var entries = payments
            .Where(p => p.PaymentDate.HasValue)
            .Select(p => (Date: p.PaymentDate!.Value, Amount: p.Amount ?? 0m))
            .Concat(bills
                .Where(b => b.PaymentStatus == BillStatus.Paid && !billsWithPayments.Contains(b.BillID))
                .Select(b => (Date: b.CreatedOn, Amount: b.TotalAmount)))
            .Where(e => e.Date >= rangeStart);

        var byMonth = entries
            .GroupBy(e => new DateTime(e.Date.Year, e.Date.Month, 1))
            .ToDictionary(g => g.Key, g => g.Sum(e => e.Amount));

        var points = new List<MonthlyRevenuePointDto>();

        for (var i = 0; i < monthCount; i++)
        {
            var monthStart = rangeStart.AddMonths(i);

            points.Add(new MonthlyRevenuePointDto
            {
                Month = monthStart.ToString("MMM yyyy"),
                Revenue = byMonth.TryGetValue(monthStart, out var revenue) ? revenue : 0m
            });
        }

        return points;
    }

    public async Task<ClinicReportDto> GetReportAsync(DateOnly from, DateOnly to)
    {
        if (to < from)
            (from, to) = (to, from);

        // Cap the window so a typo can't scan years of data day-by-day.
        if (to.DayNumber - from.DayNumber > 366)
            from = to.AddDays(-366);

        var fromDt = from.ToDateTime(TimeOnly.MinValue);
        var toDt = to.ToDateTime(TimeOnly.MaxValue);

        var appointments = await _unitOfWork.Repository<Appointment>()
            .GetAllAsync(x => !x.IsDeleted && x.AppointmentDate >= from && x.AppointmentDate <= to);

        var completed = appointments.Where(a => a.Status == AppointmentStatus.Completed).ToList();

        var consultations = await _unitOfWork.Repository<MedicalRecord>()
            .CountAsync(x => !x.IsDeleted && x.VisitDate >= fromDt && x.VisitDate <= toDt);

        var newPatients = await _unitOfWork.Repository<Patient>()
            .CountAsync(x => !x.IsDeleted && x.CreatedOn >= fromDt && x.CreatedOn <= toDt);

        var bills = await _unitOfWork.Repository<Billing>().GetAllAsync(x => !x.IsDeleted);
        var payments = await _unitOfWork.Repository<Payment>()
            .GetAllAsync(x => !x.IsDeleted && x.Status == "Success");

        var billsWithPayments = payments.Select(p => p.BillID).ToHashSet();
        var billAppointment = bills.ToDictionary(b => b.BillID, b => b.AppointmentID);

        // Money received inside the window: real payments by PaymentDate, plus
        // legacy "Paid" bills (no payment row) by CreatedOn.
        var revenueEntries = payments
            .Where(p => p.PaymentDate >= fromDt && p.PaymentDate <= toDt)
            .Select(p => (Date: p.PaymentDate!.Value, Amount: p.Amount ?? 0m,
                          AppointmentID: billAppointment.GetValueOrDefault(p.BillID)))
            .Concat(bills
                .Where(b => b.PaymentStatus == BillStatus.Paid && !billsWithPayments.Contains(b.BillID) &&
                            b.CreatedOn >= fromDt && b.CreatedOn <= toDt)
                .Select(b => (Date: b.CreatedOn, Amount: b.TotalAmount, AppointmentID: b.AppointmentID)))
            .ToList();

        var paidByBill = payments.GroupBy(p => p.BillID)
            .ToDictionary(g => g.Key, g => g.Sum(p => p.Amount ?? 0m));

        var outstanding = bills
            .Where(b => b.PaymentStatus != BillStatus.Paid)
            .Sum(b => Math.Max(0, b.TotalAmount - paidByBill.GetValueOrDefault(b.BillID)));

        // Day buckets for short ranges, month buckets for long ones.
        var byMonth = to.DayNumber - from.DayNumber > 62;
        string Bucket(DateOnly d) => byMonth ? d.ToString("MMM yyyy") : d.ToString("dd MMM");

        var labels = new List<string>();
        for (var d = from; d <= to; d = d.AddDays(1))
        {
            var label = Bucket(d);
            if (!labels.Contains(label)) labels.Add(label);
        }

        var seenByBucket = completed
            .GroupBy(a => Bucket(a.AppointmentDate))
            .ToDictionary(g => g.Key, g => g.Select(a => a.PatientID).Distinct().Count());

        var revenueByBucket = revenueEntries
            .GroupBy(e => Bucket(DateOnly.FromDateTime(e.Date)))
            .ToDictionary(g => g.Key, g => g.Sum(e => e.Amount));

        // Doctor load.
        var doctors = await _unitOfWork.Repository<Doctor>()
            .GetAllAsync(x => !x.IsDeleted, x => x.User!);

        var apptDoctor = (await _unitOfWork.Repository<Appointment>().GetAllAsync(x => !x.IsDeleted))
            .ToDictionary(a => a.AppointmentID, a => a.DoctorID);

        var load = doctors.Select(d =>
        {
            var mine = appointments.Where(a => a.DoctorID == d.DoctorID).ToList();
            return new DoctorLoadDto
            {
                DoctorID = d.DoctorID,
                DoctorName = d.User != null ? $"Dr. {d.User.FirstName} {d.User.LastName}" : $"Doctor #{d.DoctorID}",
                Specialization = d.Specialization,
                TotalAppointments = mine.Count,
                Completed = mine.Count(a => a.Status == AppointmentStatus.Completed),
                Cancelled = mine.Count(a => a.Status == AppointmentStatus.Cancelled),
                Upcoming = mine.Count(a => AppointmentStatus.Active.Contains(a.Status)),
                Revenue = revenueEntries
                    .Where(e => apptDoctor.TryGetValue(e.AppointmentID, out var docId) && docId == d.DoctorID)
                    .Sum(e => e.Amount)
            };
        })
        .OrderByDescending(x => x.TotalAppointments)
        .ToList();

        return new ClinicReportDto
        {
            From = from,
            To = to,
            PatientsSeen = completed.Select(a => a.PatientID).Distinct().Count(),
            Consultations = consultations,
            NewPatients = newPatients,
            Revenue = revenueEntries.Sum(e => e.Amount),
            Outstanding = outstanding,
            PatientsSeenByDay = labels
                .Select(l => new DailyCountDto { Label = l, Count = seenByBucket.GetValueOrDefault(l) })
                .ToList(),
            RevenueByDay = labels
                .Select(l => new RevenuePointDto { Label = l, Revenue = revenueByBucket.GetValueOrDefault(l) })
                .ToList(),
            DoctorLoad = load,
            AppointmentStatus = appointments
                .GroupBy(a => AppointmentStatus.Display(a.Status))
                .Select(g => new StatusCountDto { Status = g.Key, Count = g.Count() })
                .OrderByDescending(x => x.Count)
                .ToList(),
            BillStatus = bills
                .GroupBy(b => b.PaymentStatus)
                .Select(g => new StatusCountDto { Status = g.Key, Count = g.Count() })
                .ToList()
        };
    }
}
