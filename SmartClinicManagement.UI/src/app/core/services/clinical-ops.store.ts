import { Injectable, computed, effect, signal } from '@angular/core';

import {
  ClinicProfile,
  EmergencyBay,
  EmergencyCase,
  ErStatus,
  MedicineItem,
  OpsActivity,
  OrderItemStatus,
  PharmacyOrder,
  PharmacyOrderItem,
  PrescriptionRecord,
  TriageLevel
} from '../models/clinical-ops.model';

// One store connects the Rx, ER and Pharmacy modules:
//   Issue Rx      → creates a PharmacyOrder (auto-synced against stock)
//   Restock       → re-syncs every open order (Ready / Pending Sync)
//   Dispense      → deducts stock, marks the order and its Rx "Dispensed"
//   ER close      → frees the bay
// State lives in signals (so every view updates at once) and is saved to
// localStorage. It is browser-local sample data, NOT the SmartCare database.

const STORAGE_KEY = 'sc.clinicalOps.v1';
const TRIAGE_RANK: Record<TriageLevel, number> = { Red: 0, Yellow: 1, Green: 2 };
const CLOSED: ErStatus[] = ['Stabilized / Admitted', 'Discharged'];

interface Snapshot {
  version: 1;
  prescriptions: PrescriptionRecord[];
  erCases: EmergencyCase[];
  bays: EmergencyBay[];
  inventory: MedicineItem[];
  orders: PharmacyOrder[];
  activity: OpsActivity[];
  counters: { rx: number; er: number };
  clinic: ClinicProfile;
}

export interface DispenseResult {
  ok: boolean;
  partial: boolean;
  shortfalls: { medicineName: string; requested: number; available: number }[];
  amount: number;
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysFromNow = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d); };
const minutesAgo = (n: number) => new Date(Date.now() - n * 60000).toISOString();

@Injectable({ providedIn: 'root' })
export class ClinicalOpsStore {

  // ---------------- State ----------------
  readonly prescriptions = signal<PrescriptionRecord[]>([]);
  readonly erCases = signal<EmergencyCase[]>([]);
  readonly bays = signal<EmergencyBay[]>([]);
  readonly inventory = signal<MedicineItem[]>([]);
  readonly orders = signal<PharmacyOrder[]>([]);
  readonly activity = signal<OpsActivity[]>([]);
  readonly clinic = signal<ClinicProfile>({ name: 'SmartCare Clinic', address: '', phone: '' });
  private counters = { rx: 0, er: 0 };

  // ---------------- Derived ----------------
  readonly activeErCases = computed(() =>
    this.erCases()
      .filter(c => !CLOSED.includes(c.status))
      .sort((a, b) => TRIAGE_RANK[a.triageLevel] - TRIAGE_RANK[b.triageLevel] || a.arrivalTime.localeCompare(b.arrivalTime)));

