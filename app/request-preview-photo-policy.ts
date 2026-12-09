type ApprovedPreviewPhoto = { imageVersion: number; sha256: string; alt: string };

// One poster-approved photo, not a public setting for other uploads.
const approved = new Map<string, ApprovedPreviewPhoto>([
  ['3ae7b3cf-b3f4-4553-a743-75a5813debf1', {
    imageVersion: 1796790166329,
    sha256: 'c9bb99104bf920a9b66e2c0e082e44ca1dcc3d278ea7bbbcb8dedeeddd568b55',
    alt: '家具の組み立て案件の参考写真',
  }],
]);

export function approvedPreviewPhotoFor(id: string, version: number, count: number) {
  const photo = approved.get(id);
  return count > 0 && version > 0 && photo?.imageVersion === version ? photo : null;
}

// Keep the original JPEG samples and quantization tables. Omit EXIF, XMP, IPTC, and comments.
export function publicPreviewJpeg(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length < 6 || bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
    bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return null;
  const output = new Uint8Array(bytes.length);
  output.set(bytes.subarray(0, 2));
  let written = 2;
  for (let offset = 2; offset + 4 < bytes.length;) {
    if (bytes[offset] !== 0xff) return null;
    const mark = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length - 2) return null;
    if (mark === 0xda) {
      for (let i = end; i < bytes.length - 2; i++) {
        if (bytes[i] !== 0xff) continue;
        const code = bytes[++i];
        if (code !== 0x00 && (code < 0xd0 || code > 0xd7)) return null;
      }
      output.set(bytes.subarray(offset), written);
      return output.subarray(0, written + bytes.length - offset);
    }
    if (mark === 0xe0 || mark === 0xe2 || mark === 0xee || (mark < 0xe0 && mark >= 0xc0)) {
      output.set(bytes.subarray(offset, end), written);
      written += end - offset;
    } else if (!(mark >= 0xe0 && mark <= 0xef) && mark !== 0xfe) return null;
    offset = end;
  }
  return null;
}
