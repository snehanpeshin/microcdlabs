const limits = {name:120,email:254,organization:180,projectType:200,description:4000,context:2000,developmentStage:200,nextStep:300,consultationSource:80};
const reply = (status,id) => Response.json({accepted:status===201,id},{status,headers:{'Cache-Control':'no-store'}});
export async function onRequestPost({request,env}) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply(403);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return reply(415);
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > 90000) return reply(413);
  const form = new URLSearchParams(await request.text());
  const kind = form.get('form-name');
  if (!['consultation','quote'].includes(kind) || form.get('website')) return reply(400);
  const fields = {};
  for (const [key,max] of Object.entries(limits)) {
    const value = (form.get(key)||'').trim();
    if (value.length > max) return reply(400);
    fields[key] = value;
  }
  if (!fields.name || !fields.projectType || !fields.description || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.email)) return reply(400);
  const id = crypto.randomUUID();
  try {
    const saved = await env.ENQUIRIES.prepare(
      'INSERT INTO enquiries (id,kind,email,details) VALUES (?,?,?,?)'
    ).bind(id,kind,fields.email,JSON.stringify(fields)).run();
    if (saved.success && saved.meta.changes === 1) return reply(201,id);
  } catch { /* Never log submitted customer details. */ }
  return reply(503);
}
