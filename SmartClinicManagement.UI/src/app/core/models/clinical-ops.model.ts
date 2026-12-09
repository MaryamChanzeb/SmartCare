// Data structures for the Prescription (Rx), Emergency (ER) and Pharmacy
// modules. These modules share one client-side store (ClinicalOpsStore);
// their data lives in this browser, not in the SmartCare database.

// ---------------------------------------------------------------- Rx

export type RxStatus = 'Draft' | 'Issued' | 'Dispensed';

export interface Vitals {
  bp?: string;     // e.g. "120/80"
  pulse?: string;  // bpm
  temp?: string;   // °F / °C as typed
  spo2?: string;   // %
}

export interface RxMedication {
  id: string;
  medicineId: string | null;   // null = custom drug not in the pharmacy catalog
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  quantity: number;
}

export interface PrescriptionRecord {
  id: string;
  rxNumber: string;            // assigned when issued; drafts use "DRAFT"
  patientId: number | null;    // SmartCare PatientID when picked from the directory
  patientName: string;
  patientAge: string;
  patientGender: string;
  doctorName: string;
  doctorSpecialty: string;
  doctorCredentials?: string;  // e.g. "MBBS, FCPS · PMC-10001"
  clinicName: string;
  createdAt: string;           // ISO
  issuedAt?: string;           // ISO
  diagnosis: string;
  clinicalNotes: string;
  vitals: Vitals;
  medications: RxMedication[];
  status: RxStatus;
  source?: { kind: 'er'; caseId: string; erNumber: string } | { kind: 'appointment'; appointmentId: number } | null;
}

// ---------------------------------------------------------------- ER

export type TriageLevel = 'Red' | 'Yellow' | 'Green';
export type ErStatus = 'Waiting' | 'In Treatment' | 'Stabilized / Admitted' | 'Discharged';

export interface ErVitals {
  bp?: string;
  hr?: string;
  spo2?: string;
  temp?: string;
}

export interface EmergencyCase {
  id: string;
  erNumber: string;
  patientName: string;
  age: string;
  gender: string;
  phone: string;
  triageLevel: TriageLevel;
  chiefComplaint: string;
  vitals: ErVitals;
  assignedDoctor: string;
  bayId: string | null;
  arrivalTime: string;   // ISO
  status: ErStatus;
  closedAt?: string;     // ISO, set when Stabilized / Admitted or Discharged
}

export interface EmergencyBay {
  id: string;
  label: string;
  status: 'Available' | 'Occupied';
  currentCaseId: string | null;
}

// ---------------------------------------------------------------- Pharmacy

export interface MedicineItem {
  id: string;
  name: string;
  genericName: string;
  sku: string;
  batchNo: string;
  expiryDate: string;    // yyyy-MM-dd
  stockQty: number;
  reorderLevel: number;
  unitPrice: number;     // Rs.
  category: string;
}

export type OrderItemStatus =
  | 'In Stock' | 'Low Stock' | 'Insufficient Stock' | 'Not in Catalog'
  | 'Dispensed' | 'Partially Dispensed' | 'Not Dispensed';

export interface PharmacyOrderItem {
  medicineId: string | null;
  medicineName: string;
  requestedQty: number;
  availableQty: number;      // live stock at last sync
  unitPrice: number;
  status: OrderItemStatus;
  dispensedQty?: number;
}

export interface PharmacyOrder {
  id: string;
  rxId: string;
  rxNumber: string;
  patientName: string;
  doctorName: string;
  items: PharmacyOrderItem[];
  totalAmount: number;       // Σ requestedQty × unitPrice (catalog items)
  paymentStatus: 'Pending' | 'Paid';
  dispenseStatus: 'Pending Sync' | 'Ready' | 'Dispensed';
  createdAt: string;
  dispensedAt?: string;
  dispensedAmount?: number;  // what was actually dispensed (partial dispense)
}

// ---------------------------------------------------------------- Shared

export interface OpsActivity {
  id: string;
  at: string;
  module: 'Rx' | 'ER' | 'Pharmacy';
  message: string;
}

export interface ClinicProfile {
  name: string;
  address: string;
  phone: string;
}
