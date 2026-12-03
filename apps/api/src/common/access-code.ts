import * as crypto from 'crypto';

const ACCESS_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateAccessCode(length = 10): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ACCESS_CODE_ALPHABET[crypto.randomInt(0, ACCESS_CODE_ALPHABET.length)];
  }
  return code;
}
