import { ACTIVE, TRADES } from '../constants/enums';
import { address, email, latitude, longitude, money, oneOf, phone, ref, reqText, tenantModel, text } from './base';

const contact = { contactPerson: text({ maxlength: 120 }), email: email(), phone: phone() };
const rating = { type: Number, min: 0, max: 5 };

export const Employee = tenantModel('Employee', {
  name: reqText(120), email: email(), phone: phone(), designation: reqText(120),
  department: oneOf(['management', 'engineering', 'site_operations', 'finance', 'procurement', 'hr', 'safety', 'administration'], 'site_operations'),
  joiningDate: { type: Date, required: true }, salary: money(), project: ref('Project'), user: ref('User'),
  status: oneOf(['active', 'on_leave', 'exited'], 'active'), skills: [String],
  emergencyContactName: text({ maxlength: 120 }), emergencyContactPhone: phone(),
}, { sorts: [{ name: 1 }] });

export const Contractor = tenantModel('Contractor', {
  name: reqText(), ...contact, trade: oneOf(TRADES, 'general'), licenseNumber: text({ maxlength: 80 }), licenseExpiry: Date, insuranceExpiry: Date,
  taxId: text({ maxlength: 60 }), ...address, rating, status: oneOf([...ACTIVE, 'blacklisted'], 'active'), notes: text(),
}, { sorts: [{ name: 1 }] });

export const Client = tenantModel('Client', {
  name: reqText(), type: oneOf(['individual', 'company', 'government'], 'company'), ...contact, taxId: text({ maxlength: 60 }), ...address,
  status: oneOf(ACTIVE, 'active'), notes: text(),
}, { sorts: [{ name: 1 }] });

export const Architect = tenantModel('Architect', {
  name: reqText(120), firm: text({ maxlength: 200 }), email: email(), phone: phone(),
  specialization: oneOf(['building', 'interior', 'landscape', 'urban', 'conservation'], 'building'),
  licenseNumber: text({ maxlength: 80 }), licenseExpiry: Date, projects: [ref('Project')], user: ref('User'), status: oneOf(ACTIVE, 'active'), notes: text(),
}, { sorts: [{ name: 1 }] });

export const Engineer = tenantModel('Engineer', {
  name: reqText(120), email: email(), phone: phone(),
  discipline: oneOf(['civil', 'structural', 'electrical', 'mechanical', 'plumbing', 'geotechnical', 'quality', 'safety'], 'civil'),
  licenseNumber: text({ maxlength: 80 }), licenseExpiry: Date, experienceYears: { type: Number, min: 0, max: 60 },
  projects: [ref('Project')], user: ref('User'), status: oneOf(ACTIVE, 'active'), notes: text(),
}, { sorts: [{ name: 1 }] });

export const Supplier = tenantModel('Supplier', {
  name: reqText(), ...contact, category: oneOf(['cement', 'steel', 'aggregates', 'electrical', 'plumbing', 'finishes', 'timber', 'equipment', 'general'], 'general'),
  taxId: text({ maxlength: 60 }), ...address, paymentTermsDays: { type: Number, min: 0, max: 365, default: 30 }, rating,
  status: oneOf([...ACTIVE, 'blacklisted'], 'active'), notes: text(),
}, { sorts: [{ name: 1 }] });

export const Labour = tenantModel('Labour', {
  name: reqText(120), phone: phone(), trade: oneOf(TRADES, 'general'), skillLevel: oneOf(['unskilled', 'semi_skilled', 'skilled', 'foreman'], 'unskilled'),
  dailyWage: { ...money(), required: true }, contractor: ref('Contractor'), project: ref('Project'), site: ref('Site'),
  idNumber: text({ maxlength: 60 }), joiningDate: Date, status: oneOf(ACTIVE, 'active'),
}, { sorts: [{ name: 1 }], indexes: [{ site: 1 }] });

export const Attendance = tenantModel('Attendance', {
  date: { type: Date, required: true }, site: ref('Site', { required: true }), project: ref('Project'),
  personType: oneOf(['employee', 'labour'], 'labour', { required: true }),
  employee: ref('Employee', { required: [function (this: any) { return this.personType === 'employee'; }, 'Select an employee'] }),
  labour: ref('Labour', { required: [function (this: any) { return this.personType === 'labour'; }, 'Select a worker'] }),
  status: oneOf(['present', 'absent', 'half_day', 'leave'], 'present', { required: true }),
  checkIn: Date, checkOut: Date, overtimeHours: { type: Number, min: 0, max: 16, default: 0 },
  latitude, longitude, distanceM: Number, withinGeofence: Boolean, wage: money(), remarks: text({ maxlength: 500 }),
}, {
  sorts: [{ date: -1 }], indexes: [{ date: -1, site: 1 }], unique: [['date', 'labour'], ['date', 'employee']],
  setup: (s) => s.pre('validate', function (this: any) { if (this.personType === 'labour') this.employee = undefined; else this.labour = undefined; }),
});
