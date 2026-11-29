import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const daToken = Deno.env.get('DONATIONALERTS_ACCESS_TOKEN') ?? '';
  if (!daToken) {
    return json(503, { error: 'not_configured', message: 'Оплата DonationAlerts не настроена (нет секрета DONATIONALERTS_ACCESS_TOKEN)' });
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return json(401, { error: 'unauthorized', message: 'Требуется авторизация' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? req.headers.get('apikey') ?? '';

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  const { data: userData } = await userClient.auth.getUser(jwt);
  const user = userData?.user;
  if (!user) return json(401, { error: 'unauthorized', message: 'Сессия недействительна' });

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data: orders } = await admin
    .from('premium_orders')
    .select('*')
    .eq('user_id', user.id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(5);

  if (!orders || orders.length === 0) {
    return json(400, { error: 'no_order', message: 'Нет активного кода оплаты. Сначала создайте код.' });
  }

  const daRes = await fetch('https://donationalerts.com', {
    headers: { Authorization: `Bearer ${daToken}` },
  });
  if (!daRes.ok) {
    return json(502, { error: 'da_error', message: 'Не удалось связаться с DonationAlerts API' });
  }
  const daPayload = await daRes.json();
  const donations: Array<{ id: number; amount: number; currency: string; message?: string }> = daPayload?.data ?? [];

  for (const order of orders) {
    const match = donations.find((d) => {
      const msg = (d.message ?? '').toUpperCase();
      return msg.includes(order.code.toUpperCase()) && Number(d.amount) >= order.amount_rub && d.currency === 'RUB';
    });

    if (match) {
      const { error: updErr } = await admin
        .from('premium_orders')
        .update({ status: 'paid', da_donation_id: String(match.id), paid_at: new Date().toISOString() })
        .eq('id', order.id)
        .eq('status', 'pending');

      if (!updErr) {
        const { data: prof } = await admin.from('profiles').select('premium_until').eq('id', user.id).single();
        const base = prof?.premium_until && new Date(prof.premium_until) > new Date() ? new Date(prof.premium_until) : new Date();
        const nextUntil = new Date(base.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

        await admin.from('profiles').update({ premium_until: nextUntil }).eq('id', user.id);
        return json(200, { ok: true, premium_until: nextUntil });
      }
    }
  }

  return json(200, { ok: false, message: 'Платёж от 250 ₽ с вашим кодом пока не найден. Подождите 10–15 секунд после оплаты и нажмите снова.' });
});
