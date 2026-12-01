using System.ComponentModel.DataAnnotations;
using SmartClinicManagement.Application.DTOs.Appointments;
using SmartClinicManagement.Application.DTOs.Billing;
using SmartClinicManagement.Application.DTOs.MedicalRecords;
using SmartClinicManagement.Application.DTOs.Prescriptions;

namespace SmartClinicManagement.Application.DTOs.Workflow;

// ---------------------------------------------------------------- Slots

public class TimeSlotDto
{
    public TimeOnly Time { get; set; }
    public bool Available { get; set; }

    // "Booked" or "Past" when unavailable — lets the UI explain why.
    public string? Reason { get; set; }
}

public class DoctorAvailabilityDto
{
    public int DoctorID { get; set; }
    public DateOnly Date { get; set; }
    public int SlotMinutes { get; set; }
    public List<TimeSlotDto> Slots { get; set; } = new();
}

// ------------------------------------------------------- Doctor queue

public class QueueItemDto
{
    public int AppointmentID { get; set; }
    public int PatientID { get; set; }
    public string PatientName { get; set; } = string.Empty;
    public string? Gender { get; set; }
    public DateOnly? DateOfBirth { get; set; }
    public TimeOnly AppointmentTime { get; set; }
    public string? AppointmentType { get; set; }
    public string Status { get; set; } = string.Empty;
    public int PreviousVisits { get; set; }
}

public class DoctorQueueDto
{
    public int DoctorID { get; set; }
    public DateOnly Date { get; set; }

    // Patients who have arrived and are waiting for the doctor.
    public List<QueueItemDto> CheckedIn { get; set; } = new();

    // Booked/confirmed for today but not arrived yet.
    public List<QueueItemDto> Upcoming { get; set; } = new();

    public int CompletedToday { get; set; }
}

// -------------------------------------------------------- Consultation

public class ConsultationPrescriptionItemDto
{
    [Required]
    public string MedicineName { get; set; } = string.Empty;
    public string? Dosage { get; set; }
    public string? Frequency { get; set; }
    public string? Duration { get; set; }
    public string? Instructions { get; set; }
}

public class CompleteConsultationDto
{
    [Required]
    public int AppointmentID { get; set; }

    public string? Symptoms { get; set; }

    [Required]
    public string Diagnosis { get; set; } = string.Empty;

    public string? Treatment { get; set; }
    public string? Notes { get; set; }
    public DateOnly? FollowUpDate { get; set; }

    public List<ConsultationPrescriptionItemDto> Prescriptions { get; set; } = new();

    // Extra service charges (lab work, procedures) added on top of the
    // doctor's consultation fee when the bill is generated.
    [Range(0, 10_000_000)]
    public decimal ServiceCharges { get; set; }
    public string? ServiceDescription { get; set; }
}

public class VisitDto
{
    public int VisitNumber { get; set; }
    public MedicalRecordDto Record { get; set; } = new();
    public string? DoctorName { get; set; }
    public List<PrescriptionDto> Prescriptions { get; set; } = new();
}

public class ConsultationContextDto
{
    public AppointmentDto Appointment { get; set; } = new();
    public int PatientID { get; set; }
    public string PatientName { get; set; } = string.Empty;
    public string? Gender { get; set; }
    public DateOnly? DateOfBirth { get; set; }
    public string? BloodGroup { get; set; }
    public string? Allergies { get; set; }
    public string? MedicalHistory { get; set; }
    public decimal ConsultationFee { get; set; }

    // Oldest first: Visit 1, Visit 2, ...
    public List<VisitDto> Visits { get; set; } = new();
}

public class ConsultationResultDto
{
    public int RecordID { get; set; }
    public int AppointmentID { get; set; }
    public int PrescriptionCount { get; set; }
    public BillingDto? Bill { get; set; }
    public string Message { get; set; } = string.Empty;
}

// ------------------------------------------------------------- Reports

public class DailyCountDto
{
    public string Label { get; set; } = string.Empty;
    public int Count { get; set; }
}

public class RevenuePointDto
{
    public string Label { get; set; } = string.Empty;
    public decimal Revenue { get; set; }
}

public class DoctorLoadDto
{
    public int DoctorID { get; set; }
    public string DoctorName { get; set; } = string.Empty;
    public string? Specialization { get; set; }
    public int TotalAppointments { get; set; }
    public int Completed { get; set; }
    public int Cancelled { get; set; }
    public int Upcoming { get; set; }
    public decimal Revenue { get; set; }
}

public class StatusCountDto
{
    public string Status { get; set; } = string.Empty;
    public int Count { get; set; }
}

public class ClinicReportDto
{
    public DateOnly From { get; set; }
    public DateOnly To { get; set; }
    public int PatientsSeen { get; set; }
    public int Consultations { get; set; }
    public int NewPatients { get; set; }
    public decimal Revenue { get; set; }
    public decimal Outstanding { get; set; }
    public List<DailyCountDto> PatientsSeenByDay { get; set; } = new();
    public List<RevenuePointDto> RevenueByDay { get; set; } = new();
    public List<DoctorLoadDto> DoctorLoad { get; set; } = new();
    public List<StatusCountDto> AppointmentStatus { get; set; } = new();
    public List<StatusCountDto> BillStatus { get; set; } = new();
}
