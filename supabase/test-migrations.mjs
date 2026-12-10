// Runs the migrations in an in-memory Postgres and checks the security rules: npm i -D @electric-sql/pglite && node supabase/test-migrations.mjs
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
await db.exec(`
create schema auth;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
create role anon; create role authenticated;
grant usage on schema public to authenticated, anon; grant usage on schema auth to authenticated;
alter default privileges in schema public grant all on tables to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
`);
for (const f of fs.readdirSync(new URL('./migrations', import.meta.url).pathname).sort()) await db.exec(fs.readFileSync(new URL('./migrations/'+f, import.meta.url).pathname,'utf8'));
const A='11111111-1111-1111-1111-111111111111', B='22222222-2222-2222-2222-222222222222';
await db.exec(`insert into auth.users(id,email) values ('${A}','a@x.ae'),('${B}','b@x.ae');`);
const as = async (uid, fn) => { await db.exec(`set role authenticated; select set_config('request.uid','${uid}',false);`); try { return await fn(); } finally { await db.exec('reset role'); } };
const expectErr = async (label, fn) => { try { await fn(); console.log('FAIL (no error):', label); } catch (e) { console.log('ok blocked:', label, '→', e.message.split('\n')[0]); } };

const cA = await as(A, async()=> (await q(`select create_company('Alpha Contracting','ألفا','100000000000003') id`))[0].id);
const cB = await as(B, async()=> (await q(`select create_company('Beta Builders') id`))[0].id);
console.log('accounts seeded A:', (await as(A,()=>q(`select count(*) n from accounts`)))[0].n);
console.log('A sees companies:', (await as(A,()=>q(`select name from companies`))).map(r=>r.name));
console.log('B sees A accounts:', (await as(B,()=>q(`select count(*) n from accounts where company_id=$1`,[cA])))[0].n);
const acc = async (cid,key)=>(await as(A,()=>q(`select id from accounts where company_id=$1 and system_key=$2`,[cid,key])))[0].id;
const bank = await as(A, async()=> (await q(`select create_bank_account($1,'ENBD current','Emirates NBD') id`,[cA]))[0].id);
const bankAcc = (await as(A,()=>q(`select account_id from bank_accounts where id=$1`,[bank])))[0].account_id;
const cap = await acc(cA,'capital');
const je = await as(A, async()=> (await q(`select post_journal($1,'2026-01-01','Opening',$2::jsonb,'opening') id`,[cA, JSON.stringify([{account_id:bankAcc,debit:1000000},{account_id:cap,credit:1000000}])]))[0].id);
console.log('posted', je);
console.log('TB', await as(A,()=>q(`select code,debit,credit from trial_balance($1,'2026-12-31')`,[cA])));
await expectErr('unbalanced', ()=>as(A,()=>q(`select post_journal($1,'2026-02-01','x',$2::jsonb)`,[cA, JSON.stringify([{account_id:bankAcc,debit:10},{account_id:cap,credit:9}])])));
const capB = (await as(B,()=>q(`select id from accounts where company_id=$1 and system_key='capital'`,[cB])))[0].id;
await expectErr('cross-company account', ()=>as(A,()=>q(`select post_journal($1,'2026-02-01','x',$2::jsonb)`,[cA, JSON.stringify([{account_id:bankAcc,debit:10},{account_id:capB,credit:10}])])));
await expectErr('B posts into A', ()=>as(B,()=>q(`select post_journal($1,'2026-02-01','x',$2::jsonb)`,[cA, JSON.stringify([{account_id:bankAcc,debit:10},{account_id:cap,credit:10}])])));
await expectErr('direct insert line', ()=>as(A,()=>q(`insert into journal_lines(entry_id,company_id,account_id,debit) values ($1,$2,$3,5)`,[je,cA,cap])));
await expectErr('delete system account', async()=>{ const r=await as(A,()=>q(`delete from accounts where id=$1 returning id`,[cap])); if(!r.length) throw new Error('0 rows deleted (RLS)'); });
await as(A,()=>q(`update companies set lock_date='2026-06-30' where id=$1`,[cA]));
await expectErr('post into locked period', ()=>as(A,()=>q(`select post_journal($1,'2026-03-01','x',$2::jsonb)`,[cA, JSON.stringify([{account_id:bankAcc,debit:10},{account_id:cap,credit:10}])])));
await expectErr('delete locked journal', ()=>as(A,()=>q(`select delete_journal($1)`,[je])));
// add B as viewer to A, viewer can read but not post
await as(A,()=>q(`insert into company_members values ($1,$2,'viewer')`,[cA,B]));
console.log('viewer B sees A TB rows:', (await as(B,()=>q(`select count(*) n from trial_balance($1,'2026-12-31')`,[cA])))[0].n);
await expectErr('viewer posts', ()=>as(B,()=>q(`select post_journal($1,'2026-08-01','x',$2::jsonb)`,[cA, JSON.stringify([{account_id:bankAcc,debit:10},{account_id:cap,credit:10}])])));
await expectErr('remove last owner', ()=>as(A,()=>q(`delete from company_members where company_id=$1 and user_id=$2`,[cA,A])));
console.log('next numbers', await as(A,()=>q(`select next_number($1,'IPC') a, next_number($1,'IPC') b`,[cA])));
