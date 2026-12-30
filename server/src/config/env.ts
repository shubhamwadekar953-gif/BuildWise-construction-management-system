import 'dotenv/config';
import { z } from 'zod';

const bool = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');
const DEV_SECRET = 'dev-only-secret-change-me-before-deploying-anywhere';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27018/buildwise?replicaSet=rs0'),
  JWT_ACCESS_SECRET: z.string().min(32).default(DEV_SECRET),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(7),
  CORS_ORIGINS: z.string().default('http://localhost:4200'),
  APP_URL: z.string().default('http://localhost:4200'),
  COOKIE_SECURE: bool,
  TRUST_PROXY: z.coerce.number().default(0),
  RATE_LIMIT_PER_MIN: z.coerce.number().default(600),
  AUTH_RATE_LIMIT_PER_15MIN: z.coerce.number().default(30),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('ap-south-1'),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default('BuildWise <no-reply@buildwise.local>'),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Version or commit shown in every log line. */
  RELEASE: z.string().optional(),
  ENABLE_JOBS: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});

// Treat blank values in .env as "not set" so optional settings can be left empty.
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
const parsed = schema.safeParse(raw);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${lines}`);
}
export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

if (isProd && env.JWT_ACCESS_SECRET === DEV_SECRET) {
  throw new Error('JWT_ACCESS_SECRET must be set in production');
}
if (isProd && !raw['MONGODB_URI']) throw new Error('MONGODB_URI must be set in production');
if (env.BCRYPT_COST < 10 && env.NODE_ENV !== 'test') throw new Error('BCRYPT_COST must be at least 10');
if (env.STORAGE_DRIVER === 's3' && !env.S3_BUCKET) {
  throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3');
}
