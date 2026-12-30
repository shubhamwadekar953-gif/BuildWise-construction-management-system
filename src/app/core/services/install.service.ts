import { Injectable, NgZone } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject } from 'rxjs';
import { filter } from 'rxjs/operators';

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>; }

/** Installing BuildWise as an app, telling people about new versions, and noticing a lost connection. */
@Injectable({ providedIn: 'root' })
export class InstallService {
  /** The browser is ready to install; Safari on iPhone never says so and needs the Share menu. */
  readonly canInstall$ = new BehaviorSubject(false);
  readonly online$ = new BehaviorSubject(navigator.onLine);
  readonly installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  readonly platform: 'ios' | 'android' | 'desktop' = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'desktop';
  private prompt: InstallPrompt | null = null;

  constructor(private updates: SwUpdate, private snack: MatSnackBar, private zone: NgZone) {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.prompt = e as InstallPrompt; this.zone.run(() => this.canInstall$.next(true)); });
    window.addEventListener('appinstalled', () => { this.prompt = null; this.zone.run(() => this.canInstall$.next(false)); });
    for (const type of ['online', 'offline']) window.addEventListener(type, () => this.zone.run(() => this.online$.next(type === 'online')));
    if (!this.updates.isEnabled) return;
    this.updates.versionUpdates.pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY')).subscribe(() =>
      this.snack.open('A new version of BuildWise is ready.', 'Reload', { horizontalPosition: 'center' }).onAction().subscribe(() => window.location.reload()));
    // An installed app can stay open for days, so look again whenever it comes back to the front.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) void this.updates.checkForUpdate().catch(() => undefined); });
  }

  async install(): Promise<boolean> {
    if (!this.prompt) return false;
    await this.prompt.prompt();
    const { outcome } = await this.prompt.userChoice;
    this.prompt = null; this.canInstall$.next(false);
    return outcome === 'accepted';
  }
}
