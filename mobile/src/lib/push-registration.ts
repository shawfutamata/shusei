type Entry = { token: string; ownerId: string; pending: boolean };
type Registry = { entries: Entry[]; legacy?: string };
type Actions = {
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
  save: (token: string, platform: string, ownerId: string) => Promise<unknown>;
  remove: (token: string, ownerId: string) => Promise<unknown>;
};

/** Only an Expo device token, not an account credential, is retained for a retry. */
export function createPushRegistry(actions: Actions) {
  let previous: Promise<unknown> = Promise.resolve();
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const next = previous.then(task, task);
    previous = next.catch(() => undefined);
    return next;
  }
  async function read(): Promise<Registry> {
    const value = await actions.read();
    if (!value) return { entries: [] };
    if (/^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/.test(value)) return { entries: [], legacy: value };
    const result = JSON.parse(value) as Registry;
    if (!Array.isArray(result.entries)) throw new Error('端末の通知設定を確認できません。');
    return result;
  }
  async function write(registry: Registry) {
    await actions.write(registry.entries.length || registry.legacy ? JSON.stringify(registry) : null);
  }
  async function retry(registry: Registry, ownerId: string) {
    for (const entry of registry.entries.filter((e) => e.pending && e.ownerId === ownerId)) {
      await actions.remove(entry.token, ownerId);
      registry.entries = registry.entries.filter((e) => e !== entry);
      await write(registry);
    }
  }
  return {
    enabled: (ownerId: string) => serial(async () => {
      const registry = await read();
      return Boolean(registry.legacy || registry.entries.some(e => e.ownerId === ownerId && !e.pending));
    }),
    pending: (ownerId: string) => serial(async () => (await read()).entries.some(e => e.ownerId === ownerId && e.pending)),
    retry: (ownerId: string) => serial(async () => { await retry(await read(), ownerId); }),
    disable: (ownerId?: string) => serial(async () => {
      const registry = await read();
      if (registry.legacy && ownerId) {
        registry.entries.push({ token: registry.legacy, ownerId, pending: true });
        delete registry.legacy;
      }
      for (const entry of registry.entries) if (!ownerId || entry.ownerId === ownerId) entry.pending = true;
      await write(registry); // durable first; logout can then safely proceed
      if (ownerId) await retry(registry, ownerId);
    }),
    enable: (token: string, platform: string, ownerId: string) => serial(async () => {
      const registry = await read();
      // An ambiguous network failure may have committed the registration. Keep a
      // pending record before the request, and replace it only on acknowledged success.
      registry.entries = registry.entries.filter(e => !(e.token === token && e.ownerId === ownerId));
      registry.entries.push({ token, ownerId, pending: true });
      await write(registry);
      await actions.save(token, platform, ownerId);
      // Server upsert transfers this exact token to the current member. No stale
      // pending retry may subsequently delete the new owner's subscription.
      registry.entries = registry.entries.filter(e => e.token !== token);
      registry.entries.push({ token, ownerId, pending: false });
      if (registry.legacy === token) delete registry.legacy;
      // Token rotation: old tokens are separately removed only for this owner.
      for (const entry of registry.entries) if (entry.ownerId === ownerId && entry.token !== token) entry.pending = true;
      await write(registry);
      await retry(registry, ownerId).catch(() => undefined);
    }),
  };
}
