import { ChangeDetectionStrategy, Component, Input, ViewEncapsulation } from '@angular/core';

import { ClinicProfile, PrescriptionRecord } from '../../core/models/clinical-ops.model';

// Styles for the printable A4 prescription slip. Kept as one constant so
// the on-screen preview, the printout and the downloadable HTML match.
// Every rule is scoped under .rx-slip (component uses no encapsulation).
export const RX_SLIP_CSS = `
.rx-slip { font-family: Inter, 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #fff; width: 100%; max-width: 794px; margin: 0 auto; padding: 28px 32px; box-sizing: border-box; font-size: 12.5px; line-height: 1.45; }
.rx-slip * { box-sizing: border-box; }
.rx-slip .rs-head { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 14px; border-bottom: 3px solid #0d9488; }
.rx-slip .rs-brand { display: flex; gap: 10px; align-items: center; }
.rx-slip .rs-mark { width: 40px; height: 40px; border-radius: 10px; background: #0d9488; color: #fff; font-weight: 800; font-size: 22px; display: flex; align-items: center; justify-content: center; }
.rx-slip .rs-clinic { font-size: 18px; font-weight: 800; color: #0f766e; margin: 0; }
.rx-slip .rs-sub { color: #475569; font-size: 11.5px; }
.rx-slip .rs-doc { text-align: right; }
.rx-slip .rs-doc strong { display: block; font-size: 14px; }
.rx-slip .rs-meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px 16px; margin: 16px 0; padding: 12px 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; }
.rx-slip .rs-k { display: block; font-size: 9.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #64748b; }
.rx-slip .rs-v { font-weight: 600; }
.rx-slip .rs-vitals { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.rx-slip .rs-vital { border: 1px solid #e2e8f0; border-radius: 999px; padding: 3px 10px; font-size: 11.5px; }
.rx-slip .rs-block { margin: 10px 0 14px; }
.rx-slip .rs-block p { margin: 2px 0 0; white-space: pre-line; }
.rx-slip .rs-rx { font-family: Georgia, 'Times New Roman', serif; font-style: italic; font-size: 28px; color: #0d9488; margin: 4px 0 6px; }
.rx-slip table { width: 100%; border-collapse: collapse; margin: 4px 0 14px; }
.rx-slip th { text-align: left; font-size: 10px; letter-spacing: .05em; text-transform: uppercase; color: #475569; background: #f0fdfa; border-bottom: 1px solid #99f6e4; padding: 7px 8px; }
.rx-slip td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; vertical-align: top; }
.rx-slip td.rs-n { width: 24px; color: #64748b; }
.rx-slip .rs-notes { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 8px; }
.rx-slip .rs-box { border: 1px dashed #cbd5e1; border-radius: 8px; min-height: 60px; padding: 8px 10px; }
.rx-slip .rs-sign { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 36px; }
.rx-slip .rs-line { width: 220px; border-top: 1px solid #0f172a; padding-top: 4px; text-align: center; font-size: 11px; color: #475569; }
.rx-slip .rs-foot { margin-top: 18px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; gap: 12px; }
.rx-slip .rs-status { display: inline-block; font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #e0f2fe; color: #0369a1; }
.rx-slip .rs-status.draft { background: #fef3c7; color: #b45309; }
.rx-slip .rs-status.dispensed { background: #dcfce7; color: #15803d; }
`;

