import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, forwardRef, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ViewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { of, Subject } from 'rxjs';
import { catchError, debounceTime, switchMap, takeUntil } from 'rxjs/operators';
import { LookupOption, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';
import { refLabel } from '../pipes/pipes';

/** Server-searched record selector (single or multiple). The form value is an id or a list of ids. */
@Component({
  selector: 'app-ref-select', changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => RefSelectComponent), multi: true }],
  template: `
    <div class="chips" *ngIf="multiple && selected.length"><span *ngFor="let s of selected" class="chip">{{ s.label }}<button type="button" (click)="remove(s)" [disabled]="disabled" [attr.aria-label]="'Remove ' + s.label"><app-icon name="close" [size]="14"></app-icon></button></span></div>
    <div class="box"><input #input type="text" class="control" role="combobox" autocomplete="off" [id]="inputId" [class.invalid]="invalid" [disabled]="disabled" [placeholder]="placeholder || (multiple ? 'Search to add' : 'Search and select')" [matAutocomplete]="auto" (focus)="term$.next('')" (input)="term$.next(input.value)" (blur)="blur()">
      <button *ngIf="!multiple && selected.length && !disabled && clearable" type="button" class="icon-btn" (click)="clear()" aria-label="Clear selection"><app-icon name="close" [size]="16"></app-icon></button></div>
    <mat-autocomplete #auto="matAutocomplete" [displayWith]="display" (optionSelected)="pick($event.option.value)">
      <mat-option *ngFor="let o of options" [value]="o">{{ o.label }}<span class="muted small" *ngIf="o.hint || o.code">&nbsp; {{ o.hint || o.code }}</span></mat-option>
      <mat-option *ngIf="loaded && !options.length" disabled>No matches</mat-option></mat-autocomplete>`,
  styles: ['.box{position:relative}.icon-btn{position:absolute;right:3px;top:4px;width:30px;height:30px}.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}.chip{display:inline-flex;align-items:center;gap:4px;background:var(--brand-soft);color:var(--ink);border-radius:4px;padding:2px 4px 2px 8px;font-size:13px}.chip button{border:0;background:none;padding:2px;cursor:pointer;display:inline-flex}'],
})
export class RefSelectComponent implements ControlValueAccessor, OnInit, OnChanges, OnDestroy {
  @Input() resource = ''; @Input() multiple = false; @Input() query: Record<string, string> = {}; @Input() invalid = false; @Input() inputId = ''; @Input() placeholder = ''; @Input() clearable = true;
  /** Already populated record(s), so labels show without another request. */
  @Input() initial: Rec;
  @Output() picked = new EventEmitter<LookupOption | null>();
  @ViewChild('input') input!: ElementRef<HTMLInputElement>;
  options: LookupOption[] = []; selected: LookupOption[] = []; loaded = false; disabled = false;
  readonly term$ = new Subject<string>();
  private readonly destroy$ = new Subject<void>();
  private change: (v: unknown) => void = () => undefined;
  private touched: () => void = () => undefined;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.term$.pipe(debounceTime(200), switchMap((search) => this.api.watch<LookupOption[]>(`lookups/${this.resource}`, { ...this.query, search }).pipe(catchError(() => of([])))), takeUntil(this.destroy$))
      .subscribe((o) => { this.options = o.filter((x) => !this.multiple || !this.selected.some((s) => s._id === x._id)); this.loaded = true; this.cdr.markForCheck(); });
  }
  ngOnChanges(c: SimpleChanges): void {
    const q = c['query'];
    // A changed parent (for example another project) invalidates the current choice.
    if (q && !q.firstChange && JSON.stringify(q.previousValue) !== JSON.stringify(q.currentValue) && Object.values(q.previousValue ?? {}).some(Boolean) && this.selected.length) this.clear();
  }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  display = (o: LookupOption | string | null): string => (typeof o === 'object' && o ? o.label : '');
  private paint(): void { setTimeout(() => { if (this.input) this.input.nativeElement.value = this.multiple ? '' : this.selected[0]?.label ?? ''; this.cdr.markForCheck(); }); }

  writeValue(v: Rec): void {
    const ids: string[] = (Array.isArray(v) ? v : v ? [v] : []).map((x: Rec) => x._id ?? x);
    const known: Rec[] = (Array.isArray(this.initial) ? this.initial : this.initial ? [this.initial] : []).filter((x: Rec) => x?._id);
    this.selected = ids.map((id) => { const k = known.find((x) => x._id === id) ?? this.selected.find((x) => x._id === id); return { _id: id, label: k ? k.label ?? refLabel(k) : '' }; });
    if (this.selected.some((s) => !s.label)) this.api.watch<LookupOption[]>(`lookups/${this.resource}`, { ids: ids.join(',') }).pipe(catchError(() => of([] as LookupOption[]))).subscribe((o) => { this.selected = this.selected.map((s) => o.find((x) => x._id === s._id) ?? s); this.paint(); });
    this.paint();
  }
  registerOnChange(fn: (v: unknown) => void): void { this.change = fn; }
  registerOnTouched(fn: () => void): void { this.touched = fn; }
  setDisabledState(d: boolean): void { this.disabled = d; this.cdr.markForCheck(); }

  pick(o: LookupOption): void { this.selected = this.multiple ? [...this.selected, o] : [o]; this.emit(o); }
  remove(o: LookupOption): void { this.selected = this.selected.filter((s) => s !== o); this.emit(null); }
  clear(): void { this.selected = []; this.emit(null); }
  private emit(o: LookupOption | null): void { this.options = []; this.loaded = false; this.change(this.multiple ? this.selected.map((s) => s._id) : this.selected[0]?._id ?? null); this.picked.emit(o); this.paint(); }
  /** Free text is never a value: restore the label of the real selection. */
  blur(): void { this.touched(); setTimeout(() => this.paint(), 200); }
}
