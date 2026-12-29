// PROTOTYPE, throwaway (#2386 part 1, ADR 0016). Not production code.
//
// Question: can Keycloak issue a token that only works for the MCP endpoint, and can our server
// exchange it for one Hasura accepts, with the person's own roles?
//
//   docker compose up -d --build db_hasura keycloak hasura
//   node keycloak/prototype-mcp-token/run.mjs
//
// Creates clients named prototype-* in the LOCAL realm and deletes them at the end.
import crypto from 'node:crypto';

const KC = 'http://localhost:28080';
const REALM = `${KC}/realms/edu-hub`;
const ADMIN = `${KC}/admin/realms/edu-hub`;
const HASURA = 'http://localhost:8080/v1/graphql';
const NS = 'https://hasura.io/jwt/claims';
const CLAUDE = 'prototype-claude-code'; // what Claude Code logs in with
const SERVER = 'prototype-mcp-server'; // what /api/mcp exchanges with
const APP_PUBLIC = 'prototype-app-public'; // `hasura` as a PUBLIC client, as in imports/edu-hub-realm.json
const SECRET = 'prototype-secret';
const REDIRECT = 'http://localhost:53682/callback';
const APP_REDIRECT = 'http://localhost:5000/api/auth/callback/keycloak';

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const claims = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url'));
const same = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());
const show = (label, jwt) => {
  const { azp, aud, scope, resource_access, realm_access, [NS]: hasura, exp, iat } = claims(jwt);
  console.log(`    ${label}:`, JSON.stringify({ azp, aud, scope, resource_access, realm_access, hasura, lives: exp - iat }));
};
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
};
const section = (t) => console.log(`\n== ${t}`);

const form = async (url, params, headers = {}) => {
  const r = await fetch(url, { method: 'POST', body: new URLSearchParams(params), headers });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 200) }; }
  return { status: r.status, ...body };
};
const token = (params) => form(`${REALM}/protocol/openid-connect/token`, params);
const err = (r) => `${r.status} ${r.error ?? ''} ${r.error_description ?? ''}`.trim();

// ---- admin API ----
let adminToken;
const admin = async (method, path, body) => {
  const r = await fetch(`${ADMIN}${path}`, {
    method,
    headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error(`${method} ${path}: ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
};
const adminLogin = async () => {
  const r = await form(`${KC}/realms/master/protocol/openid-connect/token`, {
    grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: 'admin',
  });
  if (!r.access_token) throw new Error(`admin login: ${JSON.stringify(r)}`);
  adminToken = r.access_token;
};
const clientByName = async (clientId) => (await admin('GET', `/clients?clientId=${clientId}`))[0];
const removeClients = async () => {
  for (const c of [CLAUDE, SERVER, APP_PUBLIC]) {
    const found = await clientByName(c);
    if (found) await admin('DELETE', `/clients/${found.id}`);
  }
};

// ---- a browser login: authorization code + PKCE through the real login form ----
const login = async ({ clientId, redirect, scope, username, secret, password = 'dev', jar = new Map(), extra = {} }) => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const go = async (url, init = {}) => {
    const r = await fetch(url, {
      ...init, redirect: 'manual',
      headers: { ...init.headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
    });
    for (const c of r.headers.getSetCookie()) {
      const [, k, v] = c.match(/^([^=]+)=([^;]*)/);
      jar.set(k, v);
    }
    return r;
  };
  const page = await go(`${REALM}/protocol/openid-connect/auth?${new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code', scope, state: 'x',
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...extra,
  })}`);
  const finish = (location) => {
    const code = new URL(location ?? 'http://none').searchParams.get('code');
    return code && token({
      grant_type: 'authorization_code', client_id: clientId, code, redirect_uri: redirect, code_verifier: verifier, ...extra,
      ...(secret && { client_secret: secret }),
    });
  };
  const viaSso = page.status === 302 && finish(page.headers.get('location'));
  if (viaSso) return { ...(await viaSso), sso: true };
  const html = await page.text();
  if (page.status !== 200) {
    return { status: page.status, error: page.headers.get('location') ?? html.match(/instruction">([^<]*)/)?.[1] ?? 'refused' };
  }
  const action = html.match(/action="([^"]+login-actions\/authenticate[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  if (!action) throw new Error(`no login form for ${clientId}`);
  const done = await go(action, { method: 'POST', body: new URLSearchParams({ username, password, credentialId: '' }) });
  const tokens = finish(done.headers.get('location'));
  if (!tokens) throw new Error(`login ${username}: ${done.status} ${done.headers.get('location')}`);
  return tokens;
};
const claudeLogin = (username, scope = 'openid offline_access', more = {}) =>
  login({ clientId: CLAUDE, redirect: REDIRECT, scope, username, ...more });

const EXCHANGE = {
  grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
  subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
};
const exchange = (subject, extra = {}) =>
  token({ ...EXCHANGE, client_id: SERVER, client_secret: SECRET, subject_token: subject, ...extra });

const hasura = async (jwt, role, query = '{ User { id email } }') => {
  const r = await fetch(HASURA, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${jwt}`, ...(role && { 'x-hasura-role': role }) },
    body: JSON.stringify({ query }),
  });
  const b = await r.json();
  return b.errors ? { refused: `${b.errors[0].extensions?.code}: ${b.errors[0].message}` } : { data: b.data };
};

