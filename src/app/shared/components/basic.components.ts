import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { humanize } from '../pipes/pipes';

@Component({ selector: 'app-icon', template: `<span class="material-icons-outlined" aria-hidden="true" [style.font-size.px]="size">{{ name }}</span>`, styles: [':host{display:inline-flex}'], changeDetection: ChangeDetectionStrategy.OnPush })
export class IconComponent { @Input() name = ''; @Input() size = 20; }

type Tone = 'good' | 'warn' | 'bad' | 'info' | 'mute';
const TONES: Record<string, Tone> = {
  active: 'good', approved: 'good', completed: 'good', paid: 'good', received: 'good', passed: 'good', pass: 'good', done: 'good', resolved: 'good', present: 'good', available: 'good', accepted: 'good', awarded: 'good', low: 'mute',
  pending_approval: 'warn', submitted: 'warn', under_review: 'warn', partially_paid: 'warn', partially_received: 'warn', on_hold: 'warn', review: 'warn', half_day: 'warn', evaluation: 'warn', maintenance: 'warn', medium: 'warn', on_leave: 'warn', leave: 'warn', investigating: 'warn', pending: 'warn', high: 'bad',
  rejected: 'bad', cancelled: 'bad', failed: 'bad', fail: 'bad', blocked: 'bad', void: 'bad', absent: 'bad', critical: 'bad', blacklisted: 'bad', overdue: 'bad', suspended: 'bad', open: 'bad',
  in_progress: 'info', issued: 'info', ordered: 'info', published: 'info', in_use: 'info', planning: 'info', scheduled: 'info', todo: 'info',
};
const ICONS: Record<Tone, string> = { good: 'check_circle', warn: 'schedule', bad: 'error_outline', info: 'radio_button_checked', mute: 'remove_circle_outline' };

@Component({
  selector: 'app-status', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span *ngIf="value" class="badge" [ngClass]="tone"><app-icon [name]="icon" [size]="14"></app-icon>{{ label || (value | humanize) }}</span>`,
  styles: [`.badge{display:inline-flex;align-items:center;gap:4px;padding:1px 7px 1px 5px;border-radius:3px;font-size:12px;font-weight:500;white-space:nowrap;line-height:1.5}
    .good{color:var(--good);background:var(--good-soft)}.warn{color:var(--warn);background:var(--warn-soft)}.bad{color:var(--bad);background:var(--bad-soft)}.info{color:var(--info);background:var(--info-soft)}.mute{color:var(--ink-2);background:var(--mute-soft)}`],
})
export class StatusComponent {
  @Input() value: string | null | undefined; @Input() label?: string;
  get tone(): Tone { return TONES[this.value ?? ''] ?? 'mute'; }
  get icon(): string { return ICONS[this.tone]; }
}

@Component({
  selector: 'app-page-header', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<header><div class="t"><h1>{{ title }}</h1><p *ngIf="description" class="muted">{{ description }}</p><ng-content select="[meta]"></ng-content></div><div class="row-flex no-print"><ng-content></ng-content></div></header>`,
  styles: ['header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px 24px;flex-wrap:wrap}.t{min-width:0;display:grid;gap:4px}p{max-width:70ch}'],
})
export class PageHeaderComponent { @Input() title = ''; @Input() description?: string; }

@Component({
  selector: 'app-panel', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="card"><div class="card-head" *ngIf="title"><h2>{{ title }}</h2><div class="row-flex"><ng-content select="[actions]"></ng-content><a *ngIf="link" [routerLink]="link" class="small">{{ linkLabel }}</a></div></div><div [class.card-body]="padded"><ng-content></ng-content></div></section>`,
  styles: [':host{display:block;min-width:0}.card{height:100%}'],
})
export class PanelComponent { @Input() title = ''; @Input() link?: string; @Input() linkLabel = 'View all'; @Input() padded = true; }

@Component({
  selector: 'app-stat', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="v num" [ngClass]="tone ? 'tone-' + tone : ''">{{ value }}</div><div class="l">{{ label }}</div><div *ngIf="note" class="n small">{{ note }}</div>`,
  styles: [`:host{display:block;padding:13px 16px;background:var(--surface);min-width:0}.v{font-size:20px;letter-spacing:-.01em;font-weight:600;line-height:1.2;white-space:nowrap}.l{color:var(--ink-2);margin-top:2px;font-size:13px}.n{color:var(--ink-3)}`],
})
export class StatComponent { @Input() label = ''; @Input() value: string | number | null = ''; @Input() note?: string; @Input() tone?: 'good' | 'warn' | 'bad'; }

