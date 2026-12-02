const encoder = new TextEncoder();
const sessionSeconds = 7 * 24 * 60 * 60;
const hex = value => Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2,'0')).join('');
const hash = async value => hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2', hash:'SHA-256', salt:encoder.encode(salt), iterations:100000
  },key,256);
  return hex(bits);
}

function sameHash(left,right) {
  let difference = 0;
  for (let i=0; i<left.length; i++) difference |= left.charCodeAt(i)^right.charCodeAt(i);
  return difference === 0;
}

async function query(db, sql, ...values) {
  const [result] = await db.batch([db.prepare(sql).bind(...values)]);
  return result.results[0];
}

function sessionCookie(request, token, maxAge) {
  const secure = new URL(request.url).protocol === 'https:';
  const name = secure ? '__Host-gpa-session' : 'gpa-session';
  return {name,value:name+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'')};
}

async function accountRoute(request, db, path, body, json) {
  const name = sessionCookie(request,'',0).name;
  const token = request.headers.get('Cookie')?.split(';').map(value=>value.trim())
    .find(value=>value.startsWith(name+'='))?.slice(name.length+1);
  const sessionHash = token && /^[a-f0-9]{64}$/.test(token) ? await hash(token) : null;
  if (path === '/api/logout') {
    if (sessionHash) await query(db,'DELETE FROM sessions WHERE token_hash=?',sessionHash);
    return json({signedOut:true},200,{'Set-Cookie':sessionCookie(request,'',0).value});
  }

  if (path === '/api/register' || path === '/api/login') {
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = body?.password;
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username) || typeof password !== 'string' || password.length < 12 || password.length > 128) {
      return json({error:'Use a 3–30 character username with letters, numbers, or underscores and a 12–128 character password.'},400);
    }
    const normalized = username.toLowerCase();
    let account;
    if (path === '/api/register') {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      const derived = await passwordHash(password,salt);
      const id = crypto.randomUUID();
      account = await query(db,`INSERT INTO accounts (id, username, username_key, salt, password_hash)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(username_key) DO NOTHING RETURNING id, username`,id,username,normalized,salt,derived);
      if (!account) return json({error:'That username is already taken.'},409);
    } else {
      const window = Math.floor(Date.now()/600000);
      const attemptKey = await hash(normalized);
      const attempt = await query(db,`INSERT INTO login_attempts (username_key, time_window, attempts) VALUES (?, ?, 1)
        ON CONFLICT(username_key) DO UPDATE SET
        attempts=CASE WHEN time_window=excluded.time_window THEN attempts+1 ELSE 1 END,
        time_window=excluded.time_window RETURNING attempts`,attemptKey,window);
      if (attempt.attempts > 10) return json({error:'Too many attempts. Try again in a few minutes.'},429);
      account = await query(db,'SELECT id, username, salt, password_hash FROM accounts WHERE username_key=?',normalized);
      const derived = await passwordHash(password,account?.salt ?? '00000000000000000000000000000000');
      if (!sameHash(derived, account?.password_hash ?? '0'.repeat(64)) || !account) {
        return json({error:'Username or password is incorrect.'},401);
      }
      await query(db,'DELETE FROM login_attempts WHERE username_key=?',attemptKey);
    }
    const nextToken = hex(crypto.getRandomValues(new Uint8Array(32)));
    const expires = Math.floor(Date.now()/1000)+sessionSeconds;
    await query(db,'DELETE FROM sessions WHERE expires_at<=unixepoch() OR token_hash=?',sessionHash);
    await query(db,'INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)',await hash(nextToken),account.id,expires);
    return json({username:account.username},200,{'Set-Cookie':sessionCookie(request,nextToken,sessionSeconds).value});
  }
  return sessionHash ? await query(db,`SELECT accounts.id, accounts.username FROM sessions
    JOIN accounts ON accounts.id=sessions.account_id
    WHERE sessions.token_hash=? AND sessions.expires_at>unixepoch()`,sessionHash) : null;
}


function json(value, status = 200, headers = {}) {
  return Response.json(value, {status, headers:{'Cache-Control':'no-store',...headers}});
}

