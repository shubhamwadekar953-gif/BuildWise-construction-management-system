import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, HostListener, OnDestroy, OnInit, Output, ViewChild } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, NavigationStart, Router } from '@angular/router';
import { combineLatest, of, Subject } from 'rxjs';
import { catchError, debounceTime, filter, map, startWith, switchMap, takeUntil } from 'rxjs/operators';
import { AppNotification, Rec } from '../core/models';
import { ApiService } from '../core/services/api.service';
import { AuthService } from '../core/services/auth.service';
import { SocketService } from '../core/services/socket.service';
import { BreadcrumbService, LoadingService, ThemeService } from '../core/services/ui.services';
import { NAV, NavGroup } from './nav';
import { NOTIFICATION_ICONS } from './notification-icons';

@Component({
  selector: 'app-sidebar', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="brand" routerLink="/dashboard" (click)="navigated.emit()"><img src="assets/logo.svg" alt="" width="30" height="30"><span>BuildWise<small class="truncate">{{ company }}</small></span></a>
    <nav aria-label="Main"><section *ngFor="let g of groups"><button *ngIf="g.label" class="group" (click)="toggle(g)" [attr.aria-expanded]="isOpen(g)">{{ g.label }}<app-icon [name]="isOpen(g) ? 'expand_less' : 'expand_more'" [size]="16"></app-icon></button>
      <ul *ngIf="isOpen(g)"><li *ngFor="let i of g.items"><a [routerLink]="i.link" routerLinkActive="active" (click)="navigated.emit()"><app-icon [name]="i.icon" [size]="19"></app-icon>{{ i.label }}</a></li></ul></section></nav><a class="foot" routerLink="/install" (click)="navigated.emit()">Get the mobile app</a><a class="foot" routerLink="/credits" (click)="navigated.emit()">Photo credits</a>`,
  styles: [`:host{display:flex;flex-direction:column;height:100%;background:var(--nav-bg);color:var(--nav-ink)}.brand{display:flex;align-items:center;gap:11px;padding:0 16px;height:56px;color:#fff;font-weight:600;font-size:16px;line-height:1.2;flex:none;border-bottom:1px solid var(--nav-line)}.brand span{min-width:0}.brand small{display:block;font-weight:400;font-size:11.5px;color:var(--nav-muted)}.foot{padding:9px 20px;font-size:12px;color:var(--nav-muted);border-top:1px solid var(--nav-line)}.brand:hover{text-decoration:none}nav{flex:1;overflow-y:auto;padding:8px 10px 20px;scrollbar-width:thin;scrollbar-color:var(--nav-active) transparent}
    .group{display:flex;justify-content:space-between;align-items:center;width:100%;border:0;background:none;color:var(--nav-muted);font-size:12px;font-weight:500;padding:12px 10px 4px;cursor:pointer}.group:hover{color:var(--nav-ink)}li a{display:flex;align-items:center;gap:11px;padding:6px 10px;border-radius:4px;font-size:13px;color:var(--nav-ink);position:relative}li a:hover{background:var(--nav-active);text-decoration:none}li a.active{background:var(--nav-active);color:#fff;font-weight:500}li a.active::before{content:'';position:absolute;left:-10px;top:7px;bottom:7px;width:3px;background:var(--signal)}:focus-visible{outline-color:#8fc1f0}`],
})
export class SidebarComponent implements OnInit, OnDestroy {
  @Output() navigated = new EventEmitter<void>();
  groups: NavGroup[] = []; company = '';
  private closed = new Set<string>(JSON.parse(localStorage.getItem('bw.nav') ?? '[]'));
  private readonly destroy$ = new Subject<void>();
  constructor(private auth: AuthService, private router: Router, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    this.auth.user$.pipe(takeUntil(this.destroy$)).subscribe((u) => {
      this.company = u?.company.name ?? '';
      this.groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => this.auth.can(i.permission) && (!i.superAdmin || !!u?.isSuperAdmin) && !(i.staffOnly && this.auth.isClient)) })).filter((g) => g.items.length);
      this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  isOpen(g: NavGroup): boolean { return !g.label || !this.closed.has(g.label) || g.items.some((i) => this.router.url.startsWith(i.link)); }
  toggle(g: NavGroup): void { if (this.closed.has(g.label)) this.closed.delete(g.label); else this.closed.add(g.label); localStorage.setItem('bw.nav', JSON.stringify([...this.closed])); }
}

interface Crumb { label: string; link: string; }
@Component({ selector: 'app-breadcrumbs', changeDetection: ChangeDetectionStrategy.OnPush, template: `<nav aria-label="Breadcrumb"><ol><li *ngFor="let c of crumbs; let last = last"><a *ngIf="!last; else cur" [routerLink]="c.link">{{ c.label }}</a><ng-template #cur><span aria-current="page" class="truncate">{{ c.label }}</span></ng-template><app-icon *ngIf="!last" name="chevron_right" [size]="16"></app-icon></li></ol></nav>`, styles: ['ol{display:flex;align-items:center;gap:4px;min-width:0}li{display:flex;align-items:center;gap:4px;color:var(--ink-2);min-width:0;white-space:nowrap}a{color:var(--ink-2)}'] })
export class BreadcrumbsComponent implements OnInit, OnDestroy {
  crumbs: Crumb[] = []; private readonly destroy$ = new Subject<void>();
  constructor(private router: Router, private service: BreadcrumbService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void {
    const url$ = this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => undefined), startWith(undefined));
    this.router.events.pipe(filter((e) => e instanceof NavigationStart), takeUntil(this.destroy$)).subscribe(() => this.service.setLeaf(null));
    combineLatest([url$, this.service.leaf$]).pipe(takeUntil(this.destroy$)).subscribe(([, leaf]) => {
      const crumbs: Crumb[] = []; let link = ''; let s: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
      while (s) { link += s.url.map((u) => `/${u.path}`).join(''); const label = s.data['crumb']; if (label && crumbs[crumbs.length - 1]?.label !== label) crumbs.push({ label, link }); s = s.firstChild; }
      if (leaf && crumbs.length > 1) crumbs[crumbs.length - 1]!.label = leaf;
      this.crumbs = crumbs; this.cdr.markForCheck();
    });
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
}

@Component({
  selector: 'app-global-search', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="box" role="search"><app-icon name="search" [size]="18"></app-icon><input #box type="search" class="control" placeholder="Search records" aria-label="Search all records (press /)" (input)="term$.next(box.value)" (focus)="open = true" (keydown.escape)="close()" (keydown.arrowdown)="focusFirst($event)"><kbd>/</kbd></div>
    <div *ngIf="open && results" class="panel"><a *ngFor="let r of results" [routerLink]="['/', r.resource, r.id]" (click)="close()"><span class="truncate">{{ r.label }}</span><span class="small muted">{{ r.type }}</span></a><p *ngIf="!results.length" class="muted">No records match “{{ box.value }}”.</p></div>`,
  styles: [':host{position:relative;width:min(300px,100%)}.box{position:relative}app-icon{position:absolute;left:10px;top:10px;color:var(--ink-3)}input{padding-left:34px;background:var(--bg)}kbd{position:absolute;right:10px;top:9px;font:500 12px inherit;color:var(--ink-3);border:1px solid var(--line-strong);border-radius:3px;padding:0 5px}input:focus~kbd{display:none}@media(max-width:640px),(hover:none){kbd{display:none}}.panel{position:absolute;top:44px;left:0;width:min(420px,86vw);background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);max-height:60vh;overflow:auto;z-index:30;padding:6px}.panel a{display:flex;justify-content:space-between;gap:14px;padding:8px 10px;border-radius:5px;color:var(--ink)}.panel a:hover,.panel a:focus{background:var(--hover);text-decoration:none}.panel p{padding:10px}'],
})
export class GlobalSearchComponent implements OnInit, OnDestroy {
  @ViewChild('box') box!: ElementRef<HTMLInputElement>; results: Rec[] | null = null; open = false; readonly term$ = new Subject<string>(); private readonly destroy$ = new Subject<void>();
  constructor(private api: ApiService, private cdr: ChangeDetectorRef, private el: ElementRef<HTMLElement>) {}
  ngOnInit(): void { this.term$.pipe(debounceTime(250), map((t) => t.trim()), switchMap((q) => (q.length < 2 ? of(null) : this.api.get<Rec[]>('search', { q }).pipe(catchError(() => of(null))))), takeUntil(this.destroy$)).subscribe((r) => { this.results = r; this.open = true; this.cdr.markForCheck(); }); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  @HostListener('document:keydown', ['$event']) shortcut(e: KeyboardEvent): void { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); this.box.nativeElement.focus(); } }
  @HostListener('document:click', ['$event']) outside(e: Event): void { if (this.open && !this.el.nativeElement.contains(e.target as Node)) { this.open = false; this.cdr.markForCheck(); } }
  close(): void { this.open = false; this.results = null; this.box.nativeElement.value = ''; }
  focusFirst(e: Event): void { e.preventDefault(); this.el.nativeElement.querySelector<HTMLElement>('.panel a')?.focus(); }
}


@Component({
  selector: 'app-notification-menu', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button class="icon-btn" [matMenuTriggerFor]="menu" (menuOpened)="load()" [attr.aria-label]="'Notifications, ' + unread + ' unread'"><app-icon name="notifications"></app-icon><span *ngIf="unread" class="dot num">{{ unread > 99 ? '99+' : unread }}</span></button>
    <mat-menu #menu="matMenu" xPosition="before" class="wide-menu"><div class="head" (click)="$event.stopPropagation()"><h2>Notifications</h2><button *ngIf="unread" class="btn quiet sm" (click)="readAll()">Mark all as read</button></div>
      <button mat-menu-item *ngFor="let n of items" class="item" [class.unread]="!n.readAt" (click)="openItem(n)"><span class="line"><app-icon [name]="icons[n.kind]" [size]="18"></app-icon><span><b>{{ n.title }}</b><small>{{ n.createdAt | ago }}</small></span></span></button>
      <p *ngIf="!items.length" class="none">You are all caught up.</p><button mat-menu-item routerLink="/notifications">See all notifications</button></mat-menu>`,
  styles: ['.dot{position:absolute;top:2px;right:0;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:var(--bad);color:var(--surface);font-size:11px;font-weight:600;line-height:17px;text-align:center}.head{display:flex;justify-content:space-between;align-items:center;padding:8px 16px;gap:20px}.item{height:auto!important;white-space:normal!important;line-height:1.35!important;padding:9px 16px!important}.line{display:flex;gap:10px;align-items:flex-start}.line b{font-weight:400;display:block}.unread b{font-weight:600}small{color:var(--ink-3)}.none{padding:12px 16px;color:var(--ink-2)}'],
})
export class NotificationMenuComponent implements OnInit, OnDestroy {
  items: AppNotification[] = []; unread = 0; readonly icons = NOTIFICATION_ICONS; private readonly destroy$ = new Subject<void>();
  constructor(private api: ApiService, private socket: SocketService, private router: Router, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); this.socket.notifications$.pipe(debounceTime(200), takeUntil(this.destroy$)).subscribe(() => this.load()); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  load(): void { this.api.get('notifications', { pageSize: 6 }).subscribe((r) => { this.items = r.items; this.unread = r.unread; this.cdr.markForCheck(); }); }
  openItem(n: AppNotification): void { if (!n.readAt) this.api.post(`notifications/${n._id}/read`).subscribe(() => this.load()); if (n.link) void this.router.navigateByUrl(n.link); }
  readAll(): void { this.api.post('notifications/read-all').subscribe(() => this.load()); }
}

@Component({
  selector: 'app-topbar', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button class="icon-btn menu" (click)="menu.emit()" aria-label="Open navigation"><app-icon name="menu"></app-icon></button><app-breadcrumbs></app-breadcrumbs><app-global-search></app-global-search>
    <button class="icon-btn" (click)="theme.toggle()" [attr.aria-label]="(theme.theme$ | async) === 'dark' ? 'Use light theme' : 'Use dark theme'"><app-icon [name]="(theme.theme$ | async) === 'dark' ? 'light_mode' : 'dark_mode'"></app-icon></button><app-notification-menu></app-notification-menu>
    <ng-container *ngIf="auth.user$ | async as u"><button class="user" [matMenuTriggerFor]="account"><app-avatar [name]="u.name"></app-avatar><span class="who"><b>{{ u.name }}</b><small>{{ u.role.name }}</small></span></button>
      <mat-menu #account="matMenu" xPosition="before"><button *ngIf="auth.companyOverride" mat-menu-item (click)="auth.switchCompany(null)">Leave {{ u.company.name }}</button><button mat-menu-item routerLink="/profile">My profile</button><button mat-menu-item routerLink="/install">Mobile app</button><button mat-menu-item (click)="logout()">Sign out</button></mat-menu></ng-container>`,
  styles: [`:host{display:flex;align-items:center;gap:8px;height:56px;padding:0 20px;background:var(--surface);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}app-breadcrumbs{flex:1;min-width:0;overflow:hidden}.user{display:flex;align-items:center;gap:9px;border:0;background:none;cursor:pointer;padding:4px 6px;border-radius:var(--radius);text-align:left}.user:hover{background:var(--hover)}.who{line-height:1.25}.who b{font-weight:500;display:block;font-size:13.5px}.who small{color:var(--ink-3)}.menu{display:none}@media(max-width:1000px){.menu{display:inline-grid}.who{display:none}}@media(max-width:760px){.menu{display:none}:host{height:calc(56px + env(safe-area-inset-top));padding-top:env(safe-area-inset-top)}}@media(max-width:640px){:host{padding-left:12px;padding-right:12px}app-breadcrumbs{display:none}app-global-search{flex:1}}`],
})
export class TopbarComponent {
  @Output() menu = new EventEmitter<void>();
  constructor(public auth: AuthService, public theme: ThemeService, private router: Router) {}
  logout(): void { this.auth.logout().subscribe(() => void this.router.navigate(['/auth/login'])); }
}

@Component({
  selector: 'app-shell', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="skip" href="#main" (click)="skip($event, main)">Skip to content</a><div *ngIf="open && narrow" class="scrim" (click)="open = false"></div><app-sidebar [class.open]="open" [attr.inert]="narrow && !open ? '' : null" (navigated)="open = false"></app-sidebar>
    <div class="body"><mat-progress-bar *ngIf="loading.active$ | async" class="bar" mode="indeterminate"></mat-progress-bar><app-topbar (menu)="open = true"></app-topbar><main #main id="main" tabindex="-1"><router-outlet></router-outlet></main></div><app-tab-bar (more)="open = true"></app-tab-bar>`,
  styles: [`:host{display:block}app-sidebar{position:fixed;inset:0 auto 0 0;width:228px;z-index:40}.body{margin-left:228px;min-width:0}main{padding:18px 20px 32px;max-width:1600px;margin:0 auto;outline:none}.bar{position:fixed;top:0;left:0;right:0;height:3px;z-index:60}.scrim{position:fixed;inset:0;background:rgba(8,14,20,.5);z-index:39}.skip{position:fixed;top:-60px;left:12px;background:var(--surface);padding:8px 14px;z-index:70;border-radius:var(--radius)}.skip:focus{top:10px}
    @media(max-width:1000px){app-sidebar{transform:translateX(-100%);transition:transform .18s}app-sidebar.open{transform:none}.body{margin-left:0}main{padding:14px 12px 28px}}@media(max-width:760px){main{padding-bottom:calc(28px + var(--tabbar))}}@media print{.body{margin:0}}`],
})
export class ShellComponent implements OnInit, OnDestroy {
  open = false; narrow = false; private readonly destroy$ = new Subject<void>();
  constructor(public loading: LoadingService, private bp: BreakpointObserver, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.bp.observe('(max-width: 1000px)').pipe(takeUntil(this.destroy$)).subscribe((r) => { this.narrow = r.matches; this.cdr.markForCheck(); }); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  @HostListener('document:keydown.escape') esc(): void { this.open = false; }
  skip(e: Event, main: HTMLElement): void { e.preventDefault(); main.focus(); }
}
