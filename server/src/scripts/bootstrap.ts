/**
 * Creates the first company and its super admin on an empty installation.
 * Values come from the environment so that the password never appears in a command line:
 *   SETUP_COMPANY, SETUP_NAME, SETUP_EMAIL, SETUP_PASSWORD and optionally SETUP_CURRENCY.
 */
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import { Company } from '../models';
import { createCompany } from '../services/company.service';

const required = (key: string): string => {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`${key} is required`);
  return value;
};

async function main(): Promise<void> {
  const input = { name: required('SETUP_COMPANY'), currency: process.env['SETUP_CURRENCY'] || 'INR', adminName: required('SETUP_NAME'), adminEmail: required('SETUP_EMAIL').toLowerCase(), adminPassword: required('SETUP_PASSWORD') };
  await connectDatabase(env.MONGODB_URI);
  if (await Company.exists({})) throw new Error('This installation already has a company. Add further companies in the application.');
  await Promise.all(Object.values(mongoose.models).map((m) => m.createCollection().then(() => m.createIndexes())));
  await createCompany(input, true);
  console.log(`"${input.name}" is ready. Sign in as ${input.adminEmail}.`);
}

main().then(disconnectDatabase).catch(async (err) => {
  console.error(err?.errors?.map((e: any) => `${e.field}: ${e.message}`).join('\n') || err.message);
  await disconnectDatabase();
  process.exit(1);
});
