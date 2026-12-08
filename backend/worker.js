// Backend de pagos para Mi Argentina (Cloudflare Worker)
// Flujo: transferencia a CVU/alias -> el usuario carga comprobante ->
// el admin aprueba manualmente -> la app desbloquea el DNI.
//
// Endpoints:
//   POST /submit {email, alias, operation, note}  -> guarda pago pendiente + avisa
//   GET  /pending?key=ADMIN_KEY                   -> lista pendientes
//   POST /approve {key, id}                       -> aprueba y marca paid
//   GET  /status?email=                           -> {paid, pending}
//
// Secrets/env (wrangler secret put):
//   ADMIN_KEY   clave secreta tuya para /pending y /approve
// Opcionales para avisos (los que configures se usan):
//   TG_BOT_TOKEN + TG_CHAT_ID   -> mensaje a grupo de Telegram
//   NTFY_TOPIC                 -> push a ntfy.sh
// KV namespace binding: PAID

function cors(res){
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return res;
}
function json(obj, status = 200){
  return cors(new Response(JSON.stringify(obj), {status, headers:{'Content-Type':'application/json'}}));
}
function notify(env, text){
  const jobs = [];
  if (env.TG_BOT_TOKEN && env.TG_CHAT_ID){
    jobs.push(fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({chat_id: env.TG_CHAT_ID, text, parse_mode:'HTML'})
    }).catch(() => {}));
  }
  if (env.NTFY_TOPIC){
    jobs.push(fetch(`https://ntfy.sh/${encodeURIComponent(env.NTFY_TOPIC)}`, {
      method:'POST', headers:{Title:'Mi Argentina - Pago pendiente'}, body: text
    }).catch(() => {}));
  }
  return Promise.allSettled(jobs);
}
async function pendingList(env){
  const out = [];
  let cursor;
  do {
    const page = await env.PAID.list({prefix:'pending:', cursor, limit:100});
    for (const k of page.keys){
      const v = await env.PAID.get(k.name, 'json');
      if (v) out.push({...v, id:k.name.slice(8)});
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out.sort((a,b)=>a.ts-b.ts);
}

export default {
  async fetch(request, env){
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return cors(new Response(null, {status:204}));
    try {
      // POST /submit {email, alias, operation?, note?}
      if (url.pathname === '/submit' && request.method === 'POST'){
        const body = await request.json().catch(() => ({}));
        const email = String(body.email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:'email invalido'}, 400);
        const id = crypto.randomUUID();
        const rec = {
          email,
          alias: String(body.alias || '').slice(0,120),
          operation: String(body.operation || '').slice(0,120),
          note: String(body.note || '').slice(0,300),
          ts: Date.now()
        };
        await env.PAID.put(`pending:${id}`, JSON.stringify(rec));
        await env.PAID.put(`pendemail:${email}`, id);
        notify(env, `💰 <b>Pago pendiente</b>\nEmail: ${email}\nAlias: ${rec.alias || '-'}\nOperación: ${rec.operation || '-'}\nNota: ${rec.note || '-'}`);
        return json({ok:true});
      }

      // GET /pending?key= -> lista de pagos pendientes
      if (url.pathname === '/pending' && request.method === 'GET'){
        if (url.searchParams.get('key') !== env.ADMIN_KEY) return json({error:'no autorizado'}, 401);
        return json({pending: await pendingList(env)});
      }

      // POST /approve {key, id} -> marca paid:<email>
      if (url.pathname === '/approve' && request.method === 'POST'){
        const body = await request.json().catch(() => ({}));
        if (body.key !== env.ADMIN_KEY) return json({error:'no autorizado'}, 401);
        const raw = await env.PAID.get(`pending:${body.id}`, 'json');
        if (!raw) return json({error:'pendiente no encontrado'}, 404);
        await env.PAID.put(`paid:${raw.email}`, JSON.stringify({paid:true, ts:Date.now(), ref:body.id}));
        await env.PAID.delete(`pending:${body.id}`);
        await env.PAID.delete(`pendemail:${raw.email}`);
        return json({ok:true, email:raw.email});
      }

      // GET /status?email= -> {paid, pending}
      if (url.pathname === '/status' && request.method === 'GET'){
        const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
        if (!email) return json({paid:false, pending:false}, 400);
        const paid = await env.PAID.get(`paid:${email}`);
        const pendId = await env.PAID.get(`pendemail:${email}`);
        const pend = pendId ? await env.PAID.get(`pending:${pendId}`) : null;
        return json({paid: !!paid, pending: !!pend});
      }

      return json({error:'not found'}, 404);
    } catch(e){
      return json({error:String(e && e.message || e)}, 500);
    }
  }
};
