// Backend de pagos para Mi Argentina (Cloudflare Worker)
// Endpoints:
//   POST /create   { email }            -> { init_point }  (crea preferencia MP)
//   GET  /status?email=                 -> { paid: bool }  (estado del pago unico)
//   GET  /verify?payment_id=            -> { paid: bool }  (verifica un pago y lo marca)
//   ANY  /webhook                       <- Mercado Pago IPN (marca pagado si approved)
//
// Secrets/env requeridos (wrangler.toml + `wrangler secret put`):
//   MP_TOKEN   Access token de produccion de Mercado Pago
//   APP_URL    URL publica de la app, ej https://usuario.github.io/miargentina/
//   PAID       KV namespace binding (guarda email -> "1" cuando pago)

const MP_API = 'https://api.mercadopago.com';
const PRICE_ARS = 7500;

function cors(res){
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return res;
}
function json(obj, status = 200){
  return cors(new Response(JSON.stringify(obj), {status, headers:{'Content-Type':'application/json'}}));
}
async function mpFetch(path, token, opts = {}){
  const res = await fetch(MP_API + path, {
    ...opts,
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {})}
  });
  return res.json().catch(() => null);
}
function paymentIdFrom(url, body){
  const q = url.searchParams;
  return q.get('data.id') || q.get('payment_id') || q.get('id') || (body && (body.data && body.data.id || body.id)) || null;
}
async function markIfApproved(env, paymentId){
  if (!paymentId) return {paid:false};
  const pay = await mpFetch(`/v1/payments/${paymentId}`, env.MP_TOKEN);
  if (!pay) return {paid:false};
  if (pay.status === 'approved' || pay.status === 'accredited'){
    const email = String(pay.external_reference || pay.payer && pay.payer.email || '').toLowerCase();
    if (email){ await env.PAID.put(`paid:${email}`, JSON.stringify({paid:true, payment_id:String(paymentId), ts:Date.now()})); return {paid:true, email}; }
  }
  return {paid:false, status:pay.status};
}

export default {
  async fetch(request, env){
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return cors(new Response(null, {status:204}));
    try {
      // POST /create {email} -> {init_point}
      if (url.pathname === '/create' && request.method === 'POST'){
        const body = await request.json().catch(() => ({}));
        const email = String(body.email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:'email invalido'}, 400);
        if (!env.MP_TOKEN || !env.APP_URL) return json({error:'backend no configurado'}, 500);
        const appUrl = env.APP_URL.replace(/\/$/, '');
        const pref = await mpFetch('/checkout/preferences', env.MP_TOKEN, {method:'POST', body: JSON.stringify({
          items: [{
            id: 'dni-forever',
            title: 'Mi Argentina - DNI digital (pago unico)',
            description: 'Acceso de por vida al DNI digital',
            quantity: 1,
            unit_price: PRICE_ARS,
            currency_id: 'ARS'
          }],
          external_reference: email,
          payer: {email},
          back_urls: {
            success: `${appUrl}/?mp=back`,
            pending: `${appUrl}/?mp=back`,
            failure: `${appUrl}/?mp=back`
          },
          auto_return: 'approved',
          notification_url: `${url.origin}/webhook`,
          statement_descriptor: 'MIARGENTINA',
          expires: false
        })});
        if (!pref || !pref.init_point) return json({error:'no se pudo crear el pago', detail:pref}, 502);
        return json({init_point: pref.init_point, preference_id: pref.id});
      }

      // GET /status?email= -> {paid}
      if (url.pathname === '/status' && request.method === 'GET'){
        const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
        if (!email) return json({paid:false}, 400);
        const raw = await env.PAID.get(`paid:${email}`);
        return json({paid: !!raw});
      }

      // GET /verify?payment_id= -> consulta MP y marca si approved
      if (url.pathname === '/verify' && request.method === 'GET'){
        const pid = url.searchParams.get('payment_id');
        const r = await markIfApproved(env, pid);
        return json(r);
      }

      // /webhook <- notificaciones de Mercado Pago (IPN)
      if (url.pathname === '/webhook'){
        let body = null;
        if (request.method === 'POST') body = await request.json().catch(() => null);
        const type = url.searchParams.get('type') || url.searchParams.get('topic') || (body && body.type) || '';
        const pid = paymentIdFrom(url, body);
        if (type === 'payment' || type === 'payments' || (!type && pid)){
          await markIfApproved(env, pid);
        }
        return new Response('ok', {status:200});
      }

      return json({error:'not found'}, 404);
    } catch(e){
      return json({error:String(e && e.message || e)}, 500);
    }
  }
};
