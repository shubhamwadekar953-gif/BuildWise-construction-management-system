import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { DashboardKind } from '../core/models';
import { AuthService } from '../core/services/auth.service';
import { InstallService } from '../core/services/install.service';
import { ToastService } from '../core/services/ui.services';
import { PhotoUploadDialog } from '../shared/components/gallery.components';

interface Tab { label: string; icon: string; link: string; permission?: string; }
const TAB: Record<string, Tab> = {
  projects: { label: 'Projects', icon: 'apartment', link: '/projects', permission: 'projects:read' }, tasks: { label: 'Tasks', icon: 'task_alt', link: '/tasks', permission: 'tasks:read' },
  approvals: { label: 'Approvals', icon: 'fact_check', link: '/approvals' }, invoices: { label: 'Invoices', icon: 'request_quote', link: '/invoices', permission: 'invoices:read' }, gallery: { label: 'Photos', icon: 'photo_library', link: '/gallery', permission: 'projects:read' },
};
/** The two screens each role opens most, next to the dashboard. */
const TABS: Record<DashboardKind, [string, string]> = { admin: ['projects', 'approvals'], project_manager: ['projects', 'approvals'], site_engineer: ['projects', 'tasks'], accountant: ['invoices', 'approvals'], client: ['projects', 'gallery'] };

