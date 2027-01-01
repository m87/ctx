import { computed, inject, Injectable, signal } from '@angular/core';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';

@Injectable({ providedIn: 'root' })
export class SidebarStore {
  private readonly _collapsed = signal<boolean>(false);
  private readonly _mobileOpen = signal<boolean>(false);

  readonly collapsed = this._collapsed.asReadonly();
  readonly mobileOpen = this._mobileOpen.asReadonly();

  private readonly viewport = toSignal(
    inject(BreakpointObserver).observe('(max-width: 63.999rem)'),
    { requireSync: true },
  );
  readonly compact = computed(() =>
    this.viewport().matches ? !this.mobileOpen() : this.collapsed(),
  );
  readonly overlay = computed(() => this.viewport().matches && this.mobileOpen());

  toggleNavigation(): void {
    if (this.viewport().matches) this.toggleMobile();
    else this.toggle();
  }

  toggle(): void {
    this._collapsed.update((collapsed) => !collapsed);
  }

  collapse(): void {
    this._collapsed.set(true);
  }

  expand(): void {
    this._collapsed.set(false);
  }

  toggleMobile(): void {
    this._mobileOpen.update((open) => !open);
  }

  openMobile(): void {
    this._mobileOpen.set(true);
  }

  closeMobile(): void {
    this._mobileOpen.set(false);
  }
}
