// Models for the clinic workflow endpoints (slots, queue, consultation,
// visit history, reports). Mirrors Application/DTOs/Workflow on the API.

import { AppointmentModel } from './appointment.model';
import { BillingModel } from './billing.model';
import { MedicalRecordModel } from './medical-record.model';
import { PrescriptionModel } from './prescription.model';

export interface TimeSlot {
  time: string;          // "HH:mm:ss"
  available: boolean;
  reason?: 'Booked' | 'Past' | null;
}

export interface DoctorAvailability {
  doctorID: number;
  date: string;
  slotMinutes: number;
  slots: TimeSlot[];
}

export interface QueueItem {
  appointmentID: number;
  patientID: number;
  patientName: string;
  gender?: string;
  dateOfBirth?: string;
  appointmentTime: string;
  appointmentType?: string;
  status: string;
  previousVisits: number;
}

export interface DoctorQueue {
  doctorID: number;
  date: string;
  checkedIn: QueueItem[];
  upcoming: QueueItem[];
  completedToday: number;
}

export interface ConsultationPrescriptionItem {
  medicineName: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
}

export interface CompleteConsultation {
  appointmentID: number;
  symptoms?: string;
  diagnosis: string;
  treatment?: string;
  notes?: string;
  followUpDate?: string | null;
  prescriptions: ConsultationPrescriptionItem[];
  serviceCharges: number;
  serviceDescription?: string;
}

export interface Visit {
  visitNumber: number;
  record: MedicalRecordModel;
  doctorName?: string;
  prescriptions: PrescriptionModel[];
}

export interface ConsultationContext {
  appointment: AppointmentModel;
  patientID: number;
  patientName: string;
  gender?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  allergies?: string;
  medicalHistory?: string;
  consultationFee: number;
  visits: Visit[];
}

export interface ConsultationResult {
  recordID: number;
  appointmentID: number;
  prescriptionCount: number;
  bill?: BillingModel | null;
  message: string;
}

export interface DoctorLoad {
  doctorID: number;
  doctorName: string;
  specialization?: string;
  totalAppointments: number;
  completed: number;
  cancelled: number;
  upcoming: number;
  revenue: number;
}

export interface ClinicReport {
  from: string;
  to: string;
  patientsSeen: number;
  consultations: number;
  newPatients: number;
  revenue: number;
  outstanding: number;
  patientsSeenByDay: { label: string; count: number }[];
  revenueByDay: { label: string; revenue: number }[];
  doctorLoad: DoctorLoad[];
  appointmentStatus: { status: string; count: number }[];
  billStatus: { status: string; count: number }[];
}
