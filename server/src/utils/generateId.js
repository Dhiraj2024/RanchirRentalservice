import crypto from 'crypto';

export const generateCode = (prefix) => {
  const stamp = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}${rand}`;
};
