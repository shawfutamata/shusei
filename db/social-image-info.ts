// 公開済みブログの OGP 用。画像を展開せず先頭のみから実寸と形式を得る。
export const SOCIAL_IMAGE_HEADER_LIMIT = 256 * 1024;
type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type SocialImageInfo = { mime: ImageMime; width?: number; height?: number };
const dimensions = (mime: ImageMime, width: number, height: number): SocialImageInfo =>
  Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
    ? { mime, width, height } : { mime };

export function socialImageHeader(bytes: Uint8Array): SocialImageInfo | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, value: string) =>
    offset + value.length <= bytes.length && [...value].every((c, i) => bytes[offset + i] === c.charCodeAt(0));
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b)) {
    const mime = 'image/png';
    return bytes.length >= 33 && v.getUint32(8) === 13 && ascii(12,'IHDR')
      ? dimensions(mime,v.getUint32(16),v.getUint32(20)) : { mime };
  }
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    const mime = 'image/jpeg';
    const sof = new Set([0xC0,0xC1,0xC2,0xC3,0xC5,0xC6,0xC7,0xC9,0xCA,0xCB,0xCD,0xCE,0xCF]);
    let i = 2;
    while (i < bytes.length && bytes[i] === 0xff) {
      while (bytes[i] === 0xff) i++;
      const marker = bytes[i++];
      if (marker === undefined || marker === 0xDA || marker === 0xD9 || marker === 0) break;
      if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
      if (i + 2 > bytes.length) break;
      const size = v.getUint16(i);
      if (size < 2 || i + size > bytes.length) break;
      if (sof.has(marker) && size >= 8) {
        const count=bytes[i+7];
        if (count > 0 && size === 8 + 3*count) return dimensions(mime,v.getUint16(i+5),v.getUint16(i+3));
        break;
      }
      i += size;
    }
    return { mime };
  }
  if (bytes.length >= 12 && ascii(0,'RIFF') && ascii(8,'WEBP')) {
    const mime = 'image/webp', end = 8 + v.getUint32(4,true);
    if (end < 20) return {mime};
    let i = 12;
    while (i + 8 <= Math.min(end,bytes.length)) {
      const size = v.getUint32(i+4,true), p = i+8;
      if (p + size > end) break;
      // VP8X/VP8/VP8L の寸法は画像データの冒頭にある。チャンク本体は読み込まない。
      if (ascii(i,'VP8X') && size === 10 && p+10 <= bytes.length) {
        const le24 = (at: number) => bytes[at] | (bytes[at+1] << 8) | (bytes[at+2] << 16);
        return dimensions(mime,1+le24(p+4),1+le24(p+7));
      }
      if (ascii(i,'VP8 ') && size >= 10 && p+10 <= bytes.length && !(bytes[p]&1)
        && bytes[p+3] === 0x9d && bytes[p+4] === 0x01 && bytes[p+5] === 0x2a)
        return dimensions(mime,v.getUint16(p+6,true)&0x3fff,v.getUint16(p+8,true)&0x3fff);
      if (ascii(i,'VP8L') && size >= 5 && p+5 <= bytes.length && bytes[p] === 0x2f) {
        const bits=v.getUint32(p+1,true);
        if ((bits >>> 29) === 0) return dimensions(mime,1+(bits&0x3fff),1+((bits>>>14)&0x3fff));
      }
      i=p+size+(size&1);
    }
    return {mime};
  }
  return null;
}
