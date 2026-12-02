import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy } from '@angular/core';

// Makes every Bootstrap table phone-friendly without touching templates.
//
// On phones (see `.table` rules in styles.css) each row is shown as a card
// and each cell as "Label: value". This directive supplies the labels: it
// copies each column's <th> text onto the matching <td> as `data-label`,
// and keeps doing so as rows are added, filtered or re-rendered.
//
// Opt out per table with class="table-no-stack".
@Directive({
  selector: 'table.table',
  standalone: false
})
export class ResponsiveTableDirective implements AfterViewInit, OnDestroy {

  private observer?: MutationObserver;
  private queued = false;

  constructor(private el: ElementRef<HTMLTableElement>, private zone: NgZone) { }

  ngAfterViewInit(): void {
    // Outside Angular: relabelling must not trigger change detection.
    this.zone.runOutsideAngular(() => {
      this.label();
      this.observer = new MutationObserver(() => this.schedule());
      this.observer.observe(this.el.nativeElement, { childList: true, subtree: true, characterData: true });
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  private schedule(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.label();
    });
  }

  private label(): void {
    const table = this.el.nativeElement;
    const headers = Array.from(table.querySelectorAll('thead th')).map(th => (th.textContent || '').trim());
    if (!headers.length) return;

    table.querySelectorAll('tbody tr').forEach(tr => {
      let col = 0;
      Array.from(tr.children).forEach(cell => {
        const label = headers[col] ?? '';
        if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
        col += Number((cell as HTMLTableCellElement).colSpan || 1);
      });
    });
  }
}
