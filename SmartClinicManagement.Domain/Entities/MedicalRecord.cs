using SmartClinicManagement.Domain.Common;

namespace SmartClinicManagement.Domain.Entities;

public class MedicalRecord : BaseEntity
{
    public int RecordID { get; set; }

    public int PatientID { get; set; }

    public int DoctorID { get; set; }

    public string? Diagnosis { get; set; }

    public string? Symptoms { get; set; }

    public string? Treatment { get; set; }

    public string? Notes { get; set; }

    public DateTime? VisitDate { get; set; }

    // Links the record to the visit (appointment) it was created for, so the
    // chain Appointment → Medical Record → Prescription → Bill is traceable.
    public int? AppointmentID { get; set; }

    // Follow-up date set by the doctor during consultation.
    public DateOnly? FollowUpDate { get; set; }
}