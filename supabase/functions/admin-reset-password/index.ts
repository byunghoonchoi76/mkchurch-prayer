// 성도 비밀번호 초기화 — 관리자만 실행할 수 있습니다.
//
// 앱에서 관리자가 호출하면, 호출자가 정말 관리자인지 서버에서 확인한 뒤
// 해당 성도의 비밀번호를 지정한 임시 비밀번호로 바꿉니다.
// (비밀번호는 복호화 불가라 '열람'은 불가능하므로, 새로 설정하는 방식입니다.)
//
//   supabase.functions.invoke('admin-reset-password', { body: { userId, password } })
//
// 필요 시크릿: (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 는 자동 주입)
// 배포:  Verify JWT 끄고 배포. (본문에서 호출자의 관리자 여부를 직접 확인합니다.)

import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // 1) 호출자 확인 (로그인 토큰)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const caller = token ? (await service.auth.getUser(token)).data.user : null;
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);

  // 2) 호출자가 관리자인지 확인
  const me = await service.from('profiles').select('role').eq('id', caller.id).maybeSingle();
  if (me.error || me.data?.role !== 'admin') return json({ ok: false, error: 'forbidden' }, 403);

  // 3) 입력 확인
  let userId: string | undefined;
  let password: string | undefined;
  try {
    ({ userId, password } = await req.json());
  } catch {
    return json({ ok: false, error: 'bad request' }, 400);
  }
  if (!userId) return json({ ok: false, error: 'userId required' }, 400);
  if (typeof password !== 'string' || password.length < 6) {
    return json({ ok: false, error: '비밀번호는 6자 이상이어야 합니다.' }, 400);
  }

  // 4) 비밀번호 변경 (이메일 확인 상태는 건드리지 않음)
  const upd = await service.auth.admin.updateUserById(userId, { password });
  if (upd.error) return json({ ok: false, error: upd.error.message }, 500);

  return json({ ok: true });
});
