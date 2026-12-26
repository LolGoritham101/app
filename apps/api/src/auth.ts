import type { Request, Response, NextFunction } from 'express';
import { config } from './config';
import { firebaseAuth } from './firebase/admin';
import { isValidFirebaseUid } from './firebaseUid';
import { verifyTelegramInitData as validateInitData } from './telegramInitData';

export function verifyTelegramInitData(initData: string) {
  return validateInitData(initData, config.botToken);
}

declare global {
  namespace Express { interface Request { userId?: string } }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const match = /^Bearer (.+)$/.exec(req.header('authorization') ?? '');
    if (!match) throw new Error('Missing token');
    const decoded = await firebaseAuth.verifyIdToken(match[1]);
    if (!isValidFirebaseUid(decoded.uid)) throw new Error('Invalid Firebase user');
    req.userId = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: 'unauthorized' });
  }
}
