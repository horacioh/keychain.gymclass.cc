export const phoneCountries = [
  ['ES', '34'], ['PT', '351'], ['FR', '33'], ['GB', '44'], ['IT', '39'], ['DE', '49'],
  ['AD', '376'], ['AR', '54'], ['AT', '43'], ['BE', '32'], ['BO', '591'], ['BR', '55'], ['CA', '1'],
  ['CH', '41'], ['CL', '56'], ['CO', '57'], ['CR', '506'], ['CU', '53'], ['CZ', '420'],
  ['DK', '45'], ['DO', '1'], ['EC', '593'], ['FI', '358'], ['GR', '30'], ['GT', '502'],
  ['HN', '504'], ['IE', '353'], ['LU', '352'], ['MX', '52'], ['NI', '505'], ['NL', '31'],
  ['NO', '47'], ['PA', '507'], ['PE', '51'], ['PL', '48'], ['PR', '1'], ['PY', '595'],
  ['RO', '40'], ['SE', '46'], ['SV', '503'], ['UA', '380'], ['US', '1'], ['UY', '598'], ['VE', '58'],
] as const;

export const otherPhoneCode = 'other';
const callingCodes = new Set<string>(phoneCountries.map(([, code]) => `+${code}`));
const trunkZeroCodes = [
  '+31', '+32', '+33', '+40', '+41', '+43', '+44', '+46', '+49', '+51', '+54', '+55', '+58',
  '+353', '+358', '+380', '+593', '+595',
];
const shortCallingCode = /^\+(?:[17]|20|27|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;
const nationalLengths: Partial<Record<string, readonly [min: number, max: number]>> = {
  '+376': [6, 6],
};

function joinPhone(code: string, national: string, stripTrunk: boolean) {
  const local = stripTrunk ? national.replace(/^0/, '') : national;
  const e164Max = 16 - code.length;
  const [min, max] = nationalLengths[code] ?? [callingCodes.has(code) ? 7 : 4, e164Max];
  return local.length >= min && local.length <= Math.min(max, e164Max) ? code + local : null;
}

export function normalizePhone(code: unknown, number: unknown) {
  if (typeof code !== 'string' || (code !== otherPhoneCode && !callingCodes.has(code)) || typeof number !== 'string' || number.length > 30
    || !/^\+?[0-9().\s\p{Pd}]+$/u.test(number.trim())) return null;
  const raw = number.trim();
  const digits = raw.replace(/[^+0-9]/g, '');
  if (digits.startsWith('+')) {
    if (!/^\+[1-9]/.test(digits)) return null;
    const prefix = digits.match(shortCallingCode)?.[0] ?? digits.slice(0, 4);
    const marker = raw.match(/^(\+[1-9][0-9]{0,2})[\s\p{Pd}]*\(0\)/u);
    return joinPhone(prefix, digits.slice(prefix.length), (marker?.[1] === prefix && prefix !== '+39')
      || trunkZeroCodes.includes(prefix));
  }
  if (code === otherPhoneCode) return null;
  return joinPhone(code, digits, trunkZeroCodes.includes(code));
}
