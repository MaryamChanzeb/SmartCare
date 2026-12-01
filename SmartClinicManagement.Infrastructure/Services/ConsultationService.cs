using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.DTOs.Appointments;
using SmartClinicManagement.Application.DTOs.Billing;
using SmartClinicManagement.Application.DTOs.MedicalRecords;
using SmartClinicManagement.Application.DTOs.Prescriptions;
using SmartClinicManagement.Application.DTOs.Workflow;
using SmartClinicManagement.Application.Interfaces;
using SmartClinicManagement.Domain.Entities;

namespace SmartClinicManagement.Infrastructure.Services;

// Patient visit workflow (proposal):
//   Appointment → Check-In → Consultation → Prescription → Billing → Completed
//
// One call takes a checked-in appointment and, atomically:
//   1. creates the medical record for this visit (linked to the appointment),
//   2. adds the prescriptions to that record,
//   3. moves the appointment to Completed,
//   4. generates the bill (doctor's consultation fee + service charges).
public class ConsultationService : IConsultationService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly IBillingService _billingService;

    public ConsultationService(IUnitOfWork unitOfWork, IBillingService billingService)
    {
        _unitOfWork = unitOfWork;
        _billingService = billingService;
    }

    public async Task<ConsultationContextDto> GetContextAsync(int appointmentId)
    {
        var appointment = await _unitOfWork.Repository<Appointment>()
            .FirstOrDefaultAsync(x => x.AppointmentID == appointmentId && !x.IsDeleted);

        if (appointment == null)
            throw new WorkflowException("Appointment not found.");

        var patient = await _unitOfWork.Repository<Patient>()
            .FirstOrDefaultAsync(x => x.PatientID == appointment.PatientID, x => x.User!);

        var doctor = await _unitOfWork.Repository<Doctor>()
            .FirstOrDefaultAsync(x => x.DoctorID == appointment.DoctorID);

        return new ConsultationContextDto
        {
            Appointment = new AppointmentDto
            {
                AppointmentID = appointment.AppointmentID,
                DoctorID = appointment.DoctorID,
                PatientID = appointment.PatientID,
                AppointmentDate = appointment.AppointmentDate,
                AppointmentTime = appointment.AppointmentTime,
                AppointmentType = appointment.AppointmentType,
                Status = appointment.Status,
                Notes = appointment.Notes
            },
            PatientID = appointment.PatientID,
            PatientName = patient?.User != null
                ? $"{patient.User.FirstName} {patient.User.LastName}".Trim()
                : $"Patient #{appointment.PatientID}",
            Gender = patient?.User?.Gender,
            DateOfBirth = patient?.User?.DateOfBirth,
            BloodGroup = patient?.BloodGroup,
            Allergies = patient?.Allergies,
            MedicalHistory = patient?.MedicalHistory,
            ConsultationFee = doctor?.ConsultationFee ?? 0m,
            Visits = await GetVisitsAsync(appointment.PatientID)
        };
    }

    public async Task<List<VisitDto>> GetVisitsAsync(int patientId)
    {
        var records = (await _unitOfWork.Repository<MedicalRecord>()
                .GetAllAsync(x => x.PatientID == patientId && !x.IsDeleted))
            .OrderBy(x => x.VisitDate ?? x.CreatedOn)
            .ThenBy(x => x.RecordID)
            .ToList();

        var recordIds = records.Select(r => r.RecordID).ToList();

        var prescriptions = await _unitOfWork.Repository<Prescription>()
            .GetAllAsync(x => recordIds.Contains(x.RecordID) && !x.IsDeleted);

        var doctorIds = records.Select(r => r.DoctorID).Distinct().ToList();
        var doctors = await _unitOfWork.Repository<Doctor>()
            .GetAllAsync(x => doctorIds.Contains(x.DoctorID), x => x.User!);

        return records.Select((r, i) =>
        {
            var doc = doctors.FirstOrDefault(d => d.DoctorID == r.DoctorID);
            return new VisitDto
            {
                VisitNumber = i + 1,
                DoctorName = doc?.User != null ? $"Dr. {doc.User.FirstName} {doc.User.LastName}" : null,
                Record = new MedicalRecordDto
                {
                    RecordID = r.RecordID,
                    PatientID = r.PatientID,
                    DoctorID = r.DoctorID,
                    Diagnosis = r.Diagnosis,
                    Symptoms = r.Symptoms,
                    Treatment = r.Treatment,
                    Notes = r.Notes,
                    VisitDate = r.VisitDate,
                    AppointmentID = r.AppointmentID,
                    FollowUpDate = r.FollowUpDate
                },
                Prescriptions = prescriptions
                    .Where(p => p.RecordID == r.RecordID)
                    .Select(p => new PrescriptionDto
                    {
                        PrescriptionID = p.PrescriptionID,
                        RecordID = p.RecordID,
                        MedicineName = p.MedicineName,
                        Dosage = p.Dosage,
                        Frequency = p.Frequency,
                        Duration = p.Duration,
                        Instructions = p.Instructions
                    }).ToList()
            };
        }).ToList();
    }

    public async Task<ConsultationResultDto> CompleteAsync(
        CompleteConsultationDto dto, int? doctorUserIdOrNullForAdmin)
    {
        var appointment = await _unitOfWork.Repository<Appointment>()
            .FirstOrDefaultAsync(x => x.AppointmentID == dto.AppointmentID && !x.IsDeleted);

        if (appointment == null)
            throw new WorkflowException("Appointment not found.");

        if (doctorUserIdOrNullForAdmin.HasValue)
        {
            var me = await _unitOfWork.Repository<Doctor>()
                .FirstOrDefaultAsync(x => x.UserID == doctorUserIdOrNullForAdmin.Value && !x.IsDeleted);

            if (me == null || me.DoctorID != appointment.DoctorID)
                throw new AccessDeniedException("This appointment belongs to another doctor.");
        }

        if (appointment.Status != AppointmentStatus.CheckedIn)
            throw new WorkflowException(
                $"Consultation can only start after the patient is checked in (current status: {AppointmentStatus.Display(appointment.Status)}).");

        if (string.IsNullOrWhiteSpace(dto.Diagnosis))
            throw new WorkflowException("A diagnosis is required to complete the consultation.");

        if (dto.FollowUpDate.HasValue && dto.FollowUpDate.Value <= DateOnly.FromDateTime(DateTime.Today))
            throw new WorkflowException("The follow-up date must be in the future.");

        var alreadyRecorded = await _unitOfWork.Repository<MedicalRecord>()
            .AnyAsync(x => x.AppointmentID == appointment.AppointmentID && !x.IsDeleted);

        if (alreadyRecorded)
            throw new WorkflowException("A medical record already exists for this visit.");

        var doctor = await _unitOfWork.Repository<Doctor>()
            .FirstOrDefaultAsync(x => x.DoctorID == appointment.DoctorID);

        await using var tx = await _unitOfWork.BeginTransactionAsync();

        // 1. Medical record for this visit.
        var record = new MedicalRecord
        {
            PatientID = appointment.PatientID,
            DoctorID = appointment.DoctorID,
            AppointmentID = appointment.AppointmentID,
            Symptoms = dto.Symptoms,
            Diagnosis = dto.Diagnosis,
            Treatment = dto.Treatment,
            // Billed services are noted on the visit so the charge is explainable later.
            Notes = string.IsNullOrWhiteSpace(dto.ServiceDescription)
                ? dto.Notes
                : $"{dto.Notes}{(string.IsNullOrWhiteSpace(dto.Notes) ? "" : "\n")}Services billed: {dto.ServiceDescription} ({dto.ServiceCharges:N2})",
            FollowUpDate = dto.FollowUpDate,
            VisitDate = DateTime.Now,
            CreatedOn = DateTime.UtcNow,
            IsDeleted = false
        };

        await _unitOfWork.Repository<MedicalRecord>().AddAsync(record);
        await _unitOfWork.SaveChangesAsync();

        // 2. Prescriptions linked to this visit's record.
        var items = dto.Prescriptions
            .Where(p => !string.IsNullOrWhiteSpace(p.MedicineName))
            .ToList();

        foreach (var item in items)
        {
            await _unitOfWork.Repository<Prescription>().AddAsync(new Prescription
            {
                RecordID = record.RecordID,
                MedicineName = item.MedicineName.Trim(),
                Dosage = item.Dosage,
                Frequency = item.Frequency,
                Duration = item.Duration,
                Instructions = item.Instructions,
                CreatedOn = DateTime.UtcNow
            });
        }

        // 3. Appointment → Completed.
        appointment.Status = AppointmentStatus.Completed;
        appointment.UpdatedOn = DateTime.UtcNow;
        await _unitOfWork.Repository<Appointment>().UpdateAsync(appointment);

        // 4. Generated bill (only if the receptionist hasn't created one already).
        var hasBill = await _unitOfWork.Repository<Billing>()
            .AnyAsync(x => x.AppointmentID == appointment.AppointmentID && !x.IsDeleted);

        Billing? bill = null;
        if (!hasBill)
        {
            var amount = (doctor?.ConsultationFee ?? 0m) + Math.Max(0, dto.ServiceCharges);
            bill = new Billing
            {
                AppointmentID = appointment.AppointmentID,
                Amount = amount,
                Discount = 0,
                Tax = 0,
                TotalAmount = amount,
                PaymentMethod = "Cash",
                PaymentStatus = BillStatus.Generated,
                CreatedOn = DateTime.Now
            };
            await _unitOfWork.Repository<Billing>().AddAsync(bill);
        }

        await _unitOfWork.SaveChangesAsync();
        await tx.CommitAsync();

        BillingDto? billDto = bill != null ? await _billingService.GetByIdAsync(bill.BillID) : null;

        return new ConsultationResultDto
        {
            RecordID = record.RecordID,
            AppointmentID = appointment.AppointmentID,
            PrescriptionCount = items.Count,
            Bill = billDto,
            Message = bill != null
                ? $"Consultation saved with {items.Count} prescription(s). A bill of {bill.TotalAmount:N2} was generated for the receptionist."
                : $"Consultation saved with {items.Count} prescription(s)."
        };
    }
}