interface Action { label: string; hint: string; icon: string; link?: string; permission?: string; }
/** Short jobs that people do standing on the site. */
const ACTIONS: Action[] = [
  { label: 'Take site photos', hint: 'Camera or photo library', icon: 'photo_camera' },
  { label: 'Write daily report', hint: 'Work done, weather, delays', icon: 'summarize', link: '/daily-reports/new', permission: 'daily-reports:create' },
  { label: 'Check in or out', hint: 'Your own attendance, with location', icon: 'my_location', link: '/attendance/clock', permission: 'attendance:read' },
  { label: 'Mark attendance', hint: 'The whole crew of a site', icon: 'how_to_reg', link: '/attendance/muster', permission: 'attendance:create' },
  { label: 'Report a safety issue', hint: 'Hazard, near miss or incident', icon: 'health_and_safety', link: '/safety/new', permission: 'safety:create' },
  { label: 'Issue material', hint: 'Stock used or moved', icon: 'inventory_2', link: '/stock-movements/new', permission: 'inventory:create' },
  { label: 'Add an expense', hint: 'Bill or petty cash', icon: 'receipt', link: '/expenses/new', permission: 'expenses:create' },
  { label: 'Raise a complaint', hint: 'We tell the project manager', icon: 'report', link: '/complaints/new', permission: 'complaints:create' },
];
export function quickActions(auth: AuthService): Action[] {
  const photos = !auth.isClient && ['projects:update', 'daily-reports:create', 'documents:create'].some((x) => auth.can(x));
  return ACTIONS.filter((a) => (a.link ? auth.can(a.permission) && (a.link !== '/complaints/new' || auth.isClient) : photos)).slice(0, 6);
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="grab" aria-hidden="true"></div><h2>Quick actions</h2><ul><li *ngFor="let a of actions"><button (click)="ref.close(a)"><app-icon [name]="a.icon" [size]="24"></app-icon><span><b>{{ a.label }}</b><small>{{ a.hint }}</small></span></button></li></ul><button class="btn close" mat-dialog-close>Close</button>`,
  styles: [`:host{display:block;padding:8px 12px calc(12px + env(safe-area-inset-bottom))}.grab{width:38px;height:4px;border-radius:2px;background:var(--line-strong);margin:0 auto 10px}h2{padding:0 6px 6px;font-size:16px}li button{display:flex;gap:14px;align-items:center;width:100%;min-height:56px;border:0;border-bottom:1px solid var(--line);background:none;text-align:left;padding:8px 6px;color:var(--ink);cursor:pointer}li:last-child button{border:0}li button:active{background:var(--hover)}app-icon{width:40px;height:40px;border-radius:6px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;flex:none}b{font-weight:500;display:block}small{color:var(--ink-3)}.close{width:100%;min-height:44px;margin-top:8px}`],
})
export class QuickActionsSheet { readonly actions = quickActions(this.auth); constructor(private auth: AuthService, public ref: MatDialogRef<QuickActionsSheet, Action>) {} }

/** Thumb-reach navigation of the mobile app; the complete menu stays behind "More". */
@Component({
  selector: 'app-tab-bar', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<nav aria-label="App"><a routerLink="/dashboard" routerLinkActive="on"><app-icon name="space_dashboard" [size]="23"></app-icon>Home</a><a *ngIf="tabs[0] as t" [routerLink]="t.link" routerLinkActive="on"><app-icon [name]="t.icon" [size]="23"></app-icon>{{ t.label }}</a>
    <button *ngIf="hasActions" class="add" (click)="add()" aria-label="Quick actions" aria-haspopup="dialog"><app-icon name="add" [size]="27"></app-icon></button>
    <a *ngIf="tabs[1] as t" [routerLink]="t.link" routerLinkActive="on"><app-icon [name]="t.icon" [size]="23"></app-icon>{{ t.label }}</a><button (click)="more.emit()"><app-icon name="menu" [size]="23"></app-icon>More</button></nav>`,
  styles: [`:host{display:none}@media(max-width:760px){:host{display:block;position:fixed;inset:auto 0 0;z-index:30;background:var(--surface);border-top:1px solid var(--line-strong);padding-bottom:env(safe-area-inset-bottom)}}nav{display:flex;height:58px;align-items:stretch}nav>*{flex:1 1 0;min-width:0;display:grid;place-content:center;justify-items:center;gap:2px;border:0;background:none;padding:0;font-size:11px;line-height:1.2;color:var(--ink-2);cursor:pointer}nav>*:hover{text-decoration:none}nav .on{color:var(--brand);font-weight:600}nav .add{color:var(--on-brand)}.add app-icon{width:46px;height:46px;border-radius:8px;background:var(--brand);display:grid;place-items:center}@media print{:host{display:none!important}}`],
})
export class TabBarComponent implements OnInit, OnDestroy {
  @Output() more = new EventEmitter<void>(); tabs: Tab[] = []; hasActions = false; private readonly destroy$ = new Subject<void>();
  constructor(private auth: AuthService, private dialog: MatDialog, private router: Router, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.auth.user$.pipe(takeUntil(this.destroy$)).subscribe((u) => {
      this.tabs = u ? (TABS[u.role.dashboard] ?? TABS.site_engineer).map((k) => TAB[k]!).filter((t) => this.auth.can(t.permission)) : [];
      this.hasActions = !!u && quickActions(this.auth).length > 0; this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  add(): void {
    this.dialog.open<QuickActionsSheet, void, Action>(QuickActionsSheet, { position: { bottom: '0' }, width: '100vw', maxWidth: '100vw', panelClass: 'sheet-panel', autoFocus: 'first-heading' }).afterClosed().subscribe((a) => {
      if (!a) return;
      if (a.link) { void this.router.navigateByUrl(a.link); return; }
      this.dialog.open(PhotoUploadDialog, { data: {}, width: '520px', maxWidth: '94vw' }).afterClosed().subscribe((ok) => { if (ok) this.toast.success('Photos added'); });
    });
  }
}

/** Says plainly that the screen may be out of date, instead of failing one request after another. */
@Component({
  selector: 'app-connection', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p *ngIf="(install.online$ | async) === false" role="status"><app-icon name="cloud_off" [size]="18"></app-icon>{{ auth.user ? 'No connection. What you see may be out of date, and changes cannot be saved until it returns.' : 'No connection. BuildWise opens as soon as it returns.' }}</p>`,
  styles: ['p{position:fixed;left:0;right:0;top:0;z-index:80;display:flex;gap:8px;align-items:center;justify-content:center;padding:calc(7px + env(safe-area-inset-top)) 14px 7px;background:#7a4b00;color:#fff;font-size:13px}'],
})
export class ConnectionComponent {
  constructor(public install: InstallService, public auth: AuthService) {
    // Opened without a connection, the app cannot restore the session; try again as soon as it is back.
    let wasOffline = !navigator.onLine;
    install.online$.subscribe((on) => { if (on && wasOffline && !auth.user) window.location.reload(); wasOffline = !on; });
  }
}

/** How to put BuildWise on a phone or computer. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Mobile app" description="Install BuildWise on a phone, tablet or computer. It opens full screen from its own icon and uses the same account and data as the website."></app-page-header>
    <section *ngIf="install.installed" class="card note"><app-icon name="check_circle" [size]="22"></app-icon><p>You are using the installed app.</p></section>
    <section *ngIf="!install.installed && (install.canInstall$ | async)" class="card note"><img src="assets/icons/icon-192.png" alt="" width="48" height="48"><p class="grow"><b>Ready to install on this device</b><br><span class="muted">Takes a few seconds and very little space.</span></p><button class="btn primary" (click)="go()">Install BuildWise</button></section>
    <div class="ways"><section *ngFor="let w of ways" class="card" [class.mine]="w.key === install.platform"><h2><app-icon [name]="w.icon"></app-icon>{{ w.title }}</h2><ol><li *ngFor="let s of w.steps">{{ s }}</li></ol></section></div>
    <section class="card about"><h2>Good to know</h2><ul><li>Photos can come straight from the camera. Location data is removed when they are saved.</li><li>Checking in asks for your location once, at that moment only.</li><li>Records need a connection. Without one the app opens and tells you so, but it does not keep company data on the phone.</li><li>New versions arrive by themselves. The app asks you to reload when one is ready.</li></ul></section></div>`,
  styles: [`.note{display:flex;gap:14px;align-items:center;padding:14px 18px;flex-wrap:wrap}.note app-icon{color:var(--good)}.note img{border-radius:8px}.grow{flex:1 1 200px}.ways{display:grid;gap:var(--gap);grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr))}.ways section,.about{padding:16px 18px}.mine{border-color:var(--brand)}h2{display:flex;gap:8px;align-items:center;font-size:15px;margin-bottom:8px}ol{list-style:decimal;padding-left:20px;display:grid;gap:6px}ul{list-style:disc;padding-left:20px;display:grid;gap:6px}`],
})
export class InstallPage {
  readonly ways = [
    { key: 'android', icon: 'android', title: 'Android', steps: ['Open this website in Chrome.', 'Tap the menu with three dots.', 'Tap “Install app” or “Add to Home screen”.'] },
    { key: 'ios', icon: 'phone_iphone', title: 'iPhone and iPad', steps: ['Open this website in Safari.', 'Tap the Share button.', 'Tap “Add to Home Screen”, then “Add”.'] },
    { key: 'desktop', icon: 'computer', title: 'Windows and Mac', steps: ['Open this website in Chrome or Edge.', 'Click the install icon at the right of the address bar.', 'Click “Install”.'] },
  ];
  constructor(public install: InstallService, private toast: ToastService) {}
  go(): void { void this.install.install().then((ok) => { if (ok) this.toast.success('BuildWise is installed'); }); }
}
