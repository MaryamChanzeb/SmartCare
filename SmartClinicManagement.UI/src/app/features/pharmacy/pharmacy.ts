import { Component, computed, inject, signal } from '@angular/core';

import { ClinicalOpsStore, DispenseResult } from '../../core/services/clinical-ops.store';
import { ToastService } from '../../core/services/toast.service';
import { MedicineItem, OrderItemStatus, PharmacyOrder } from '../../core/models/clinical-ops.model';

// Pharmacy: incoming Rx orders (auto-synced with stock), dispensing, inventory.
@Component({
  selector: 'app-pharmacy',
  standalone: false,
  templateUrl: './pharmacy.html',
  styleUrl: './pharmacy.css'
})
export class PharmacyWorkspace {

  readonly store = inject(ClinicalOpsStore);
  private toast = inject(ToastService);

  readonly tab = signal<'orders' | 'inventory'>('orders');

  // Inventory filters
  readonly search = signal('');
  readonly category = signal('All');
  readonly stockFilter = signal<'All' | 'Low' | 'Expiring'>('All');

  readonly categories = computed(() => ['All', ...Array.from(new Set(this.store.inventory().map(m => m.category))).sort()]);

  readonly items = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.category();
    const sf = this.stockFilter();
    const low = new Set(this.store.lowStockItems().map(m => m.id));
    const exp = new Set(this.store.expiringItems().map(m => m.id));
    return this.store.inventory()
      .filter(m => cat === 'All' || m.category === cat)
      .filter(m => sf === 'All' || (sf === 'Low' ? low.has(m.id) : exp.has(m.id)))
      .filter(m => !q || [m.name, m.genericName, m.sku, m.batchNo].some(v => v.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  readonly dispensed = computed(() =>
    this.store.orders().filter(o => o.dispenseStatus === 'Dispensed')
      .sort((a, b) => (b.dispensedAt ?? '').localeCompare(a.dispensedAt ?? '')).slice(0, 8));

  // Order whose dispense was blocked by a shortfall, awaiting a partial-dispense decision.
  readonly blocked = signal<{ orderId: string; shortfalls: DispenseResult['shortfalls'] } | null>(null);

  // Per-medicine custom restock amount
  custom: Record<string, number | null> = {};

  private readonly today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

  // ---------------- Orders ----------------
  canDispenseFully(o: PharmacyOrder): boolean {
    return o.items.every(i => i.status === 'In Stock' || i.status === 'Low Stock');
  }

  itemTone(s: OrderItemStatus): string {
    switch (s) {
      case 'In Stock': case 'Dispensed': return 'ok';
      case 'Low Stock': case 'Partially Dispensed': return 'warn';
      default: return 'bad';
    }
  }

  dispense(o: PharmacyOrder, allowPartial = false): void {
    try {
      const r = this.store.dispense(o.id, allowPartial);
      if (!r.ok) { this.blocked.set({ orderId: o.id, shortfalls: r.shortfalls }); return; }
      this.blocked.set(null);
      const amount = `Rs. ${r.amount.toLocaleString()}`;
      if (r.partial) this.toast.warning(`${o.rxNumber} partially dispensed — ${amount}. Shortfall noted on the order.`);
      else this.toast.success(`${o.rxNumber} dispensed to ${o.patientName} — ${amount} collected.`);
    } catch (e: any) {
      this.toast.error(e?.message ?? 'Could not dispense.');
    }
  }

  cancelPartial(): void { this.blocked.set(null); }

  togglePayment(o: PharmacyOrder): void {
    const next = o.paymentStatus === 'Paid' ? 'Pending' : 'Paid';
    this.store.setPayment(o.id, next);
    this.toast.info(`${o.rxNumber} payment marked ${next}.`);
  }

  // ---------------- Inventory ----------------
  restock(m: MedicineItem, qty: number | null | undefined): void {
    const n = Number(qty);
    try {
      this.store.restock(m.id, n);
      this.custom[m.id] = null;
      this.toast.success(`${m.name} restocked +${Math.floor(n)} (now ${m.stockQty + Math.floor(n)}).`);
    } catch (e: any) {
      this.toast.error(e?.message ?? 'Could not restock.');
    }
  }

  isLow(m: MedicineItem): boolean { return m.stockQty <= m.reorderLevel; }
  isExpired(m: MedicineItem): boolean { return m.expiryDate < this.today; }
  isExpiring(m: MedicineItem): boolean { return !this.isExpired(m) && this.store.expiringItems().some(x => x.id === m.id); }

  resetSample(): void {
    if (!confirm('Reset Rx, ER and Pharmacy to the sample data? Anything entered in these three modules will be cleared.')) return;
    this.store.resetSampleData();
    this.blocked.set(null);
    this.toast.info('Sample data restored.');
  }

  trackById = (_: number, x: { id: string }) => x.id;
  trackByName = (_: number, x: { medicineName: string }) => x.medicineName;
}
