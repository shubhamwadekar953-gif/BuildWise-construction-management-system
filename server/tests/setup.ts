// Preloaded before any application module so configuration is read with test values.
import os from 'os';
import path from 'path';
Object.assign(process.env, { NODE_ENV: 'test', BCRYPT_COST: '4', UPLOAD_DIR: path.join(os.tmpdir(), `buildwise-test-${process.pid}`) });