  readonly closedErCases = computed(() =>
    this.erCases().filter(c => CLOSED.includes(c.status))
      .sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? '')));

  readonly availableBays = computed(() => this.bays().filter(b => b.status === 'Available'));

  readonly pendingOrders = computed(() =>
    this.orders().filter(o => o.dispenseStatus !== 'Dispensed')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)));

  readonly lowStockItems = computed(() => this.inventory().filter(m => m.stockQty <= m.reorderLevel));

  readonly expiringItems = computed(() => {
    const limit = daysFromNow(30);
    return this.inventory().filter(m => m.expiryDate <= limit);
  });

  readonly todayRevenue = computed(() => {
    const today = isoDay(new Date());
    return this.orders()
      .filter(o => o.dispenseStatus === 'Dispensed' && o.paymentStatus === 'Paid' && !!o.dispensedAt && isoDay(new Date(o.dispensedAt)) === today)
      .reduce((n, o) => n + (o.dispensedAmount ?? o.totalAmount), 0);
  });

  readonly counts = computed(() => ({
    activeEr: this.activeErCases().length,
    criticalEr: this.activeErCases().filter(c => c.triageLevel === 'Red').length,
    pendingRx: this.pendingOrders().length,
    lowStock: this.lowStockItems().length
  }));

  constructor() {
    this.load();
    // Save on every change.
    effect(() => {
      const snap: Snapshot = {
        version: 1,
        prescriptions: this.prescriptions(),
        erCases: this.erCases(),
        bays: this.bays(),
        inventory: this.inventory(),
        orders: this.orders(),
        activity: this.activity(),
        counters: this.counters,
        clinic: this.clinic()
      };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snap)); } catch { /* storage full/blocked */ }
    });
  }

  // ================================================================ Rx

  saveDraft(rx: PrescriptionRecord): PrescriptionRecord {
    const draft: PrescriptionRecord = { ...rx, status: 'Draft', rxNumber: 'DRAFT', createdAt: rx.createdAt || new Date().toISOString() };
    this.prescriptions.update(list => list.some(p => p.id === draft.id)
      ? list.map(p => p.id === draft.id ? draft : p)
      : [draft, ...list]);
    this.log('Rx', `Draft saved for ${draft.patientName || 'unnamed patient'}`);
    return draft;
  }

  deleteDraft(id: string): void {
    this.prescriptions.update(list => list.filter(p => !(p.id === id && p.status === 'Draft')));
  }

  // Validation shared by the UI and issueRx.
  validate(rx: PrescriptionRecord): string | null {
    if (!rx.patientName.trim()) return 'Add the patient’s name.';
    const meds = rx.medications.filter(m => m.medicineName.trim());
    if (!rx.diagnosis.trim() && !meds.length) return 'Add a diagnosis or at least one medicine.';
    if (meds.some(m => !(m.quantity > 0))) return 'Every medicine needs a quantity greater than zero.';
    return null;
  }

  issueRx(rx: PrescriptionRecord): { rx: PrescriptionRecord; order: PharmacyOrder | null } {
    const error = this.validate(rx);
    if (error) throw new Error(error);

    this.counters.rx++;
    const now = new Date();
    const issued: PrescriptionRecord = {
      ...rx,
      medications: rx.medications.filter(m => m.medicineName.trim()),
      rxNumber: `RX-${isoDay(now).replace(/-/g, '')}-${String(this.counters.rx).padStart(4, '0')}`,
      status: 'Issued',
      createdAt: rx.createdAt || now.toISOString(),
      issuedAt: now.toISOString()
    };

    this.prescriptions.update(list => [issued, ...list.filter(p => p.id !== issued.id)]);
    const order = issued.medications.length ? this.createOrder(issued) : null;
    this.log('Rx', `${issued.rxNumber} issued for ${issued.patientName}${order ? ' — sent to Pharmacy' : ''}`);
    return { rx: issued, order };
  }

  private createOrder(rx: PrescriptionRecord): PharmacyOrder {
    const items: PharmacyOrderItem[] = rx.medications.map(m => {
      const med = m.medicineId ? this.inventory().find(i => i.id === m.medicineId) : this.matchCatalog(m.medicineName);
      return {
        medicineId: med?.id ?? null,
        medicineName: med?.name ?? m.medicineName,
        requestedQty: m.quantity,
        availableQty: med?.stockQty ?? 0,
        unitPrice: med?.unitPrice ?? 0,
        status: 'In Stock' as OrderItemStatus
      };
    });
    const order: PharmacyOrder = {
      id: newId(),
      rxId: rx.id,
      rxNumber: rx.rxNumber,
      patientName: rx.patientName,
      doctorName: rx.doctorName,
      items,
      totalAmount: items.reduce((n, i) => n + i.requestedQty * i.unitPrice, 0),
      paymentStatus: 'Pending',
      dispenseStatus: 'Pending Sync',
      createdAt: new Date().toISOString()
    };
    this.orders.update(list => [this.syncOrder(order), ...list]);
    return order;
  }

  // Custom drug names typed by the doctor still match catalog items by name.
  private matchCatalog(name: string): MedicineItem | undefined {
    const n = name.trim().toLowerCase();
    return this.inventory().find(i => i.name.toLowerCase() === n || i.genericName.toLowerCase() === n);
  }

  // ================================================================ ER

  addErCase(intake: Omit<EmergencyCase, 'id' | 'erNumber' | 'arrivalTime' | 'status' | 'bayId'>): EmergencyCase {
    this.counters.er++;
    const c: EmergencyCase = {
      ...intake,
      id: newId(),
      erNumber: `ER-${String(this.counters.er).padStart(4, '0')}`,
      arrivalTime: new Date().toISOString(),
      status: 'Waiting',
      bayId: null
    };
    this.erCases.update(list => [...list, c]);
    this.log('ER', `${c.erNumber} ${c.patientName} — triage ${c.triageLevel}`);
    return c;
  }

  assignBay(caseId: string, bayId: string): void {
    const bay = this.bays().find(b => b.id === bayId);
    const c = this.erCases().find(x => x.id === caseId);
    if (!bay || !c) throw new Error('Case or bay not found.');
    if (bay.status === 'Occupied' && bay.currentCaseId !== caseId) throw new Error(`${bay.label} is occupied.`);

    const previousBay = c.bayId;
    this.bays.update(list => list.map(b => {
      if (b.id === bayId) return { ...b, status: 'Occupied', currentCaseId: caseId };
      if (b.id === previousBay) return { ...b, status: 'Available', currentCaseId: null };
      return b;
    }));
    this.erCases.update(list => list.map(x => x.id === caseId
      ? { ...x, bayId, status: x.status === 'Waiting' ? 'In Treatment' : x.status }
      : x));
    this.log('ER', `${c.erNumber} ${c.patientName} → ${bay.label}`);
  }

  // Start treatment: keeps the current bay, or takes the first free one.
  startTreatment(caseId: string): string {
    const c = this.erCases().find(x => x.id === caseId);
    if (!c) throw new Error('Case not found.');
    if (c.bayId) {
      this.erCases.update(list => list.map(x => x.id === caseId ? { ...x, status: 'In Treatment' } : x));
      return this.bays().find(b => b.id === c.bayId)?.label ?? '';
    }
    const free = this.availableBays()[0];
    if (!free) throw new Error('All ER bays are occupied. Free a bay first.');
    this.assignBay(caseId, free.id);
    return free.label;
  }

  // Stabilized / Admitted or Discharged release the bay automatically.
  setErStatus(caseId: string, status: ErStatus): string | null {
    const c = this.erCases().find(x => x.id === caseId);
    if (!c) throw new Error('Case not found.');
    const closing = CLOSED.includes(status);
    const bay = c.bayId ? this.bays().find(b => b.id === c.bayId) : undefined;

    this.erCases.update(list => list.map(x => x.id === caseId
      ? { ...x, status, bayId: closing ? null : x.bayId, closedAt: closing ? new Date().toISOString() : undefined }
      : x));

    if (closing && bay) {
      this.bays.update(list => list.map(b => b.id === bay.id ? { ...b, status: 'Available', currentCaseId: null } : b));
      this.log('ER', `${c.erNumber} ${status.toLowerCase()} — ${bay.label} freed`);
      return bay.label;
    }
    this.log('ER', `${c.erNumber} ${c.patientName} → ${status}`);
    return null;
  }

  erCase(id: string): EmergencyCase | undefined {
    return this.erCases().find(c => c.id === id);
  }

  // ================================================================ Pharmacy

  private itemStatus(requested: number, med: MedicineItem | undefined): OrderItemStatus {
    if (!med) return 'Not in Catalog';
    if (med.stockQty < requested) return 'Insufficient Stock';
    if (med.stockQty - requested <= med.reorderLevel) return 'Low Stock';
    return 'In Stock';
  }

  private syncOrder(order: PharmacyOrder): PharmacyOrder {
    if (order.dispenseStatus === 'Dispensed') return order;
    const items = order.items.map(it => {
      const med = it.medicineId ? this.inventory().find(m => m.id === it.medicineId) : undefined;
      return { ...it, availableQty: med?.stockQty ?? 0, unitPrice: med?.unitPrice ?? it.unitPrice, status: this.itemStatus(it.requestedQty, med) };
    });
    const allAvailable = items.every(i => i.status === 'In Stock' || i.status === 'Low Stock');
    return {
      ...order,
      items,
      totalAmount: items.reduce((n, i) => n + i.requestedQty * i.unitPrice, 0),
      dispenseStatus: allAvailable ? 'Ready' : 'Pending Sync'
    };
  }

  // Auto-sync: every open order re-checks live stock.
  private syncAllOrders(): void {
    this.orders.update(list => list.map(o => this.syncOrder(o)));
  }

  restock(medicineId: string, qty: number): void {
    if (!(qty > 0)) throw new Error('Restock quantity must be greater than zero.');
    const med = this.inventory().find(m => m.id === medicineId);
    if (!med) throw new Error('Medicine not found.');
    this.inventory.update(list => list.map(m => m.id === medicineId ? { ...m, stockQty: m.stockQty + Math.floor(qty) } : m));
    this.syncAllOrders();
    this.log('Pharmacy', `Restocked ${med.name} +${Math.floor(qty)}`);
  }

  setPayment(orderId: string, status: 'Pending' | 'Paid'): void {
    this.orders.update(list => list.map(o => o.id === orderId ? { ...o, paymentStatus: status } : o));
  }

  // Checks stock for an order without changing anything.
  shortfalls(orderId: string): DispenseResult['shortfalls'] {
    const order = this.orders().find(o => o.id === orderId);
    if (!order) return [];
    return order.items
      .map(it => {
        const med = it.medicineId ? this.inventory().find(m => m.id === it.medicineId) : undefined;
        return { medicineName: it.medicineName, requested: it.requestedQty, available: med?.stockQty ?? 0 };
      })
      .filter(s => s.available < s.requested);
  }

  // Dispense & Complete. Without allowPartial, any shortfall blocks the
  // dispense (stock never goes negative). With allowPartial, each line
  // gets min(requested, in stock) and the bill reflects what was given.
  dispense(orderId: string, allowPartial = false): DispenseResult {
    const order = this.orders().find(o => o.id === orderId);
    if (!order) throw new Error('Order not found.');
    if (order.dispenseStatus === 'Dispensed') throw new Error('This order is already dispensed.');

    const shortfalls = this.shortfalls(orderId);
    if (shortfalls.length && !allowPartial) return { ok: false, partial: false, shortfalls, amount: 0 };

    const stock = new Map(this.inventory().map(m => [m.id, m.stockQty]));
    let amount = 0;
    const items = order.items.map(it => {
      const have = it.medicineId ? stock.get(it.medicineId) ?? 0 : 0;
      const give = Math.min(it.requestedQty, have);
      if (it.medicineId && give > 0) stock.set(it.medicineId, have - give);
      amount += give * it.unitPrice;
      const status: OrderItemStatus = give === it.requestedQty ? 'Dispensed' : give > 0 ? 'Partially Dispensed' : 'Not Dispensed';
      return { ...it, dispensedQty: give, availableQty: have, status };
    });

    this.inventory.update(list => list.map(m => stock.has(m.id) ? { ...m, stockQty: stock.get(m.id)! } : m));
    const now = new Date().toISOString();
    this.orders.update(list => list.map(o => o.id === orderId
      ? { ...o, items, dispenseStatus: 'Dispensed', paymentStatus: 'Paid', dispensedAt: now, dispensedAmount: amount }
      : o));
    this.prescriptions.update(list => list.map(p => p.id === order.rxId ? { ...p, status: 'Dispensed' } : p));
    this.syncAllOrders();

    const partial = shortfalls.length > 0;
    this.log('Pharmacy', `${order.rxNumber} ${partial ? 'partially ' : ''}dispensed to ${order.patientName} — Rs. ${amount.toLocaleString()}`);
    return { ok: true, partial, shortfalls, amount };
  }

  // ================================================================ Misc

  updateClinic(profile: ClinicProfile): void {
    this.clinic.set({ name: profile.name.trim() || 'SmartCare Clinic', address: profile.address.trim(), phone: profile.phone.trim() });
  }

  private log(module: OpsActivity['module'], message: string): void {
    this.activity.update(list => [{ id: newId(), at: new Date().toISOString(), module, message }, ...list].slice(0, 60));
  }

  resetSampleData(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.seed();
  }

  // ---------------- Persistence & sample data ----------------
  private load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Snapshot;
        if (s?.version === 1) {
          this.prescriptions.set(s.prescriptions ?? []);
          this.erCases.set(s.erCases ?? []);
          this.bays.set(s.bays ?? []);
          this.inventory.set(s.inventory ?? []);
          this.orders.set(s.orders ?? []);
          this.activity.set(s.activity ?? []);
          this.counters = s.counters ?? { rx: 0, er: 0 };
          if (s.clinic) this.clinic.set(s.clinic);
          return;
        }
      }
    } catch { /* corrupt storage → reseed */ }
    this.seed();
  }

  private seed(): void {
    const inv: MedicineItem[] = [
      { id: 'med-001', name: 'Panadol 500mg', genericName: 'Paracetamol', sku: 'ANL-500', batchNo: 'PN2411', expiryDate: daysFromNow(420), stockQty: 240, reorderLevel: 60, unitPrice: 4, category: 'Analgesic' },
      { id: 'med-002', name: 'Brufen 400mg', genericName: 'Ibuprofen', sku: 'ANL-400', batchNo: 'BF2408', expiryDate: daysFromNow(210), stockQty: 35, reorderLevel: 40, unitPrice: 9, category: 'Analgesic' },
      { id: 'med-003', name: 'Augmentin 625mg', genericName: 'Amoxicillin + Clavulanate', sku: 'ABX-625', batchNo: 'AG2412', expiryDate: daysFromNow(300), stockQty: 84, reorderLevel: 30, unitPrice: 38, category: 'Antibiotic' },
      { id: 'med-004', name: 'Azomax 500mg', genericName: 'Azithromycin', sku: 'ABX-500', batchNo: 'AZ2409', expiryDate: daysFromNow(22), stockQty: 18, reorderLevel: 20, unitPrice: 55, category: 'Antibiotic' },
      { id: 'med-005', name: 'Risek 20mg', genericName: 'Omeprazole', sku: 'GI-020', batchNo: 'RS2407', expiryDate: daysFromNow(180), stockQty: 150, reorderLevel: 40, unitPrice: 12, category: 'Gastro' },
      { id: 'med-006', name: 'Softin 10mg', genericName: 'Loratadine', sku: 'AH-010', batchNo: 'SF2405', expiryDate: daysFromNow(12), stockQty: 60, reorderLevel: 20, unitPrice: 7, category: 'Antihistamine' },
      { id: 'med-007', name: 'Ventolin Inhaler', genericName: 'Salbutamol', sku: 'RS-100', batchNo: 'VN2410', expiryDate: daysFromNow(365), stockQty: 9, reorderLevel: 10, unitPrice: 480, category: 'Respiratory' },
      { id: 'med-008', name: 'Norvasc 5mg', genericName: 'Amlodipine', sku: 'CV-005', batchNo: 'NV2406', expiryDate: daysFromNow(250), stockQty: 120, reorderLevel: 30, unitPrice: 16, category: 'Cardiovascular' },
      { id: 'med-009', name: 'Disprin CV 75mg', genericName: 'Aspirin', sku: 'CV-075', batchNo: 'DS2402', expiryDate: daysFromNow(-5), stockQty: 40, reorderLevel: 25, unitPrice: 3, category: 'Cardiovascular' },
      { id: 'med-010', name: 'ORS Sachet', genericName: 'Oral Rehydration Salts', sku: 'GI-ORS', batchNo: 'OR2411', expiryDate: daysFromNow(500), stockQty: 200, reorderLevel: 50, unitPrice: 25, category: 'Gastro' },
      { id: 'med-011', name: 'Normal Saline 500ml', genericName: 'Sodium Chloride 0.9%', sku: 'ER-NS5', batchNo: 'NS2410', expiryDate: daysFromNow(400), stockQty: 14, reorderLevel: 15, unitPrice: 150, category: 'Emergency' },
      { id: 'med-012', name: 'Surbex Z', genericName: 'Multivitamin + Zinc', sku: 'VIT-SBZ', batchNo: 'SZ2409', expiryDate: daysFromNow(330), stockQty: 90, reorderLevel: 20, unitPrice: 22, category: 'Vitamins' }
    ];
    this.inventory.set(inv);

    this.bays.set([
      { id: 'bay-1', label: 'ER-Bay 01', status: 'Occupied', currentCaseId: 'er-s1' },
      { id: 'bay-2', label: 'ER-Bay 02', status: 'Available', currentCaseId: null },
      { id: 'bay-3', label: 'ER-Bay 03', status: 'Occupied', currentCaseId: 'er-s4' },
      { id: 'bay-4', label: 'ER-Bay 04', status: 'Available', currentCaseId: null }
    ]);

    this.erCases.set([
      { id: 'er-s1', erNumber: 'ER-0001', patientName: 'Kashif Mehmood', age: '58', gender: 'Male', phone: '', triageLevel: 'Red', chiefComplaint: 'Chest pain radiating to left arm', vitals: { bp: '160/100', hr: '112', spo2: '93', temp: '98.6' }, assignedDoctor: 'Dr. On-call', bayId: 'bay-1', arrivalTime: minutesAgo(42), status: 'In Treatment' },
      { id: 'er-s2', erNumber: 'ER-0002', patientName: 'Nida Farooq', age: '27', gender: 'Female', phone: '', triageLevel: 'Yellow', chiefComplaint: 'High fever and vomiting', vitals: { bp: '110/70', hr: '104', spo2: '97', temp: '102.4' }, assignedDoctor: 'Dr. On-call', bayId: null, arrivalTime: minutesAgo(25), status: 'Waiting' },
      { id: 'er-s3', erNumber: 'ER-0003', patientName: 'Ahmed Raza', age: '9', gender: 'Male', phone: '', triageLevel: 'Green', chiefComplaint: 'Minor forearm laceration', vitals: { bp: '', hr: '96', spo2: '99', temp: '98.4' }, assignedDoctor: '', bayId: null, arrivalTime: minutesAgo(18), status: 'Waiting' },
      { id: 'er-s4', erNumber: 'ER-0004', patientName: 'Sadia Iqbal', age: '41', gender: 'Female', phone: '', triageLevel: 'Yellow', chiefComplaint: 'Asthma exacerbation', vitals: { bp: '130/85', hr: '108', spo2: '91', temp: '99.1' }, assignedDoctor: 'Dr. On-call', bayId: 'bay-3', arrivalTime: minutesAgo(55), status: 'In Treatment' }
    ]);

    const rx1: PrescriptionRecord = {
      id: 'rx-s1', rxNumber: `RX-${isoDay(new Date()).replace(/-/g, '')}-0001`, patientId: null,
      patientName: 'Usman Tariq', patientAge: '34', patientGender: 'Male', doctorName: 'Dr. Sample Physician', doctorSpecialty: 'General Medicine',
      clinicName: 'SmartCare Clinic', createdAt: minutesAgo(95), issuedAt: minutesAgo(95),
      diagnosis: 'Acute pharyngitis', clinicalNotes: 'Warm saline gargles. Review in 5 days if no improvement.',
      vitals: { bp: '118/76', pulse: '88', temp: '100.8', spo2: '98' },
      medications: [
        { id: newId(), medicineId: 'med-003', medicineName: 'Augmentin 625mg', dosage: '625mg', frequency: '1-0-1 after meals', duration: '5 days', instructions: 'Complete the course', quantity: 10 },
        { id: newId(), medicineId: 'med-001', medicineName: 'Panadol 500mg', dosage: '500mg', frequency: '1-1-1 as needed', duration: '3 days', instructions: 'For fever', quantity: 9 }
      ],
      status: 'Issued', source: null
    };
    const rx2: PrescriptionRecord = {
      id: 'rx-s2', rxNumber: `RX-${isoDay(new Date()).replace(/-/g, '')}-0002`, patientId: null,
      patientName: 'Hina Shah', patientAge: '29', patientGender: 'Female', doctorName: 'Dr. Sample Physician', doctorSpecialty: 'General Medicine',
      clinicName: 'SmartCare Clinic', createdAt: minutesAgo(180), issuedAt: minutesAgo(180),
      diagnosis: 'Seasonal allergic rhinitis', clinicalNotes: '', vitals: {},
      medications: [
        { id: newId(), medicineId: 'med-006', medicineName: 'Softin 10mg', dosage: '10mg', frequency: '0-0-1 at night', duration: '10 days', instructions: '', quantity: 10 }
      ],
      status: 'Dispensed', source: null
    };
    const rx3: PrescriptionRecord = {
      id: 'rx-s3', rxNumber: `RX-${isoDay(new Date()).replace(/-/g, '')}-0003`, patientId: null,
      patientName: 'Bilal Hussain', patientAge: '47', patientGender: 'Male', doctorName: 'Dr. Sample Physician', doctorSpecialty: 'General Medicine',
      clinicName: 'SmartCare Clinic', createdAt: minutesAgo(30), issuedAt: minutesAgo(30),
      diagnosis: 'Acute bronchospasm', clinicalNotes: 'Spacer technique explained.', vitals: { spo2: '94' },
      medications: [
        { id: newId(), medicineId: 'med-007', medicineName: 'Ventolin Inhaler', dosage: '100mcg', frequency: '2 puffs when needed', duration: '1 month', instructions: 'Max 8 puffs/day', quantity: 12 },
        { id: newId(), medicineId: 'med-004', medicineName: 'Azomax 500mg', dosage: '500mg', frequency: '1-0-0', duration: '3 days', instructions: 'Before breakfast', quantity: 3 }
      ],
      status: 'Issued', source: null
    };
    this.prescriptions.set([rx3, rx1, rx2]);
    this.counters = { rx: 3, er: 4 };

    this.orders.set([]);
    for (const rx of [rx2, rx1, rx3]) this.createOrder(rx);
    // rx2 was dispensed and paid earlier today (counts towards today's revenue).
    const o2 = this.orders().find(o => o.rxId === 'rx-s2')!;
    this.orders.update(list => list.map(o => o.id === o2.id
      ? { ...o, dispenseStatus: 'Dispensed', paymentStatus: 'Paid', dispensedAt: minutesAgo(170), dispensedAmount: o.totalAmount,
          items: o.items.map(i => ({ ...i, dispensedQty: i.requestedQty, status: 'Dispensed' as OrderItemStatus })) }
      : o));

    this.activity.set([
      { id: newId(), at: minutesAgo(30), module: 'Rx', message: `${rx3.rxNumber} issued for ${rx3.patientName} — sent to Pharmacy` },
      { id: newId(), at: minutesAgo(42), module: 'ER', message: 'ER-0001 Kashif Mehmood → ER-Bay 01' },
      { id: newId(), at: minutesAgo(170), module: 'Pharmacy', message: `${rx2.rxNumber} dispensed to ${rx2.patientName}` }
    ]);
    this.clinic.set({ name: 'SmartCare Clinic', address: '', phone: '' });
  }
}
