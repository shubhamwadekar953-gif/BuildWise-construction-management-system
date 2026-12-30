import { AbstractControl, FormGroup, ValidationErrors, ValidatorFn } from '@angular/forms';
import { FieldIssue } from '../../core/models';

export const strongPassword: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '');
  if (!v) return null;
  if (v.length < 10) return { message: 'Use at least 10 characters' };
  return /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) ? null : { message: 'Include upper case, lower case and a number' };
};
export const phoneNumber: ValidatorFn = (c) => (!c.value || /^[+()\d\s-]{7,20}$/.test(c.value) ? null : { message: 'Enter a valid phone number' });
export const matches = (other: string): ValidatorFn => (c) => (!c.parent || c.value === c.parent.get(other)?.value ? null : { message: 'The passwords do not match' });
/** Cross-field rule: the end may not precede the start. */
export const dateOrder = (start: string, end: string): ValidatorFn => (g) => {
  const [a, b] = [g.get(start), g.get(end)];
  if (!a?.value || !b?.value || b.value >= a.value) { if (b?.hasError('order')) { const { order: _o, ...rest } = b.errors!; b.setErrors(Object.keys(rest).length ? rest : null); } return null; }
  b.setErrors({ ...(b.errors ?? {}), order: true });
  return { order: true };
};

export function errorText(c: AbstractControl | null, label = 'This field'): string {
  const e = c?.errors;
  if (!e) return '';
  if (e['server']) return e['server'];
  if (e['message']) return e['message'];
  if (e['required']) return `${label} is required`;
  if (e['email']) return 'Enter a valid e-mail address';
  if (e['min']) return `Must be at least ${e['min'].min}`;
  if (e['max']) return `Must be at most ${e['max'].max}`;
  if (e['order']) return 'Must be on or after the start';
  return 'Check this value';
}
/** Puts API validation messages next to their fields; returns the ones without a matching control. */
export function applyServerErrors(form: FormGroup, issues: FieldIssue[]): string[] {
  const rest: string[] = [];
  for (const i of issues) {
    const c = form.get(i.field);
    if (c) { c.setErrors({ ...(c.errors ?? {}), server: i.message }); c.markAsTouched(); } else rest.push(i.message);
  }
  return rest;
}
