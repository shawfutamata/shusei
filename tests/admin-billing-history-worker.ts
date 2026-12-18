import { env } from 'cloudflare:workers';
import { GET } from '../app/api/admin/members/[id]/billing-history/route';

const worker = {
  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/setup') {
      await env.DB.batch([
        env.DB.prepare('CREATE TABLE members (id TEXT PRIMARY KEY, stripe_customer_id TEXT NOT NULL)'),
        env.DB.prepare("INSERT INTO members VALUES ('member-a','cus_valid'), ('member-b','cus_valid'), ('member-c',''), ('member-d','not_a_customer')"),
      ]);
      return Response.json({ status: 'ok' });
    }
    const id = new URL(request.url).pathname.split('/').at(-1) ?? '';
    return GET(request, { params: Promise.resolve({ id }) });
  },
};

export default worker;