/** Connected strip of figures: reads as one instrument panel instead of a wall of boxes. */
@Component({ selector: 'app-stat-strip', changeDetection: ChangeDetectionStrategy.OnPush, template: '<ng-content></ng-content>', styles: [':host{display:grid;grid-template-columns:repeat(auto-fit,minmax(148px,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:6px;overflow:hidden}@media(max-width:480px){:host ::ng-deep app-stat:last-child:nth-child(odd){grid-column:1/-1}}'] })
export class StatStripComponent {}

@Component({
  selector: 'app-progress', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="track" role="progressbar" [attr.aria-valuenow]="value || 0" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="label"><i [style.width.%]="clamped" [ngClass]="tone"></i></div><span *ngIf="showValue" class="num small">{{ value || 0 | number: '1.0-0' }}%</span>`,
  styles: [`:host{display:flex;align-items:center;gap:8px;min-width:96px}.track{flex:1;height:6px;border-radius:3px;background:var(--mute-soft);overflow:hidden}i{display:block;height:100%;background:var(--s1);border-radius:3px}.warn{background:var(--s4)}.bad{background:var(--bad)}span{width:38px;text-align:right}`],
})
export class ProgressComponent { @Input() value: number | null | undefined = 0; @Input() label = 'Progress'; @Input() showValue = true; @Input() tone: '' | 'warn' | 'bad' = ''; get clamped(): number { return Math.min(100, Math.max(0, this.value ?? 0)); } }

@Component({
  selector: 'app-empty', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-icon [name]="icon" [size]="28"></app-icon><p class="strong">{{ title }}</p><p *ngIf="text" class="muted">{{ text }}</p><ng-content></ng-content>`,
  styles: [':host{display:grid;justify-items:center;gap:6px;text-align:center;padding:32px 20px;color:var(--ink-3)}p{color:var(--ink);max-width:46ch}.muted{color:var(--ink-2)}'],
})
export class EmptyComponent { @Input() icon = 'inbox'; @Input() title = 'Nothing here yet'; @Input() text?: string; }

@Component({
  selector: 'app-skeleton', changeDetection: ChangeDetectionStrategy.OnPush, template: `<div *ngFor="let r of [].constructor(rows)" [style.height.px]="height"></div><span class="sr-only" role="status">Loading</span>`,
  styles: [':host{display:grid;gap:10px;padding:20px}div{border-radius:4px;background:var(--mute-soft);animation:p 1.2s ease-in-out infinite alternate}@keyframes p{to{opacity:.45}}'],
})
export class SkeletonComponent { @Input() rows = 5; @Input() height = 18; }

@Component({
  selector: 'app-error', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-empty icon="cloud_off" title="This could not be loaded" [text]="message"><button class="btn sm" (click)="retry.emit()">Try again</button></app-empty>`,
})
export class ErrorStateComponent { @Input() message = 'Check your connection and try again.'; @Output() retry = new EventEmitter<void>(); }

@Component({ selector: 'app-avatar', changeDetection: ChangeDetectionStrategy.OnPush, template: `{{ initials }}`, styles: [':host{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;border-radius:50%;background:var(--brand-soft);color:var(--info);font-size:12px;font-weight:600}'] })
export class AvatarComponent { @Input() name: string | undefined = ''; get initials(): string { return (this.name ?? '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase(); } }

@Component({
  selector: 'app-paginator', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="muted small num">{{ from }}–{{ to }} of {{ total }}</span><label class="small muted">Rows <select class="control" [value]="pageSize" (change)="size.emit(+$any($event.target).value)"><option *ngFor="let s of [10, 20, 50, 100]" [value]="s" [selected]="s === pageSize">{{ s }}</option></select></label>
    <div class="row-flex"><button class="icon-btn" [disabled]="page <= 1" (click)="go.emit(page - 1)" aria-label="Previous page"><app-icon name="chevron_left"></app-icon></button><span class="small num">Page {{ page }} of {{ pages }}</span><button class="icon-btn" [disabled]="page >= pages" (click)="go.emit(page + 1)" aria-label="Next page"><app-icon name="chevron_right"></app-icon></button></div>`,
  styles: [':host{display:flex;align-items:center;gap:8px 20px;flex-wrap:wrap;padding:7px 16px;border-top:1px solid var(--line)}span:first-child{margin-right:auto}label{display:flex;align-items:center;gap:6px}select{min-height:30px;padding:2px 6px;width:auto}button:disabled{opacity:.35}'],
})
export class PaginatorComponent {
  @Input() page = 1; @Input() pageSize = 20; @Input() total = 0; @Output() go = new EventEmitter<number>(); @Output() size = new EventEmitter<number>();
  get pages(): number { return Math.max(1, Math.ceil(this.total / this.pageSize)); }
  get from(): number { return this.total ? (this.page - 1) * this.pageSize + 1 : 0; }
  get to(): number { return Math.min(this.total, this.page * this.pageSize); }
}
export { humanize };
