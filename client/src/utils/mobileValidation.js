export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export const sanitizeMobileInput = (value) =>
  String(value || '').replace(/\D/g, '').slice(0, 10);

export const isValidIndianMobile = (value) =>
  INDIAN_MOBILE_REGEX.test(String(value || '').trim());

export const MOBILE_VALIDATION_MESSAGE = 'Enter a valid 10-digit Indian mobile number';
