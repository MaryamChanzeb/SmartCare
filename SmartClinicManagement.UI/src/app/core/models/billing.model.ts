export interface BillingModel {
  billID: number;
  appointmentID: number;
  amount: number;
  discount: number;
  tax: number;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;   // Generated | Pending | PartiallyPaid | Paid
  // Enriched by the API.
  patientID?: number;
  doctorID?: number;
  paymentDate?: string;
  transactionReference?: string;
  amountPaid?: number;
  balanceDue?: number;
  createdOn?: string;
}

export interface CreateBillingModel {
  appointmentID: number | null;
  amount: number;
  discount: number;
  tax: number;
  paymentMethod: string;
}

export interface MarkBillPaidModel {
  paymentMethod: string;
}
