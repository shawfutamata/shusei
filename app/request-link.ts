/** The URL uses the existing opaque post ID, never an internal management number. */
export function requestLinkPath(value: unknown) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)
    ? `/?request=${encodeURIComponent(value)}` : '';
}

export function requestLinkUrl(value: unknown) {
  const path = requestLinkPath(value);
  return path ? `https://tasuki.club${path}` : '';
}
