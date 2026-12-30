import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, FormArray, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { LookupOption, Rec } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { FieldDef, FieldSection } from '../resource-config';
import { dateOrder, errorText, phoneNumber, strongPassword } from '../validators/validators';

const pad = (n: number) => String(n).padStart(2, '0');
function toControlValue(f: FieldDef, v: any): unknown {
  if (v === undefined || v === null) return f.type === 'multiref' || f.type === 'tags' ? [] : f.type === 'bool' ? false : null;
  switch (f.type) {
    case 'date': return String(v).slice(0, 10);
    case 'datetime': { const d = new Date(v); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
    case 'ref': case 'file': return v._id ?? v;
    case 'multiref': return v.map((x: Rec) => x._id ?? x);
    default: return v;
  }
}
const defaultOf = (f: FieldDef) => (typeof f.default === 'function' ? (f.default as () => unknown)() : f.default);

/** Turns field definitions into typed reactive controls. */
export function buildGroup(fields: FieldDef[], value: Rec | null): FormGroup {
  const g = new FormGroup<Record<string, AbstractControl>>({});
  for (const f of fields) {
    if (f.type === 'lines') {
      const rows: Rec[] = value?.[f.key] ?? (f.required ? [null] : []);
      g.addControl(f.key, new FormArray(rows.map((r) => buildLine(f, r)), f.required ? [(c) => ((c as FormArray).length ? null : { message: 'Add at least one line' })] : []));
      continue;
    }
    const v: ValidatorFn[] = [];
    if (f.required) v.push(Validators.required);
    if (f.type === 'email') v.push(Validators.email);
    if (f.type === 'phone') v.push(phoneNumber);
    if (f.type === 'password') v.push(strongPassword);
    if (['number', 'money', 'percent'].includes(f.type ?? '')) { v.push(Validators.min(f.min ?? 0)); if (f.type === 'percent' || f.max !== undefined) v.push(Validators.max(f.max ?? 100)); }
    g.addControl(f.key, new FormControl(toControlValue(f, value ? value[f.key] : defaultOf(f)), v));
  }
  for (const [a, b] of [['startDate', 'endDate'], ['issueDate', 'dueDate'], ['startDate', 'dueDate'], ['start', 'end']] as const) if (g.contains(a) && g.contains(b)) { g.addValidators(dateOrder(a, b)); g.updateValueAndValidity(); }
  return g;
}
export function buildLine(f: FieldDef, value: Rec | null): FormGroup {
  const g = buildGroup(f.columns ?? [], value);
  if (value?._id) g.addControl('_id', new FormControl(value._id));
  return g;
}

/** Converts control values to API values. */
export function serialise(fields: FieldDef[], raw: Rec): Rec {
  const out: Rec = {};
  for (const f of fields) {
    const v = raw[f.key];
    out[f.key] = f.type === 'lines' ? (v ?? []).map((l: Rec) => ({ ...serialise(f.columns ?? [], l), ...(l._id ? { _id: l._id } : {}) })) : f.type === 'datetime' && v ? new Date(v).toISOString() : v === '' ? null : v;
  }
  return out;
}

@Component({
  // Default detection: "touched" changes on submit without emitting any event.
  selector: 'app-form-field', changeDetection: ChangeDetectionStrategy.Default,
  template: `
  <div class="field" [formGroup]="group"><label *ngIf="field.type !== 'bool' && !bare" [for]="id">{{ field.label }}<span *ngIf="field.required" class="tone-bad" aria-hidden="true"> *</span></label>
    <ng-container [ngSwitch]="field.type || 'text'">
      <textarea *ngSwitchCase="'textarea'" [id]="id" class="control" [class.invalid]="invalid" [formControlName]="field.key" [placeholder]="field.placeholder || ''"></textarea>
      <select *ngSwitchCase="'select'" [id]="id" class="control" [class.invalid]="invalid" [formControlName]="field.key" [attr.aria-label]="field.label"><option *ngIf="!field.required || !control.value" [ngValue]="null">Select</option><option *ngFor="let o of field.options" [ngValue]="o">{{ o | humanize }}</option></select>
      <app-ref-select *ngSwitchCase="'ref'" [inputId]="id" [resource]="field.ref!" [query]="query" [initial]="initial" [invalid]="invalid" [formControlName]="field.key" (picked)="onPick($event)"></app-ref-select>
      <app-ref-select *ngSwitchCase="'multiref'" [inputId]="id" [multiple]="true" [resource]="field.ref!" [query]="query" [initial]="initial" [invalid]="invalid" [formControlName]="field.key"></app-ref-select>
      <label *ngSwitchCase="'bool'" class="check"><input type="checkbox" [formControlName]="field.key">{{ field.label }}</label>
      <input *ngSwitchCase="'tags'" [id]="id" class="control" [value]="(control.value || []).join(', ')" (change)="setTags($any($event.target).value)" placeholder="Separate with commas">
      <app-file-upload *ngSwitchCase="'file'" [formControlName]="field.key"></app-file-upload>
      <input *ngSwitchCase="'number'" type="number" [step]="field.step || 'any'" [id]="id" class="control num" [class.invalid]="invalid" [formControlName]="field.key" [attr.aria-label]="field.label">
      <input *ngSwitchCase="'money'" type="number" step="0.01" min="0" [id]="id" class="control num" [class.invalid]="invalid" [formControlName]="field.key" [attr.aria-label]="field.label" [placeholder]="bare ? '' : currency">
      <input *ngSwitchCase="'percent'" type="number" step="any" min="0" max="100" [id]="id" class="control num" [class.invalid]="invalid" [formControlName]="field.key" [attr.aria-label]="field.label">
      <input *ngSwitchDefault [type]="inputType" [id]="id" class="control" [class.invalid]="invalid" [formControlName]="field.key" [placeholder]="field.placeholder || ''" [attr.aria-label]="bare ? field.label : null" [attr.autocomplete]="field.type === 'password' ? 'new-password' : 'off'">
    </ng-container>
    <span *ngIf="invalid; else hint" class="error" role="alert">{{ message }}</span><ng-template #hint><span *ngIf="field.hint" class="hint">{{ field.hint }}</span></ng-template></div>`,
})
export class FormFieldComponent implements OnInit, OnChanges, OnDestroy {
  @Input() group!: FormGroup; @Input() field!: FieldDef; @Input() initial: Rec; @Input() bare = false;
  /** Outer form, when lookups in a line depend on header fields. */
  @Input() root?: FormGroup;
  private static seq = 0;
  readonly id = `f${++FormFieldComponent.seq}`;
  query: Record<string, string> = {};
  private readonly destroy$ = new Subject<void>();
  constructor(private cdr: ChangeDetectorRef, private auth: AuthService) {}
  get control(): AbstractControl { return this.group.get(this.field.key)!; }
  get invalid(): boolean { return this.control.invalid && this.control.touched; }
  get message(): string { return errorText(this.control, this.field.label); }
  get currency(): string { return this.auth.currency; }
  get inputType(): string { return ({ date: 'date', datetime: 'datetime-local', email: 'email', phone: 'tel', password: 'password' } as Record<string, string>)[this.field.type ?? ''] ?? 'text'; }
  ngOnInit(): void { (this.root ?? this.group).valueChanges.pipe(takeUntil(this.destroy$)).subscribe(() => { this.updateQuery(); this.cdr.markForCheck(); }); (this.root ?? this.group).statusChanges.pipe(takeUntil(this.destroy$)).subscribe(() => this.cdr.markForCheck()); }
  ngOnChanges(): void { this.updateQuery(); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }
  setTags(v: string): void { this.control.setValue(v.split(',').map((t) => t.trim()).filter(Boolean)); this.control.markAsDirty(); }
  /** Choosing a material fills in its description, unit and standard rate. */
  onPick(o: LookupOption | null): void {
    if (!o || this.field.ref !== 'materials') return;
    const set = (k: string, v: unknown) => { const c = this.group.get(k); if (c && v !== undefined && v !== null) c.setValue(v); };
    set('description', o.label); set('unit', o.unit); set('rate', o.rate);
  }
  private updateQuery(): void {
    const next = { ...this.field.refFilter, ...Object.fromEntries(Object.entries(this.field.refBy ?? {}).map(([api, key]) => [api, (this.root ?? this.group).get(key)?.value ?? ''])) };
    if (JSON.stringify(next) !== JSON.stringify(this.query)) this.query = next;
  }
}

@Component({
  selector: 'app-line-items', changeDetection: ChangeDetectionStrategy.Default,
  template: `
  <div class="table-wrap"><table class="lines"><thead><tr><th *ngFor="let c of field.columns" [class.wide]="!c.type || c.type === 'ref'">{{ c.label }}</th><th *ngIf="field.priced" class="right">Amount</th><th><span class="sr-only">Remove</span></th></tr></thead>
    <tbody><tr *ngFor="let line of lines; let i = index"><td *ngFor="let c of field.columns"><app-form-field [group]="line" [root]="root" [field]="c" [bare]="true" [initial]="initial?.[i]?.[c.key]"></app-form-field></td>
      <td *ngIf="field.priced" class="right num">{{ amount(line) | money }}</td><td><button type="button" class="icon-btn" (click)="array.removeAt(i); array.markAsDirty()" [attr.aria-label]="'Remove line ' + (i + 1)"><app-icon name="delete"></app-icon></button></td></tr></tbody></table></div>
  <div class="foot"><button type="button" class="btn sm" (click)="add()"><app-icon name="add"></app-icon>Add line</button><dl *ngIf="field.priced" class="num"><dt>Subtotal</dt><dd>{{ subtotal | money }}</dd><dt>Tax</dt><dd>{{ tax | money }}</dd><dt class="strong">Total</dt><dd class="strong">{{ subtotal + tax | money }}</dd></dl></div>
  <p *ngIf="array.touched && array.errors?.['message']" class="small tone-bad" role="alert">{{ array.errors?.['message'] }}</p>`,
  styles: ['.lines{width:100%;border-collapse:collapse}th{text-align:left;font-size:12.5px;font-weight:500;color:var(--ink-2);padding:4px 6px}td{padding:4px 6px;vertical-align:top;min-width:96px}th.wide{min-width:210px}.right{text-align:right;white-space:nowrap}td.right{padding-top:13px}td:last-child{min-width:0;width:44px}.foot{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-wrap:wrap;padding:12px 6px 0}dl{display:grid;grid-template-columns:auto auto;gap:4px 28px}dd{text-align:right}'],
})
export class LineItemsComponent {
  @Input() array!: FormArray; @Input() field!: FieldDef; @Input() root?: FormGroup; @Input() initial: Rec;
  get lines(): FormGroup[] { return this.array.controls as FormGroup[]; }
  amount = (l: FormGroup): number => Math.round((+l.value.quantity || 0) * (+l.value.rate || 0) * 100) / 100;
  get subtotal(): number { return this.lines.reduce((a, l) => a + this.amount(l), 0); }
  get tax(): number { return this.lines.reduce((a, l) => a + Math.round(this.amount(l) * (+l.value.taxRate || 0)) / 100, 0); }
  add(): void { this.array.push(buildLine(this.field, null)); this.array.markAsDirty(); }
}

/** Renders sections of fields for a form group built with buildGroup(). */
@Component({
  selector: 'app-dynamic-form', changeDetection: ChangeDetectionStrategy.Default,
  template: `<fieldset *ngFor="let s of sections" [hidden]="!anyVisible(s)"><legend *ngIf="s.title">{{ s.title }}</legend><div class="grid"><ng-container *ngFor="let f of s.fields"><div *ngIf="visible(f)" [class.wide]="f.wide || f.type === 'textarea' || f.type === 'lines' || f.type === 'file'">
      <app-line-items *ngIf="f.type === 'lines'; else single" [array]="$any(group.get(f.key))" [field]="f" [root]="group" [initial]="value?.[f.key]"></app-line-items><ng-template #single><app-form-field [group]="group" [field]="f" [initial]="value?.[f.key]"></app-form-field></ng-template></div></ng-container></div></fieldset>`,
  styles: ['fieldset{border:0;margin:0;padding:22px 0;border-bottom:1px solid var(--line);min-width:0}fieldset:first-child{padding-top:0}fieldset:last-child{border-bottom:0;padding-bottom:0}legend{font-weight:600;font-size:15px;padding:0 0 14px;float:left;width:100%}.grid{clear:both;display:grid;gap:16px 20px;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))}.grid>*{min-width:0}.wide{grid-column:1/-1}[hidden]{display:none}'],
})
export class DynamicFormComponent implements OnChanges, OnDestroy {
  @Input() group!: FormGroup; @Input() sections: FieldSection[] = []; @Input() value: Rec | null = null;
  private watch?: Subscription;
  private readonly hidden = new Set<string>();

  ngOnChanges(): void {
    this.watch?.unsubscribe();
    this.hidden.clear();
    this.sync();
    this.watch = this.group.valueChanges.subscribe(() => this.sync());
  }
  ngOnDestroy(): void { this.watch?.unsubscribe(); }
  visible(f: FieldDef): boolean { return !!this.group.get(f.key) && !this.hidden.has(f.key); }
  anyVisible(s: FieldSection): boolean { return s.fields.some((f) => this.visible(f)); }

  /** Inputs hidden by a condition are disabled, so that they cannot block submission. */
  private sync(): void {
    const value = this.group.getRawValue();
    const changes = this.sections.flatMap((s) => s.fields).filter((f) => f.showIf && this.group.get(f.key) && f.showIf(value) === this.hidden.has(f.key));
    for (const f of changes) {
      const c = this.group.get(f.key)!;
      if (this.hidden.delete(f.key)) c.enable({ emitEvent: false }); else { this.hidden.add(f.key); c.disable({ emitEvent: false }); }
    }
  }
}