const setup = async () => {
  await removeClients();
  const app = await clientByName('hasura');
  const mappers = app.protocolMappers.map(({ id, ...m }) => m);
  const off = { standardFlowEnabled: false, implicitFlowEnabled: false, directAccessGrantsEnabled: false, serviceAccountsEnabled: false };

  // The MCP server: never logs anybody in, only exchanges. It carries the same x-hasura-* mappers as
  // `hasura`, because the exchanged token is built from the REQUESTER's mappers.
  await admin('POST', '/clients', {
    clientId: SERVER, protocol: 'openid-connect', publicClient: false, secret: SECRET, ...off,
    fullScopeAllowed: false, defaultClientScopes: ['basic'], optionalClientScopes: [], protocolMappers: mappers,
    attributes: { 'standard.token.exchange.enabled': 'true' },
  });
  const server = await clientByName(SERVER);
  await admin('POST', `/clients/${server.id}/scope-mappings/clients/${app.id}`, await admin('GET', `/clients/${app.id}/roles`));

  // Claude Code: public, PKCE, no role scope, no x-hasura-* mappers; only the audience of the MCP server.
  await admin('POST', '/clients', {
    clientId: CLAUDE, protocol: 'openid-connect', publicClient: true, ...off, standardFlowEnabled: true,
    redirectUris: ['http://localhost:53682/callback', 'http://127.0.0.1/callback'], webOrigins: [], fullScopeAllowed: false,
    defaultClientScopes: ['basic'], optionalClientScopes: ['offline_access'],
    attributes: { 'pkce.code.challenge.method': 'S256', 'access.token.lifespan': '4', 'client.offline.session.idle.timeout': String(30 * 86400) },
    protocolMappers: [{
      name: 'mcp-audience', protocol: 'openid-connect', protocolMapper: 'oidc-audience-mapper',
      config: { 'included.client.audience': SERVER, 'access.token.claim': 'true', 'id.token.claim': 'false' },
    }],
  });

  const { id, secret, clientId, protocolMappers, ...rest } = app;
  await admin('POST', '/clients', { ...rest, clientId: APP_PUBLIC, publicClient: true, protocolMappers: mappers });
  return app;
};

