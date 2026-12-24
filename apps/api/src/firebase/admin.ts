import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { config } from '../config';

const emulatorMode = Boolean(process.env.FIREBASE_DATABASE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
const serviceAccountContent = config.firebaseServiceAccountJson || (config.firebaseServiceAccountPath
  ? readFileSync(config.firebaseServiceAccountPath, 'utf8')
  : '');
const serviceAccount = serviceAccountContent ? JSON.parse(serviceAccountContent) as {
  project_id: string;
  client_email: string;
  private_key: string;
} : null;
if (!emulatorMode && !serviceAccount) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is required outside emulator mode');
if (serviceAccount && serviceAccount.project_id !== config.firebaseProjectId) {
  throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON project_id does not match FIREBASE_PROJECT_ID');
}

const app = getApps()[0] ?? initializeApp({
  ...(serviceAccount ? { credential: cert({
    projectId: serviceAccount.project_id,
    clientEmail: serviceAccount.client_email,
    privateKey: serviceAccount.private_key,
  }) } : {}),
  projectId: config.firebaseProjectId,
  databaseURL: config.firebaseDatabaseUrl,
});

export const firebaseAuth = getAuth(app);
export const firebaseDb = getDatabase(app);
