import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const required = (name: keyof ImportMetaEnv): string => {
  const value = import.meta.env[name];
  if (!value) throw new Error(`Missing ${name} in the root .env file.`);
  return value;
};

const app = initializeApp({
  apiKey: required('VITE_FIREBASE_API_KEY'),
  authDomain: required('VITE_FIREBASE_AUTH_DOMAIN'),
  databaseURL: required('VITE_FIREBASE_DATABASE_URL'),
  projectId: required('VITE_FIREBASE_PROJECT_ID'),
  appId: required('VITE_FIREBASE_APP_ID'),
});

export const firebaseAuth = getAuth(app);
export const firebaseDb = getDatabase(app);
