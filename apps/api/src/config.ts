import dotenv from 'dotenv';
import { resolve } from 'node:path';

dotenv.config({ path: resolve(__dirname, '../../../.env') });

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  botToken: required('BOT_TOKEN'),
  webappUrl: required('WEBAPP_URL'),
  publicApiUrl: required('PUBLIC_API_URL').replace(/\/$/, ''),
  firebaseProjectId: required('FIREBASE_PROJECT_ID'),
  firebaseDatabaseUrl: required('FIREBASE_DATABASE_URL'),
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '',
  firebaseServiceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH
    ? resolve(__dirname, '../../../', process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
    : '',
};

if (!config.publicApiUrl.startsWith('https://')) throw new Error('PUBLIC_API_URL must use HTTPS');

