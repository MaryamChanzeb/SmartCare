import { Component, DestroyRef, ElementRef, ViewChild, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';

import { ShellService } from '../shell.service';

@Component({
  selector: 'app-main-layout',
  standalone: false,
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.css'
})
export class MainLayout {

  readonly shell = inject(ShellService);
  private router = inject(Router);

  @ViewChild('content') content?: ElementRef<HTMLElement>;
  @ViewChild('host') host?: ElementRef<HTMLElement>;

  private currentPath = this.pathOf(this.router.url);

  constructor() {
    this.router.events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(e => {
        this.shell.closeSidebar();

        // Only a real page change animates — not query-param updates.
        const next = this.pathOf((e as NavigationEnd).urlAfterRedirects);
        if (next === this.currentPath) return;
        this.currentPath = next;

        this.content?.nativeElement.scrollTo({ top: 0 });
        this.playEnter();
      });
  }

  private playEnter(): void {
    const el = this.host?.nativeElement;
    if (!el || typeof el.animate !== 'function') return;
    // The router's View Transitions already animate the page change.
    if ('startViewTransition' in document) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    el.animate(
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }
    );
  }

  private pathOf(url: string): string {
    return url.split('?')[0].split('#')[0];
  }
}
