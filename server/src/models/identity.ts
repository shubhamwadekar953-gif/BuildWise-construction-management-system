import { schemaOf, defineModel, address, email, money, oneOf, percent, phone, ref, reqText, tenantModel, text } from './base';

export const Company = defineModel(
  'Company',
  schemaOf(
    {
      name: reqText(), legalName: text({ maxlength: 200 }), registrationNo: text({ maxlength: 60 }), taxId: text({ maxlength: 60 }),
      email: email(), phone: phone(), website: text({ maxlength: 200 }), ...address,
      currency: { type: String, default: 'INR', match: [/^[A-Z]{3}$/, 'Use a 3-letter currency code'] },
      status: oneOf(['active', 'suspended'], 'active'),
      settings: {
        defaultTaxRate: percent(18),
        invoiceTermsDays: { type: Number, default: 30, min: 0, max: 365 },
        reminderLeadDays: { type: Number, default: 3, min: 0, max: 60 },
        geofenceRadiusM: { type: Number, default: 300, min: 20, max: 10000 },
        expenseAutoApproveBelow: money(),
        lowStockAlerts: { type: Boolean, default: true },
        emailNotifications: { type: Boolean, default: true },
      },
    },
    { timestamps: true },
  ),
);

export const Role = defineModel(
  'Role',
  schemaOf(
    {
      company: ref('Company', { required: true }),
      key: reqText(60), name: reqText(80), description: text({ maxlength: 500 }),
      permissions: { type: [String], default: [] },
      scope: oneOf(['all', 'assigned', 'client'], 'assigned'),
      dashboard: oneOf(['admin', 'project_manager', 'site_engineer', 'accountant', 'client'], 'project_manager'),
      isSystem: { type: Boolean, default: false },
    },
    { timestamps: true },
  ).index({ company: 1, key: 1 }, { unique: true }),
);

export const User = tenantModel(
  'User',
  {
    name: reqText(120), email: email({ required: true }), password: { type: String, required: true, select: false },
    role: ref('Role', { required: true }), phone: phone(), jobTitle: text({ maxlength: 120 }),
    client: ref('Client'),
    isActive: { type: Boolean, default: true },
    emailNotifications: { type: Boolean, default: true },
    lastLoginAt: Date, passwordChangedAt: Date,
    failedLogins: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  { sorts: [{ name: 1 }], setup: (s) => { s.index({ email: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } }); s.index({ resetTokenHash: 1 }, { sparse: true }); } },
);

export const RefreshToken = defineModel(
  'RefreshToken',
  schemaOf(
    {
      user: ref('User', { required: true, index: true }),
      family: { type: String, required: true, index: true },
      tokenHash: { type: String, required: true, unique: true },
      expiresAt: { type: Date, required: true },
      rotatedAt: Date, revokedAt: Date, ip: String, userAgent: String,
    },
    { timestamps: true },
  ).index({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
);
