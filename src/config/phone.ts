export const phoneCountries = [
  ['ES', '34'], ['PT', '351'], ['FR', '33'], ['GB', '44'], ['IT', '39'], ['DE', '49'],
  ['AR', '54'], ['AT', '43'], ['BE', '32'], ['BO', '591'], ['BR', '55'], ['CA', '1'],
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

export function normalizePhone(code: unknown, number: unknown) {
  if (typeof code !== 'string' || (code !== otherPhoneCode && !callingCodes.has(code)) || typeof number !== 'string' || number.length > 30
    || !/^\+?[0-9().\s\p{Pd}]+$/u.test(number.trim())) return null;
  const raw = number.trim();
  const digits = raw.replace(/[^+0-9]/g, '');
  if (digits.startsWith('+')) {
    const marker = raw.match(/^(\+[1-9][0-9]{0,2})[\s\p{Pd}]*\(0\)/u);
    if (marker && marker[1] !== '+39') {
      const national = raw.slice(marker[0].length).replace(/\D/g, '');
      const international = marker[1] + national;
      return /^\+[1-9][0-9]{6,14}$/.test(international) ? international : null;
    }
    const trunkCode = trunkZeroCodes.find(prefix => digits.startsWith(prefix));
    const international = trunkCode ? trunkCode + digits.slice(trunkCode.length).replace(/^0/, '') : digits;
    return /^\+[1-9][0-9]{6,14}$/.test(international) ? international : null;
  }
  if (code === otherPhoneCode) return null;
  const local = trunkZeroCodes.includes(code) ? digits.replace(/^0/, '') : digits;
  return /^[0-9]{7,}$/.test(local) && code.length + local.length <= 16 ? code + local : null;
}