export function createDashboard(html) {
  return {
    async fetch(request, env) {
      const {pathname, origin} = new URL(request.url);
      if (pathname === '/' && request.method === 'GET') {
        return new Response(html, {headers:{'Content-Type':'text/html; charset=utf-8'}});
      }
      const submit = pathname === '/api/submit';
      const editing = pathname === '/api/edit';
      if (!['/api/submit','/api/edit','/api/dashboard','/api/register','/api/login','/api/logout','/api/import'].includes(pathname)) return json({error:'Page not found.'}, 404);
      if (request.method !== 'POST') return json({error:'Method not allowed.'}, 405);
      if (request.headers.get('Origin') !== origin) {
        return json({error:'Open the dashboard to continue.'}, 403);
      }
      if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
        return json({error:'Invalid request.'}, 415);
      }
      const rawBody = await request.text();
      if (rawBody.length > 2048) return json({error:'Request too large.'},413);
      let body;
      try { body = JSON.parse(rawBody); } catch { return json({error:'Invalid request.'},400); }
      if ((submit || editing) && (typeof body?.gpa !== 'string' || !/^(?:[0-3](?:\.[0-9]{1,2})?|4(?:\.0{1,2})?)$/.test(body.gpa))) {
        return json({error:'Enter a GPA from 0 to 4 with up to two decimal places.'}, 400);
      }
      try {
        const account = await accountRoute(request,env.DB,pathname,body,json);
        if (account instanceof Response) return account;
        if (!account) return json({error:'Sign in to continue.'},401);
        const key = 'account:'+account.id;
        if (submit || editing) {
          const {term, type} = body;
          const validTerm = Number.isSafeInteger(term) && term > 0 && (editing || term <= 6);
          if (!validTerm || (type !== 'academic' && !(type === 'internship' && (term === 5 || term === 6)))) {
            return json({error:'Choose a valid semester and GPA type. Internship is available in Year 3.'},400);
          }
        }
        const statements = [
          env.DB.prepare(`WITH students AS (
            SELECT AVG(gpa) AS average, COUNT(*) AS submissions
            FROM submissions GROUP BY student_key
          ), bands AS (
            SELECT average, submissions, CASE WHEN average = 400 THEN 4
              WHEN ROUND(average) >= 300 THEN 3 WHEN ROUND(average) >= 200 THEN 2
              WHEN ROUND(average) >= 101 THEN 1 ELSE 0 END AS band FROM students
          )
          SELECT COUNT(*) AS students, COALESCE(SUM(submissions),0) AS submissions,
            AVG(average)/100 AS average, COUNT(CASE WHEN band=0 THEN 1 END) AS band0,
            COUNT(CASE WHEN band=1 THEN 1 END) AS band1, COUNT(CASE WHEN band=2 THEN 1 END) AS band2,
            COUNT(CASE WHEN band=3 THEN 1 END) AS band3, COUNT(CASE WHEN band=4 THEN 1 END) AS band4
          FROM bands`),
          env.DB.prepare('SELECT AVG(gpa)/100 AS average, COUNT(*) AS count FROM submissions WHERE student_key = ?').bind(key),
          env.DB.prepare(`WITH history AS (
            SELECT id, student_key, AVG(gpa) OVER (PARTITION BY student_key ORDER BY id) AS average
            FROM submissions
          ), changes AS (
            SELECT id, average - COALESCE(LAG(average) OVER (PARTITION BY student_key ORDER BY id),0) AS delta,
              CASE WHEN ROW_NUMBER() OVER (PARTITION BY student_key ORDER BY id)=1 THEN 1 ELSE 0 END AS newcomer
            FROM history
          ), trend AS (
            SELECT id, SUM(delta) OVER (ORDER BY id) / SUM(newcomer) OVER (ORDER BY id) / 100 AS average
            FROM changes
          )
          SELECT average FROM (SELECT id, average FROM trend ORDER BY id DESC LIMIT 60) ORDER BY id`),
          env.DB.prepare('SELECT term_number AS term, term_type AS type, gpa/100.0 AS gpa FROM submissions WHERE student_key=? ORDER BY term_number').bind(key)
        ];
        if (submit) {
          statements.unshift(env.DB.prepare(`INSERT INTO submissions (student_key, gpa, term_number, term_type)
            SELECT ?, ?, ?, ? WHERE ? = 1 + COALESCE((SELECT MAX(term_number) FROM submissions WHERE student_key=?),0)
            RETURNING id`).bind(key,Math.round(Number(body.gpa)*100),body.term,body.type,body.term,key));
        }
        if (editing) {
          statements.unshift(env.DB.prepare(`UPDATE submissions SET gpa=?, term_type=?
            WHERE student_key=? AND term_number=? RETURNING id`).bind(Math.round(Number(body.gpa)*100),body.type,key,body.term));
        }
        const importing = pathname === '/api/import';
        if (importing) {
          if (typeof body?.code !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(body.code)) {
            return json({error:'Enter your previous student code.'},400);
          }
          const oldKey = await hash(body.code.toLowerCase());
          statements.unshift(env.DB.prepare(`WITH destination AS MATERIALIZED (
            SELECT COALESCE(MAX(term_number),0) AS last_term FROM submissions WHERE student_key=?
          )
          UPDATE submissions SET student_key=?, term_number=term_number+(SELECT last_term FROM destination)
          WHERE student_key=? RETURNING id`).bind(key,key,oldKey));
        }
        const results = await env.DB.batch(statements);
        if (importing && !results[0].results.length) {
          return json({error:'No unlinked submissions were found for that code.'},404);
        }
        if (submit && !results[0].results.length) {
          return json({error:'The next semester has changed. Refresh the dashboard and try again.'},409);
        }
        if (editing && !results[0].results.length) return json({error:'Semester entry not found.'},404);
        const [summaryRows, personalRows, trendRows, entryRows] = results.slice(-4);
        const entries = entryRows.results;
        const summary = summaryRows.results[0];
        const personal = personalRows.results[0];
        return json({
          username:account.username, students:summary.students, submissions:summary.submissions, average:summary.average,
          counts:[summary.band0,summary.band1,summary.band2,summary.band3,summary.band4],
          personal:personal.count ? personal : null, trend:trendRows.results.map(row => row.average),
          entries, nextTerm:(entries.at(-1)?.term ?? 0)+1
        });
      } catch (error) {
        console.error(error);
        return json({error:'The dashboard could not reach its database. Please try again.'}, 500);
      }
    }
  };
}
