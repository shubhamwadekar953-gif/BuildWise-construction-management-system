import { invalid } from '../utils/errors';

export const passwordProblem = (p: unknown): string | null => {
  if (typeof p !== 'string' || p.length < 10) return 'Use at least 10 characters';
  if (Buffer.byteLength(p) > 72) return 'Use at most 72 characters'; // bcrypt ignores anything longer
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return 'Include upper case, lower case and a number';
  return null;
};
export function assertStrongPassword(p: unknown, field = 'password'): void {
  const message = passwordProblem(p);
  if (message) throw invalid([{ field, message }]);
}
