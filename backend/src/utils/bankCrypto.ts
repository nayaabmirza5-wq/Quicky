import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;

function getEncryptionKey(): Buffer {
  const secret = process.env.BANK_ENCRYPTION_KEY || env.JWT_ACCESS_SECRET;
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptBankAccountNumber(rawAccountNumber: string): {
  encrypted: string;
  last4: string;
  masked: string;
} {
  const cleaned = rawAccountNumber.replace(/\s+/g, '');
  const last4 = cleaned.slice(-4);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(cleaned, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encrypted = `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
  return {
    encrypted,
    last4,
    masked: maskBankAccountLast4(last4),
  };
}

export function decryptBankAccountNumber(encrypted: string): string | null {
  if (!encrypted || !encrypted.startsWith('v1:')) return null;
  const parts = encrypted.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1]!, 'base64');
    const authTag = Buffer.from(parts[2]!, 'base64');
    const ciphertext = Buffer.from(parts[3]!, 'base64');
    const decipher = crypto.createDecipheriv(ALGO, getEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskBankAccountLast4(last4?: string | null): string {
  const digits = (last4 || '').replace(/\D/g, '').slice(-4);
  if (!digits) return '';
  return `•••• •••• ${digits}`;
}

export function extractMaskedBankDetails(bankDetails?: {
  accountHolderName?: string;
  bankName?: string;
  accountNumber?: string;
  accountNumberEncrypted?: string;
  accountNumberLast4?: string;
  ifscCode?: string;
  accountType?: 'SAVINGS' | 'CURRENT';
  upiId?: string;
} | null) {
  if (!bankDetails) return null;
  const last4 =
    bankDetails.accountNumberLast4 ||
    (bankDetails.accountNumber && !bankDetails.accountNumber.includes('•')
      ? bankDetails.accountNumber.replace(/\D/g, '').slice(-4)
      : '');
  return {
    accountHolderName: bankDetails.accountHolderName || '',
    bankName: bankDetails.bankName || '',
    accountNumber: maskBankAccountLast4(last4),
    accountNumberMasked: maskBankAccountLast4(last4),
    accountNumberLast4: last4,
    ifscCode: bankDetails.ifscCode || '',
    accountType: bankDetails.accountType || 'SAVINGS',
    ...(bankDetails.upiId ? { upiId: bankDetails.upiId } : {}),
  };
}
