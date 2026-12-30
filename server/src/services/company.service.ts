import { env } from '../config/env';
import bcrypt from 'bcryptjs';
import { inTransaction } from '../config/database';
import { ROLE_TEMPLATES, SUPER_ADMIN } from '../constants/permissions';
import { Company, Role, User } from '../models';
import { assertStrongPassword } from '../validators/password';

export async function createRoles(companyId: unknown, includeSuperAdmin = false): Promise<Map<string, any>> {
  const docs = await Role.create(ROLE_TEMPLATES.filter((r) => includeSuperAdmin || r.key !== SUPER_ADMIN).map((r) => ({ ...r, company: companyId, isSystem: true })) as any, { ordered: true } as any);
  return new Map((docs as any[]).map((d) => [d.key, d]));
}

/**
 * Onboards a tenant: company, default roles and its first administrator.
 * `platformOwner` makes that person a super admin; only the installation script uses it.
 */
export async function createCompany(input: { name: string; currency: string; adminName: string; adminEmail: string; adminPassword: string }, platformOwner = false) {
  assertStrongPassword(input.adminPassword, 'adminPassword');
  const password = await bcrypt.hash(input.adminPassword, env.BCRYPT_COST);
  return inTransaction(async () => {
    const [company] = (await Company.create([{ name: input.name, currency: input.currency, email: input.adminEmail }] as any)) as any[];
    const roles = await createRoles(company._id, platformOwner);
    await User.create([{ company: company._id, name: input.adminName, email: input.adminEmail, password, role: roles.get(platformOwner ? SUPER_ADMIN : 'admin')._id, jobTitle: 'Administrator' }] as any);
    return company;
  });
}