@Component({
  selector: 'sc-rx-slip',
  standalone: false,
  encapsulation: ViewEncapsulation.None,
  styles: [RX_SLIP_CSS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="rx-slip" *ngIf="rx" aria-label="Prescription slip">
      <header class="rs-head">
        <div class="rs-brand">
          <div class="rs-mark">+</div>
          <div>
            <p class="rs-clinic">{{ clinic?.name || rx.clinicName || 'SmartCare Clinic' }}</p>
            <div class="rs-sub" *ngIf="clinic?.address">{{ clinic?.address }}</div>
            <div class="rs-sub" *ngIf="clinic?.phone">Tel: {{ clinic?.phone }}</div>
          </div>
        </div>
        <div class="rs-doc">
          <strong>{{ rx.doctorName }}</strong>
          <div class="rs-sub">{{ rx.doctorSpecialty }}</div>
          <div class="rs-sub" *ngIf="rx.doctorCredentials">{{ rx.doctorCredentials }}</div>
        </div>
      </header>

      <section class="rs-meta">
        <div><span class="rs-k">Rx No.</span><span class="rs-v">{{ rx.status === 'Draft' ? 'Draft (not issued)' : rx.rxNumber }}</span></div>
        <div><span class="rs-k">Date</span><span class="rs-v">{{ (rx.issuedAt || rx.createdAt) | date: 'd MMM y, h:mm a' }}</span></div>
        <div><span class="rs-k">Patient</span><span class="rs-v">{{ rx.patientName }}</span></div>
        <div><span class="rs-k">Age / Sex</span><span class="rs-v">{{ rx.patientAge || '—' }} / {{ rx.patientGender || '—' }}</span></div>
      </section>

      <div class="rs-vitals" *ngIf="hasVitals">
        <span class="rs-vital" *ngIf="rx.vitals.bp">BP <b>{{ rx.vitals.bp }}</b></span>
        <span class="rs-vital" *ngIf="rx.vitals.pulse">Pulse <b>{{ rx.vitals.pulse }}</b></span>
        <span class="rs-vital" *ngIf="rx.vitals.temp">Temp <b>{{ rx.vitals.temp }}</b></span>
        <span class="rs-vital" *ngIf="rx.vitals.spo2">SpO₂ <b>{{ rx.vitals.spo2 }}%</b></span>
      </div>

      <div class="rs-block" *ngIf="rx.diagnosis">
        <span class="rs-k">Diagnosis</span>
        <p>{{ rx.diagnosis }}</p>
      </div>

      <div class="rs-rx">Rx</div>
      <table *ngIf="rx.medications.length">
        <thead>
          <tr><th>#</th><th>Medicine</th><th>Dosage &amp; Frequency</th><th>Duration</th><th>Qty</th><th>Instructions</th></tr>
        </thead>
        <tbody>
          <tr *ngFor="let m of rx.medications; let i = index">
            <td class="rs-n">{{ i + 1 }}</td>
            <td><b>{{ m.medicineName }}</b></td>
            <td>{{ m.dosage }}<span *ngIf="m.dosage && m.frequency"> · </span>{{ m.frequency }}</td>
            <td>{{ m.duration }}</td>
            <td>{{ m.quantity }}</td>
            <td>{{ m.instructions }}</td>
          </tr>
        </tbody>
      </table>
      <p *ngIf="!rx.medications.length" class="rs-sub">No medicines prescribed.</p>

      <div class="rs-block" *ngIf="rx.clinicalNotes">
        <span class="rs-k">Clinical notes</span>
        <p>{{ rx.clinicalNotes }}</p>
      </div>

      <div class="rs-notes">
        <div><span class="rs-k">Pharmacist notes</span><div class="rs-box"></div></div>
        <div><span class="rs-k">Patient notes</span><div class="rs-box"></div></div>
      </div>

      <div class="rs-sign">
        <span class="rs-status" [class.draft]="rx.status === 'Draft'" [class.dispensed]="rx.status === 'Dispensed'">{{ rx.status }}</span>
        <div class="rs-line">{{ rx.doctorName }} — Signature</div>
      </div>

      <footer class="rs-foot">
        <span>Generated by SmartCare · {{ rx.rxNumber !== 'DRAFT' ? rx.rxNumber : 'Draft' }}</span>
        <span>Valid only with the prescribing doctor’s signature.</span>
      </footer>
    </article>
  `
})
export class RxSlip {
  @Input() rx: PrescriptionRecord | null = null;
  @Input() clinic: ClinicProfile | null = null;

  get hasVitals(): boolean {
    const v = this.rx?.vitals;
    return !!v && !!(v.bp || v.pulse || v.temp || v.spo2);
  }
}
