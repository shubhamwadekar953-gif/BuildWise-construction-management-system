import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { constants, createReadStream, promises as fs } from 'fs';
import path from 'path';
import type { Readable } from 'stream';
import { env } from '../config/env';

interface StorageDriver {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Readable>;
  remove(key: string): Promise<void>;
  /** Fails at start-up instead of at the first upload. */
  check?(): Promise<void>;
}

const root = path.resolve(env.UPLOAD_DIR);
const local: StorageDriver = {
  async check() {
    try {
      await fs.mkdir(root, { recursive: true });
      await fs.access(root, constants.W_OK);
    } catch (err) {
      throw new Error(`The upload folder ${root} is not writable. Fix its owner, or use STORAGE_DRIVER=s3.`, { cause: err });
    }
  },
  async put(key, data) {
    const target = path.join(root, key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data, { flag: 'wx' });
  },
  async get(key) {
    const target = path.join(root, key);
    await fs.access(target);
    return createReadStream(target);
  },
  remove: (key) => fs.rm(path.join(root, key), { force: true }),
};

function s3(): StorageDriver {
  const client = new S3Client({
    region: env.S3_REGION, endpoint: env.S3_ENDPOINT, forcePathStyle: Boolean(env.S3_ENDPOINT),
    credentials: env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } : undefined,
  });
  const Bucket = env.S3_BUCKET!;
  return {
    put: async (Key, Body, ContentType) => void (await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }))),
    get: async (Key) => (await client.send(new GetObjectCommand({ Bucket, Key }))).Body as Readable,
    remove: async (Key) => void (await client.send(new DeleteObjectCommand({ Bucket, Key }))),
  };
}

export const storage: StorageDriver = env.STORAGE_DRIVER === 's3' ? s3() : local;
