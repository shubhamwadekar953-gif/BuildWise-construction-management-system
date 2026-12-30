import { Injectable, NgZone } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';

@Injectable({ providedIn: 'root' })
export class ToastService {
  constructor(private snack: MatSnackBar, private zone: NgZone) {}
  private open(message: string, panelClass: string, duration: number): void { this.zone.run(() => this.snack.open(message, 'Dismiss', { duration, panelClass, horizontalPosition: 'center' })); }
  success(message: string): void { this.open(message, 'toast-ok', 3500); }
  error(message: string): void { this.open(message, 'toast-error', 7000); }
}

@Injectable({ providedIn: 'root' })
export class LoadingService {
  private readonly pending = new BehaviorSubject(0);
  readonly active$ = this.pending.pipe(map((n) => n > 0), distinctUntilChanged());
  start(): void { this.pending.next(this.pending.value + 1); }
  stop(): void { this.pending.next(Math.max(0, this.pending.value - 1)); }
}

export type Theme = 'light' | 'dark';
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly subject = new BehaviorSubject<Theme>((localStorage.getItem('bw.theme') as Theme | null) ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  readonly theme$ = this.subject.asObservable();
  constructor() { this.apply(this.subject.value); }
  get theme(): Theme { return this.subject.value; }
  toggle(): void { const next = this.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('bw.theme', next); this.apply(next); this.subject.next(next); }
  private apply(t: Theme): void { document.documentElement.setAttribute('data-theme', t); }
}

/** Lets detail screens replace the generic last breadcrumb with the record's name. */
@Injectable({ providedIn: 'root' })
export class BreadcrumbService {
  readonly leaf$ = new BehaviorSubject<string | null>(null);
  setLeaf(label: string | null): void { this.leaf$.next(label); }
}
