import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, Pipe, PipeTransform } from '@angular/core';
import { Rec } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ColumnDef } from '../resource-config';
import { formatDate, formatMoney, humanize, refLabel } from '../pipes/pipes';

@Pipe({ name: 'cell' })
export class CellPipe implements PipeTransform {
  constructor(private auth: AuthService) {}
  transform(row: Rec, key: string, type?: string): string {
    const v = key.split('.').reduce((o, k) => o?.[k], row);
    if (v === null || v === undefined || v === '') return '';
    switch (type) {
      case 'money': return formatMoney(v, this.auth.currency);
      case 'number': return Number(v).toLocaleString('en-IN');
      case 'date': return formatDate(v);
      case 'datetime': return formatDate(v, true);
      case 'enum': return humanize(v);
      case 'bool': return v ? 'Yes' : 'No';
      case 'rating': return `${v} / 5`;
      default: return typeof v === 'object' ? refLabel(v) : String(v);
    }
  }
}

/** Presentational table: sorting and row activation are reported to the parent. */
@Component({
  selector: 'app-table', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <div class="table-wrap"><table class="table stackable" role="table">
    <thead><tr role="row"><th *ngFor="let c of visible" [class.right]="isRight(c)" [attr.aria-sort]="ariaSort(c)">
      <button *ngIf="c.sortable; else plain" (click)="toggle(c)">{{ c.label }}<app-icon [name]="sortIcon(c)" [size]="15"></app-icon></button><ng-template #plain>{{ c.label }}</ng-template></th></tr></thead>
    <tbody><tr *ngFor="let r of rows; trackBy: trackId" role="row" [class.clickable]="clickable" [attr.tabindex]="clickable && !linkBase ? 0 : null" (click)="open(r, $event)" (keydown.enter)="open(r, $event)">
      <td *ngFor="let c of visible; let first = first" role="cell" [attr.data-label]="first ? null : c.label" [class.nil]="!first && nil(r[c.key])" [class.right]="isRight(c)" [class.strong]="first" [class.nowrap]="c.key === 'code' || c.type === 'date'">
        <ng-container [ngSwitch]="c.type"><app-status *ngSwitchCase="'status'" [value]="r[c.key]"></app-status><app-progress *ngSwitchCase="'progress'" [value]="r[c.key]"></app-progress>
          <ng-container *ngSwitchDefault><a *ngIf="first && linkBase; else plainCell" class="rec" [routerLink]="[linkBase, r._id]">{{ (r | cell: c.key:c.type) || '–' }}</a><ng-template #plainCell>{{ (r | cell: c.key:c.type) || '–' }}</ng-template><div *ngIf="c.sub && (r | cell: c.sub:c.subType) as s" class="small muted sub">{{ s }}</div></ng-container></ng-container>
      </td></tr></tbody></table></div>`,
  styles: ['.rec{color:inherit}.rec:hover{text-decoration:underline}th button{border:0;background:none;padding:0;color:inherit;font:inherit;display:inline-flex;align-items:center;gap:3px;cursor:pointer}td{max-width:320px}.sub{font-weight:400;white-space:nowrap}tr:focus-visible td{background:var(--hover)}'],
})
export class TableComponent {
  @Input() columns: ColumnDef[] = []; @Input() rows: Rec[] = []; @Input() sort = ''; @Input() clickable = true;
  /** Route of the records; turns the first column into a real link. */
  @Input() linkBase = '';
  @Output() sortChange = new EventEmitter<string>(); @Output() rowOpen = new EventEmitter<Rec>();
  constructor(private auth: AuthService) {}
  get visible(): ColumnDef[] { return this.columns.filter((c) => this.auth.can(c.permission)); }
  /** Empty values are left out when rows are stacked on a phone. */
  nil = (v: unknown): boolean => v === null || v === undefined || v === '';
  isRight = (c: ColumnDef) => c.type === 'money' || c.type === 'number';
  trackId = (_: number, r: Rec) => r._id ?? r.id;
  private keyOf = (c: ColumnDef) => c.sortKey ?? c.key;
  sortIcon(c: ColumnDef): string { return this.sort === this.keyOf(c) ? 'arrow_upward' : this.sort === `-${this.keyOf(c)}` ? 'arrow_downward' : 'unfold_more'; }
  ariaSort(c: ColumnDef): string | null { return this.sort === this.keyOf(c) ? 'ascending' : this.sort === `-${this.keyOf(c)}` ? 'descending' : null; }
  toggle(c: ColumnDef): void { const k = this.keyOf(c); this.sortChange.emit(this.sort === k ? `-${k}` : k); }
  open(r: Rec, e: Event): void { if (this.clickable && !(e.target as HTMLElement).closest('a')) this.rowOpen.emit(r); }
}
