import { env } from 'cloudflare:workers';
import { vault } from '../../../lib/vault.mjs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  return vault(request, env.DB);
}
