import { ensureDatabase, sendPendingOfferDigest } from '../db/data';

const worker = {
  async fetch(request: Request) {
    const body = await request.json() as Record<string, unknown>;
    try {
      await ensureDatabase();
      if (body.action === 'digest') return Response.json(await sendPendingOfferDigest());
      return Response.json({ error: 'unknown' }, { status: 400 });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : 'Error' }, { status: 400 });
    }
  },
};

export default worker;
