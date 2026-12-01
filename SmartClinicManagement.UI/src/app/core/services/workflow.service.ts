import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import {
  ClinicReport,
  CompleteConsultation,
  ConsultationContext,
  ConsultationResult,
  DoctorAvailability,
  DoctorQueue,
  Visit
} from '../models/workflow.model';
import { BillingModel } from '../models/billing.model';

// Clinic workflow endpoints added for the proposal's patient journey:
// slots → check-in → doctor queue → consultation → bill → payment, plus
// visit history and admin reports. Kept separate so the existing services
// (and every component using them) are untouched.
@Injectable({ providedIn: 'root' })
export class WorkflowService {

  private api = environment.apiUrl;

  constructor(private http: HttpClient) { }

  // ---- Appointments ----

  getAvailableSlots(doctorId: number, date: string): Observable<DoctorAvailability> {
    const params = new HttpParams().set('doctorId', doctorId).set('date', date);
    return this.http.get<DoctorAvailability>(`${this.api}/Appointments/available-slots`, { params });
  }

  checkIn(appointmentId: number): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(`${this.api}/Appointments/${appointmentId}/check-in`, {});
  }

  confirm(appointmentId: number): Observable<{ message: string }> {
    return this.http.put<{ message: string }>(`${this.api}/Appointments/${appointmentId}/confirm`, {});
  }

  getMyQueue(): Observable<DoctorQueue> {
    return this.http.get<DoctorQueue>(`${this.api}/Appointments/queue`);
  }

  // ---- Consultation & visit history ----

  getConsultationContext(appointmentId: number): Observable<ConsultationContext> {
    return this.http.get<ConsultationContext>(`${this.api}/Consultations/appointment/${appointmentId}`);
  }

  completeConsultation(payload: CompleteConsultation): Observable<ConsultationResult> {
    return this.http.post<ConsultationResult>(`${this.api}/Consultations`, payload);
  }

  getVisits(patientId: number): Observable<Visit[]> {
    return this.http.get<Visit[]>(`${this.api}/Consultations/visits/${patientId}`);
  }

  getMyVisits(): Observable<Visit[]> {
    return this.http.get<Visit[]>(`${this.api}/Consultations/my-visits`);
  }

  // ---- Billing ----

  issueBill(billId: number): Observable<{ message: string; bill: BillingModel }> {
    return this.http.put<{ message: string; bill: BillingModel }>(`${this.api}/Billing/${billId}/issue`, {});
  }

  recordPayment(billId: number, amount: number, transactionReference?: string): Observable<any> {
    return this.http.post(`${this.api}/Payments`, {
      billID: billId,
      amount,
      transactionReference: transactionReference || null,
      status: 'Success'
    });
  }

  // ---- Reports ----

  getReport(from?: string, to?: string): Observable<ClinicReport> {
    let params = new HttpParams();
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    return this.http.get<ClinicReport>(`${this.api}/Dashboard/reports`, { params });
  }
}

// Pulls the API's error message out of an HttpErrorResponse.
export function apiErrorMessage(err: any, fallback = 'Something went wrong. Please try again.'): string {
  return err?.error?.message || err?.error?.Message ||
    (typeof err?.error === 'string' ? err.error : '') || fallback;
}
