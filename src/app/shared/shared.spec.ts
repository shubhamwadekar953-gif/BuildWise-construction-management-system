import { resourceRoutes } from '../features/resource/resource.module';
import { shorten } from './components/chart.component';
import { ResourceConfig } from './resource-config';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { MusterPage } from '../features/attendance/attendance.pages';
import { AuthService } from '../core/services/auth.service';
import { buildGroup, LineItemsComponent, serialise } from './components/form.components';
import { TableComponent } from './components/table.component';
import { formatMoney, humanize, refLabel } from './pipes/pipes';
import { FieldDef, pricedLines } from './resource-config';
import { SharedModule } from './shared.module';
import { applyServerErrors, errorText, strongPassword } from './validators/validators';

const fields: FieldDef[] = [
  { key: 'name', label: 'Name', required: true }, { key: 'startDate', label: 'Start', type: 'date' }, { key: 'endDate', label: 'End', type: 'date' },
  { key: 'type', label: 'Type', type: 'select', options: ['a', 'b'], default: 'a' }, { key: 'extra', label: 'Extra', required: true, showIf: (v) => v.type === 'b' }, { key: 'client', label: 'Client', type: 'ref', ref: 'clients' },
];

@Component({ template: '<app-dynamic-form [group]="group" [sections]="sections"></app-dynamic-form>' })
class FormHostComponent { group: FormGroup = buildGroup(fields, null); sections = [{ title: 'Main', fields }]; }

describe('formatting', () => {
  it('writes values for people', () => {
    expect(humanize('partially_received')).toBe('Partially received'); expect(humanize('INR')).toBe('INR'); expect(humanize('todo')).toBe('To do'); expect(humanize(null)).toBe('');
    expect(refLabel([{ name: 'A' }, { code: 'B' }])).toBe('A, B');
    expect(formatMoney(1234567, 'INR')).toContain('12,34,567');
  });
});

describe('form engine', () => {
  it('builds controls from definitions, with defaults and existing values', () => {
    expect(buildGroup(fields, null).value).toEqual({ name: null, startDate: null, endDate: null, type: 'a', extra: null, client: null });
    const g = buildGroup(fields, { name: 'X', startDate: '2026-01-05T00:00:00.000Z', client: { _id: 'c1', name: 'Client' } });
    expect(g.value.startDate).toBe('2026-01-05'); expect(g.value.client).toBe('c1');
  });
  it('rejects an end before the start and recovers', () => {
    const g = buildGroup(fields, { name: 'X', startDate: '2026-02-01', endDate: '2026-01-01', extra: 'x' });
    expect(errorText(g.get('endDate'))).toBe('Must be on or after the start');
    g.patchValue({ endDate: '2026-03-01' }); expect(g.get('endDate')!.valid).toBeTrue();
  });
  it('clears emptied fields and keeps line ids', () => {
    const line = pricedLines(); const g = buildGroup([line, fields[0]!], { name: '', items: [{ _id: 'l1', description: 'Work', quantity: 2, rate: 10 }] });
    const out = serialise([line, fields[0]!], g.getRawValue());
    expect(out.name).toBeNull(); expect(out.items[0]._id).toBe('l1');
  });
  it('places server messages on their fields', () => {
    const g = buildGroup(fields, null);
    expect(applyServerErrors(g, [{ field: 'name', message: 'Taken' }, { field: 'other', message: 'General' }])).toEqual(['General']);
    expect(errorText(g.get('name'))).toBe('Taken');
  });
  it('checks password strength', () => { const c = buildGroup([{ key: 'p', label: 'P', type: 'password' }], null).get('p')!; c.setValue('weak'); expect(strongPassword(c)).not.toBeNull(); c.setValue('Strong2026pw'); expect(strongPassword(c)).toBeNull(); });
});

describe('components', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [SharedModule, HttpClientTestingModule, RouterTestingModule, NoopAnimationsModule, MatSnackBarModule], declarations: [MusterPage, FormHostComponent] }));

  it('shows every problem after submitting an untouched form and ignores hidden fields', () => {
    const f = TestBed.createComponent(FormHostComponent);
    const g = f.componentInstance.group; f.detectChanges();
    expect(f.nativeElement.querySelectorAll('.error').length).toBe(0);
    g.markAllAsTouched(); f.detectChanges();
    expect(f.nativeElement.querySelector('.error').textContent).toContain('Name is required');
    g.patchValue({ name: 'X' }); f.detectChanges(); expect(g.valid).toBeTrue();
    g.patchValue({ type: 'b' }); f.detectChanges(); expect(g.valid).toBeFalse();
  });
  it('totals line items with tax', () => {
    const f = TestBed.createComponent(LineItemsComponent); const field = pricedLines(); const g = buildGroup([field], { items: [{ description: 'A', quantity: 3, rate: 100, taxRate: 18 }, { description: 'B', quantity: 1, rate: 50.5, taxRate: 0 }] });
    f.componentInstance.field = field; f.componentInstance.array = g.get('items') as any; f.componentInstance.root = g; f.detectChanges();
    expect(f.componentInstance.subtotal).toBe(350.5); expect(f.componentInstance.tax).toBe(54);
  });
  it('hides columns without permission, links records and reports sorting', () => {
    spyOn(TestBed.inject(AuthService), 'can').and.callFake((p) => !p);
    const f = TestBed.createComponent(TableComponent); const t = f.componentInstance; const sorts: string[] = []; t.sortChange.subscribe((s) => sorts.push(s));
    t.columns = [{ key: 'name', label: 'Name', sortable: true }, { key: 'salary', label: 'Salary', permission: 'employees:update' }]; t.rows = [{ _id: '1', name: 'Asha', salary: 5 }]; t.linkBase = '/employees'; t.sort = 'name'; f.detectChanges();
    expect(f.nativeElement.textContent).not.toContain('Salary'); expect(f.nativeElement.querySelector('td a').getAttribute('href')).toBe('/employees/1');
    f.nativeElement.querySelector('th button').click(); expect(sorts).toEqual(['-name']);
  });
  it('previews wages with the same rule as the server', () => {
    const p = TestBed.createComponent(MusterPage).componentInstance;
    expect(p.wage({ status: 'present', dailyWage: 800, overtimeHours: 2 })).toBe(1100); expect(p.wage({ status: 'absent', dailyWage: 800, overtimeHours: 2 })).toBe(0);
  });
});

describe('screens generated from a configuration', () => {
  const routes = (extra: object) => resourceRoutes({ key: 'x', singular: 'X', sections: [], columns: [], ...extra } as unknown as ResourceConfig);
  it('sends addresses of forms that do not exist to the list or the record', () => {
    const closed = routes({ noCreate: true, noEdit: true });
    expect(closed.find((r) => r.path === 'new')!.redirectTo).toBe('');
    expect(closed.find((r) => r.path === ':id/edit')!.redirectTo).toBe(':id');
    expect(routes({}).find((r) => r.path === 'new')!.component).toBeDefined();
  });
  it('shortens long chart labels at the end, more on narrow screens', () => {
    expect(shorten('Metro Infrastructure Project', 260)).toBe('Metro Infras…');
    expect(shorten('Metro Infrastructure Project', 900)).toBe('Metro Infrastructure Project');
  });
});