const main = async () => {
  await adminLogin();
  const app = await setup();
  const appSecret = (await admin('GET', `/clients/${app.id}/client-secret`)).value;
  const appLogin = (username, more = {}) =>
    login({ clientId: 'hasura', secret: appSecret, redirect: APP_REDIRECT, scope: 'openid', username, ...more });

  section('1. The token Claude Code gets');
  const users = ['user', 'instructor', 'orgadmin', 'admin'].map((u) => `${u}@example.com`);
  const T = {};
  await Promise.all(users.map(async (u) => { T[u] = { mcp: await claudeLogin(u), app: await appLogin(u) }; }));
  show('Claude Code, admin', T['admin@example.com'].mcp.access_token);
  show('EduHub login, admin', T['admin@example.com'].app.access_token);

  section('2. Hasura and the rest of Keycloak refuse it');
  for (const role of [undefined, 'user', 'admin', 'anonymous']) {
    const r = await hasura(T['admin@example.com'].mcp.access_token, role);
    check(`Hasura refuses the MCP token (role header: ${role ?? 'none'})`, !!r.refused, r.refused);
  }
  const idt = await hasura(T['admin@example.com'].mcp.id_token);
  check('Hasura refuses the MCP client\'s ID token', !!idt.refused, idt.refused);
  const control = await hasura(T['admin@example.com'].app.access_token, 'admin', '{ User_aggregate { aggregate { count } } }');
  check('control: Hasura accepts the ordinary token', !!control.data, JSON.stringify(control));
  for (const [n, url] of [['account API', `${REALM}/account/`], ['admin API', `${ADMIN}/users`]]) {
    const r = await fetch(url, { headers: { authorization: `Bearer ${T['admin@example.com'].mcp.access_token}`, accept: 'application/json' } });
    check(`Keycloak ${n} refuses the MCP token`, r.status === 401 || r.status === 403, `${r.status}`);
  }

  section('3. The server exchanges it, with the person\'s own roles');
  for (const u of users) {
    const t0 = performance.now();
    const x = await exchange((await claudeLogin(u)).access_token);
    const ms = Math.round(performance.now() - t0);
    if (!x.access_token) { check(`exchange for ${u}`, false, err(x)); continue; }
    if (u === 'orgadmin@example.com') show('exchanged, orgadmin', x.access_token);
    const got = claims(x.access_token)[NS], want = claims(T[u].app.access_token)[NS];
    check(`${u}: same Hasura claims as an EduHub login`,
      same(got?.['x-hasura-allowed-roles'], want['x-hasura-allowed-roles']) && got['x-hasura-user-id'] === want['x-hasura-user-id'],
      `${got?.['x-hasura-allowed-roles']}; login+exchange ${ms} ms; refresh token returned: ${!!x.refresh_token}`);
    const [a, b] = await Promise.all([hasura(x.access_token, 'user'), hasura(T[u].app.access_token, 'user')]);
    check(`${u}: same rows from Hasura`, !!a.data && JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a).slice(0, 110));
    if (u !== 'admin@example.com') {
      const e = await hasura(x.access_token, 'admin');
      check(`${u}: can't ask for role admin`, !!e.refused, e.refused);
    }
  }

  section('4. Ordinary EduHub tokens are refused by the MCP server');
  const ord = await exchange(T['admin@example.com'].app.access_token);
  check('exchange refuses an EduHub token', !ord.access_token, err(ord));

  section('5. Ways round it (holding everything Claude Code holds)');
  const held = await claudeLogin('admin@example.com');
  const tryIt = async (name, params) => {
    const r = await token(params);
    const h = r.access_token && (await hasura(r.access_token, 'user'));
    check(name, !h?.data, r.access_token ? `GOT A TOKEN ${JSON.stringify(claims(r.access_token)[NS] ?? 'without hasura claims')}` : err(r));
  };
  const fresh = async () => (await claudeLogin('admin@example.com')).access_token;
  for (const audience of [undefined, 'hasura', SERVER, APP_PUBLIC]) {
    await tryIt(`Claude Code exchanges for itself, audience ${audience ?? 'none'}`,
      { ...EXCHANGE, client_id: CLAUDE, subject_token: await fresh(), ...(audience && { audience }) });
  }
  await tryIt('... poses as the EduHub client if that is public', { ...EXCHANGE, client_id: APP_PUBLIC, subject_token: await fresh() });
  await tryIt('... same, audience hasura', { ...EXCHANGE, client_id: APP_PUBLIC, subject_token: await fresh(), audience: 'hasura' });
  await tryIt('... poses as the MCP server without its secret', { ...EXCHANGE, client_id: SERVER, subject_token: await fresh() });
  await tryIt('... asks to be somebody else (requested_subject)',
    { ...EXCHANGE, client_id: CLAUDE, subject_token: await fresh(), requested_subject: 'orgadmin@example.com' });
  await tryIt('refresh token used at the public EduHub client', { grant_type: 'refresh_token', client_id: APP_PUBLIC, refresh_token: held.refresh_token });
  await tryIt('refresh asking for more scopes', { grant_type: 'refresh_token', client_id: CLAUDE, refresh_token: held.refresh_token, scope: 'openid roles profile email' });
  const wide = await claudeLogin('admin@example.com', 'openid roles profile email offline_access').catch((e) => ({ error: e.message, status: '' }));
  const wideH = wide.access_token && (await hasura(wide.access_token, 'user'));
  check('login asking for more scopes', !wideH?.data, wide.access_token ? `scope ${claims(wide.access_token).scope}` : err(wide));

  section('6. Staying logged in');
  const s = await claudeLogin('orgadmin@example.com');
  console.log(`    refresh_expires_in at login: ${s.refresh_expires_in} s (${s.refresh_expires_in / 86400} days, set on the client; the dev realm itself has 99)`);
  await sleep(5);
  const late = await exchange(s.access_token);
  check('an expired MCP token is not exchanged', !late.access_token, err(late));
  const refresh = (rt) => token({ grant_type: 'refresh_token', client_id: CLAUDE, refresh_token: rt });
  const r1 = await refresh(s.refresh_token);
  const x1 = r1.access_token && (await exchange(r1.access_token));
  check('after a refresh, exchange works again', !!x1?.access_token && !!(await hasura(x1.access_token, 'org_admin')).data, x1 ? err(x1) : err(r1));
  console.log(`    refresh_expires_in after 5 s and a refresh: ${r1.refresh_expires_in} s`);
  const uid = claims(T['orgadmin@example.com'].app.access_token)[NS]['x-hasura-user-id'];
  const sessions = async () => (await admin('GET', `/users/${uid}/sessions`)).map((x) => Object.values(x.clients).join('+'));
  const stillWorks = async (rt) => {
    const r = await refresh(rt);
    const x = r.access_token && (await exchange(r.access_token));
    return { ok: !!x?.access_token && !!(await hasura(x.access_token, 'org_admin')).data, why: x ? err(x) : err(r) };
  };

  // Signed in to EduHub in the browser first, then connects Claude Code in the same browser.
  const jar = new Map();
  const browser = await appLogin('orgadmin@example.com', { jar });
  const viaSso = await claudeLogin('orgadmin@example.com', undefined, { jar });
  check('already signed in to EduHub: Claude Code connects without a password', viaSso.sso === true && !!viaSso.refresh_token);
  const before = await sessions();
  // Same call as pages/api/auth/logout.ts ends up making: end the browser's session.
  await fetch(`${REALM}/protocol/openid-connect/logout?${new URLSearchParams({ id_token_hint: browser.id_token })}`, {
    redirect: 'manual', headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
  });
  const after = await sessions();
  const appDead = await token({ grant_type: 'refresh_token', client_id: 'hasura', client_secret: appSecret, refresh_token: browser.refresh_token });
  check('control: logging out of EduHub ended that browser session', !appDead.access_token && after.length < before.length,
    `${before.length} -> ${after.length}; ${err(appDead)}`);
  const w = await stillWorks(viaSso.refresh_token);
  check('Claude Code stays connected after logging out of EduHub', w.ok, w.why);
  await admin('POST', `/users/${uid}/logout`);
  const k = await stillWorks(viaSso.refresh_token);
  check('an admin\'s "log out all sessions" disconnects Claude Code', !k.ok, k.why);

  section('7. Rights follow the person');
  const inst = await admin('GET', '/users?username=instructor@example.com&exact=true');
  const role = await admin('GET', `/clients/${app.id}/roles/instructor`);
  const si = await claudeLogin('instructor@example.com');
  const path = `/users/${inst[0].id}/role-mappings/clients/${app.id}`;
  await admin('DELETE', path, [role]);
  try {
    const x = await exchange(si.access_token);
    check('a role taken away is gone at the next exchange', !!x.access_token && !claims(x.access_token)[NS]['x-hasura-allowed-roles'].includes('instructor'),
      x.access_token ? `${claims(x.access_token)[NS]['x-hasura-allowed-roles']}` : err(x));
  } finally {
    await admin('POST', path, [role]);
  }
  const sr = await claudeLogin('instructor@example.com');
  await form(`${REALM}/protocol/openid-connect/revoke`, { client_id: CLAUDE, token: sr.refresh_token, token_type_hint: 'refresh_token' });
  const rr = await refresh(sr.refresh_token), rx = await exchange(sr.access_token);
  check('disconnecting: refresh token is dead', !rr.access_token, err(rr));
  check('disconnecting: unexpired MCP token is dead too', !rx.access_token, err(rx));

  section('8. Is it the supported exchange (V2)? And the `resource` parameter MCP clients send');
  const resource = 'http://localhost:5000/api/mcp';
  const withRes = await claudeLogin('user@example.com', undefined, { extra: { resource } });
  const rx2 = withRes.access_token && (await exchange(withRes.access_token));
  check('login with a resource parameter works', !!rx2?.access_token, withRes.access_token ? `aud ${claims(withRes.access_token).aud}; ${err(rx2)}` : err(withRes));
  const times = [];
  for (let n = 0; n < 10; n++) { const t0 = performance.now(); await exchange(withRes.access_token); times.push(performance.now() - t0); }
  console.log(`    one exchange takes ${Math.round(times.sort((a, b) => a - b)[5])} ms (median of 10, local)`);
  const srv = await clientByName(SERVER);
  const v2 = (on) => admin('PUT', `/clients/${srv.id}`, { ...srv, attributes: { ...srv.attributes, 'standard.token.exchange.enabled': String(on) } });
  await v2(false);
  const noV2 = await exchange(await fresh());
  await v2(true);
  const onV2 = await exchange(await fresh());
  const noV2h = noV2.access_token && (await hasura(noV2.access_token, 'user'));
  console.log(`    with the V2 switch off: ${noV2.access_token ? `still a token, Hasura ${noV2h.data ? 'ACCEPTS' : 'refuses'} it` : err(noV2)}; on again: ${err(onV2)}`);

  section('9. Callback port (Claude Code picks one unless told)');
  for (const uri of ['http://127.0.0.1:41999/callback', 'http://localhost:41999/callback']) {
    const r = await login({ clientId: CLAUDE, redirect: uri, scope: 'openid', username: 'user@example.com' });
    console.log(`    INFO  ${uri}: ${r.access_token ? 'accepted' : `refused (${r.error})`}`);
  }
};

try {
  await main();
} finally {
  if (!process.env.KEEP) { await adminLogin(); await removeClients(); }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? `\nFAILED:\n${failed.map((f) => `  ${f.name}`).join('\n')}` : ''}`);
