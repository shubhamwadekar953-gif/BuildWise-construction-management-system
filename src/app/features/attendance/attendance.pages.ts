import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { of } from 'rxjs';
import { finalize, map, switchMap } from 'rxjs/operators';
import { ApiError, LookupOption, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/ui.services';
import { today } from '../../shared/resource-config';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack"><app-page-header title="Muster sheet" description="Mark everyone at a site for one day. Saving again updates the same entries."></app-page-header>
    <section class="card"><div class="filters"><div class="field"><label for="ms">Site</label><app-ref-select inputId="ms" resource="sites" [clearable]="false" [(ngModel)]="site" (ngModelChange)="load()"></app-ref-select></div><div class="field"><label for="md">Date</label><input id="md" type="date" class="control" [max]="max" [(ngModel)]="date" (ngModelChange)="load()"></div><div class="grow"></div><span *ngIf="people?.length" class="muted num">{{ count('present') }} present · {{ count('half_day') }} half day · {{ count('absent') + count('leave') }} away · {{ count(null) }} not marked</span></div>
      <app-empty *ngIf="!site" icon="checklist" title="Choose a site" text="Workers assigned to the site and employees on its project will be listed."></app-empty><app-skeleton *ngIf="site && !people"></app-skeleton><app-empty *ngIf="people && !people.length" icon="engineering" title="Nobody is assigned to this site" text="Assign workers under Labour first."></app-empty>
      <ng-container *ngIf="people?.length"><div class="table-wrap"><table class="table muster"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Overtime hours</th><th class="right">Wage today</th></tr></thead><tbody><tr *ngFor="let p of people"><td class="strong">{{ p.name }}<div class="small muted">{{ p.code }}</div></td><td>{{ p.role | humanize }}</td>
        <td><span *ngIf="p.elsewhere; else mark" class="muted">Marked at another site</span><ng-template #mark><div class="seg" role="radiogroup" [attr.aria-label]="'Status of ' + p.name"><button *ngFor="let s of statuses" type="button" role="radio" [attr.aria-checked]="p.status === s" [class.on]="p.status === s" [ngClass]="s" [disabled]="!canEdit" (click)="p.status = s; dirty = true">{{ s | humanize }}</button></div></ng-template></td>
        <td><input type="number" min="0" max="16" step="0.5" class="control ot num" [(ngModel)]="p.overtimeHours" (ngModelChange)="dirty = true" [disabled]="!canEdit || p.elsewhere || (p.status !== 'present' && p.status !== 'half_day')" [attr.aria-label]="'Overtime hours of ' + p.name"></td><td class="right">{{ p.dailyWage ? (wage(p) | money) : '–' }}</td></tr></tbody></table></div>
        <footer *ngIf="canEdit"><button class="btn" (click)="allPresent()">Mark the rest present</button><button class="btn primary" [disabled]="!dirty || busy" (click)="save()">{{ busy ? 'Saving…' : 'Save attendance' }}</button></footer></ng-container></section></div>`,
  styles: ['.filters{display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap;padding:16px 20px;border-bottom:1px solid var(--line)}.filters app-ref-select{display:block;width:min(290px,calc(100vw - 72px))}.grow{flex:1}.seg{display:inline-flex;border:1px solid var(--line-strong);border-radius:var(--radius);overflow:hidden}.seg button{width:auto;border:0;border-right:1px solid var(--line);background:none;padding:5px 11px;font-size:13px;cursor:pointer;white-space:nowrap}.seg button:last-child{border:0}.seg .on{background:var(--good-soft);color:var(--good);font-weight:600}.seg .on.absent{background:var(--bad-soft);color:var(--bad)}.seg .on.half_day,.seg .on.leave{background:var(--warn-soft);color:var(--warn)}.ot{width:84px;min-height:32px}footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;padding:14px 20px;border-top:1px solid var(--line)}.small.muted{white-space:nowrap}@media(max-width:760px){.muster thead{display:none}.muster,.muster tbody{display:block}.muster tr{display:grid;grid-template-columns:1fr auto;gap:4px 12px;padding:12px 16px;border-bottom:1px solid var(--line)}.muster td{border:0;padding:0;align-self:center}.muster td:nth-child(3){grid-column:1/-1;grid-row:2;margin:6px 0}.seg{display:flex}.seg button{flex:1;min-height:42px;padding:5px 4px}.muster td:nth-child(4)::before{content:"Overtime hours ";font-size:13px;color:var(--ink-2)}footer{position:sticky;bottom:var(--tabbar);background:var(--surface)}}'],
})
export class MusterPage implements OnInit {
  site: string | null = null; readonly max = today(); date = today(); people: Rec[] | null = null; dirty = false; busy = false; readonly statuses = ['present', 'half_day', 'absent', 'leave']; readonly canEdit = this.auth.can('attendance:create');
  constructor(private api: ApiService, private auth: AuthService, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  /** Opens on the site that was marked last, otherwise on the first active one. */
  ngOnInit(): void {
    this.api.list('attendance', { sort: '-updatedAt', pageSize: 1 }).pipe(
      switchMap((p) => (p.items[0]?.site ? of(p.items[0].site._id as string) : this.api.get<LookupOption[]>('lookups/sites', { status: 'active' }).pipe(map((s) => s[0]?._id)))),
    ).subscribe((id) => { if (!this.site && id) { this.site = id; this.load(); } });
  }
  load(): void { if (!this.site || !this.date) return; this.people = null; this.dirty = false; this.api.get('attendance/muster', { site: this.site, date: this.date }).subscribe((r) => { this.people = r.people; this.cdr.markForCheck(); }); }
  count = (s: string | null): number => this.people?.filter((p) => p.status === s && !p.elsewhere).length ?? 0;
  /** Same rule as the server: eight-hour day, overtime at 1.5 times. */
  wage(p: Rec): number { const base = p.status === 'present' ? 1 : p.status === 'half_day' ? 0.5 : 0; return base ? Math.round((p.dailyWage * base + (p.dailyWage / 8) * 1.5 * (p.overtimeHours || 0)) * 100) / 100 : 0; }
  allPresent(): void { for (const p of this.people ?? []) if (!p.status && !p.elsewhere) { p.status = 'present'; this.dirty = true; } }
  save(): void {
    const entries = this.people!.filter((p) => p.status && !p.elsewhere).map((p) => ({ [p.type]: p.id, status: p.status, overtimeHours: ['present', 'half_day'].includes(p.status) ? +p.overtimeHours || 0 : 0 }));
    if (!entries.length) return;
    this.busy = true;
    this.api.post('attendance/muster', { site: this.site, date: this.date, entries }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({ next: (r) => { this.toast.success(`Attendance saved for ${r.saved} people`); this.dirty = false; }, error: (e: ApiError) => e.status === 422 && this.toast.error(e.errors[0]?.message ?? e.message) });
  }
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="stack narrow"><app-page-header title="My check-in" description="Your location is recorded once, at the moment you check in or out."></app-page-header><section class="card card-body stack"><app-skeleton *ngIf="!state" [rows]="3"></app-skeleton>
    <ng-container *ngIf="state as s"><app-empty *ngIf="!s.linked; else ready" icon="link_off" title="Your login is not linked to an employee record" text="Ask an administrator to select your login on your employee record."></app-empty>
      <ng-template #ready><ng-container *ngIf="s.today?.checkIn; else first"><dl><dt>Site</dt><dd>{{ s.today.site | refLabel }}</dd><dt>Checked in</dt><dd class="num">{{ s.today.checkIn | day: true }}</dd><dt>Checked out</dt><dd class="num">{{ (s.today.checkOut | day: true) || 'Not yet' }}</dd></dl><p *ngIf="s.today.withinGeofence === false" class="tone-warn">You checked in {{ s.today.distanceM }} m from the site, outside its check-in area.</p><button *ngIf="!s.today.checkOut" class="btn primary" [disabled]="busy" (click)="go('out')">{{ busy ? 'Finding your location…' : 'Check out' }}</button></ng-container>
        <ng-template #first><div class="field"><label for="cs">Site</label><app-ref-select inputId="cs" resource="sites" [query]="activeOnly" [(ngModel)]="site"></app-ref-select></div><button class="btn primary" [disabled]="busy || !site" (click)="go('in')">{{ busy ? 'Finding your location…' : 'Check in' }}</button></ng-template></ng-template></ng-container><p *ngIf="error" class="tone-bad" role="alert">{{ error }}</p></section></div>`,
  styles: ['.narrow{max-width:520px}dl{display:grid;grid-template-columns:auto 1fr;gap:8px 24px}dt{color:var(--ink-2)}'],
})
export class ClockPage implements OnInit {
  readonly activeOnly = { status: 'active' }; state: Rec = null; site: string | null = null; busy = false; error = '';
  constructor(private api: ApiService, private toast: ToastService, private cdr: ChangeDetectorRef) {}
  ngOnInit(): void { this.load(); }
  private load(): void { this.api.get('attendance/clock', { date: today() }).subscribe((s) => { this.state = s; this.cdr.markForCheck(); }); }
  go(direction: 'in' | 'out'): void {
    this.busy = true; this.error = '';
    const fail = (m: string) => { this.busy = false; this.error = m; this.cdr.markForCheck(); };
    if (!navigator.geolocation) { fail('This browser cannot share your location.'); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => this.api.post('attendance/clock', { site: this.site ?? this.state.today.site._id, latitude: coords.latitude, longitude: coords.longitude, direction, date: today() }).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({ next: () => { this.toast.success(direction === 'in' ? 'You are checked in' : 'You are checked out'); this.load(); }, error: (e: ApiError) => fail(e.message) }),
      (e) => fail(e.code === e.PERMISSION_DENIED ? 'Allow location access in your browser, then try again.' : 'Your location could not be found. Move outdoors and try again.'), { enableHighAccuracy: true, timeout: 15_000 });
  }
}
