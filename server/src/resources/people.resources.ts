import { env } from '../config/env';
import bcrypt from 'bcryptjs';
import { isSuperset } from '../constants/permissions';
import type { Actor } from '../interfaces';
import type { ResourceDefinition } from '../interfaces/resource';
import { Architect, Attendance, Client, Contractor, Employee, Engineer, Labour, RefreshToken, Role, User } from '../models';
import { prepareAttendance } from '../services/attendance.service';
import { dropUser } from '../sockets/hub';
import { afterCommit } from '../config/database';
import { conflict, forbidden, invalid } from '../utils/errors';
import { idOf } from '../utils/helpers';
import { assertStrongPassword } from '../validators/password';

/** Nobody can create, edit or promote an account to more access than they hold themselves. */
async function assertRoleWithinReach(roleId: unknown, actor: Actor): Promise<any> {
  const role: any = await Role.findOne({ _id: roleId, company: actor.companyId } as any).lean();
  if (!role) throw invalid([{ field: 'role', message: 'Select a role' }]);
  if ((role.key === 'super_admin' && !actor.isSuperAdmin) || !isSuperset(actor.permissions, role.permissions)) throw forbidden('You cannot manage an account with more access than your own');
  return role;
}

export const peopleResources: ResourceDefinition[] = [
  {
    key: 'users', label: 'User', model: User, titleField: 'name', search: ['name', 'email', 'jobTitle'], defaultSort: 'name', populate: ['role', 'client'],
    secretFields: ['password', 'failedLogins', 'lockUntil', 'resetTokenHash', 'resetTokenExpires'], readOnly: ['lastLoginAt', 'passwordChangedAt', 'failedLogins', 'lockUntil', 'resetTokenHash', 'resetTokenExpires'],
    beforeCreate: async (data) => { if (!data.password) throw invalid([{ field: 'password', message: 'Set an initial password' }]); },
    beforeSave: async (doc, actor, isNew) => {
      if (!isNew) {
        const current: any = await User.findById(doc._id).select('role').lean();
        await assertRoleWithinReach(current.role, actor);
        if (idOf(doc) === actor.userId && (doc.isModified('role') || (doc.isModified('isActive') && !doc.isActive))) throw conflict('You cannot change your own role or deactivate yourself');
      }
      const role = await assertRoleWithinReach(doc.role, actor);
      if (role.scope === 'client' && !doc.client) throw invalid([{ field: 'client', message: 'Client logins must be linked to a client' }]);
      if (role.scope !== 'client') doc.client = undefined;
      const passwordChanged = isNew || (doc.isModified('password') && doc.password);
      if (passwordChanged) {
        assertStrongPassword(doc.password);
        doc.password = await bcrypt.hash(doc.password, env.BCRYPT_COST);
        doc.passwordChangedAt = new Date();
      } else if (doc.isModified('password')) doc.unmarkModified('password');
      doc.$locals.revoke = !isNew && (passwordChanged || doc.isModified('role') || !doc.isActive);
    },
    afterSave: async (doc) => {
      if (!doc.$locals.revoke) return;
      await RefreshToken.updateMany({ user: doc._id, revokedAt: null } as any, { revokedAt: new Date() });
      await afterCommit(() => { dropUser(idOf(doc)); });
    },
    beforeDelete: async (doc, actor) => {
      if (idOf(doc) === actor.userId) throw conflict('You cannot delete your own account');
      await assertRoleWithinReach(doc.role, actor);
      await RefreshToken.updateMany({ user: doc._id } as any, { revokedAt: new Date() });
      await afterCommit(() => { dropUser(idOf(doc)); });
    },
  },
  {
    key: 'employees', label: 'Employee', model: Employee, codePrefix: 'EMP', titleField: 'name', search: ['name', 'email', 'designation'], defaultSort: 'name', populate: ['project', 'user'],
    protectedFields: [{ fields: ['salary'], permission: 'employees:update' }],
  },
  { key: 'contractors', label: 'Contractor', model: Contractor, codePrefix: 'CON', titleField: 'name', search: ['name', 'contactPerson', 'email', 'city'], defaultSort: 'name' },
  { key: 'clients', label: 'Client', model: Client, codePrefix: 'CLI', titleField: 'name', search: ['name', 'contactPerson', 'email', 'city'], defaultSort: 'name' },
  { key: 'architects', label: 'Architect', model: Architect, codePrefix: 'ARC', titleField: 'name', search: ['name', 'firm', 'licenseNumber'], defaultSort: 'name', populate: ['projects', 'user'] },
  { key: 'engineers', label: 'Engineer', model: Engineer, codePrefix: 'ENG', titleField: 'name', search: ['name', 'licenseNumber'], defaultSort: 'name', populate: ['projects', 'user'] },
  { key: 'labour', label: 'Worker', model: Labour, codePrefix: 'LAB', titleField: 'name', search: ['name', 'idNumber'], defaultSort: 'name', populate: ['contractor', 'project', 'site'] },
  {
    key: 'attendance', label: 'Attendance record', model: Attendance, titleField: 'date', search: ['remarks'], dateField: 'date', defaultSort: '-date', populate: ['site', 'project', 'employee', 'labour'], sumField: 'wage',
    readOnly: ['project', 'distanceM', 'withinGeofence', 'wage'], beforeSave: prepareAttendance,
  },
];
