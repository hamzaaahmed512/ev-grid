import { platformSession, platformFailure } from '@/lib/platform-server';
import { json, readBody } from '@/lib/partner-server';
export async function POST(request: Request) {
  try {
    const { client } = await platformSession(request); const body = await readBody(request);
    if (!Number.isInteger(body.basisPoints) || body.basisPoints < 0 || body.basisPoints > 10000) return json({ error: 'Commission must be between 0 and 10000 basis points.' }, 400);
    const result = await client.rpc('configure_marketplace_commission', { basis_points: body.basisPoints });
    if (result.error) throw result.error; return json({ saved: true });
  } catch (error) { return platformFailure(error, 'admin'); }
}
