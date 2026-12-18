// 通常の書き込みで使い回す旧式キーは、自動で再削除しない。
// UUIDを使う新世代の既知の置き場でも、D1の現役参照を必ず確認する。
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const immutableKeys = [
  new RegExp(`^(?:member-photos|request-images|request-thumbs|request-videos|ad-images|business-card-images|message-images)/[^/]+/admin-${uuid}$`, 'i'),
  new RegExp(`^(?:member-photos|ad-images)/[^/]+/update-${uuid}$`, 'i'),
  new RegExp(`^(?:request-images|request-thumbs)/[^/]+/update-${uuid}/[0-9]+$`, 'i'),
];


export function isRetryableMediaKey(key: string) {
  return immutableKeys.some((pattern) => pattern.test(key));
}
