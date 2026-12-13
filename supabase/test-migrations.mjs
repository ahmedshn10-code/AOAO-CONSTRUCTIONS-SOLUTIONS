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

// ---- 0004 / 0005: invitations, documents, payments ----
await db.exec(`update auth.users set email='b@x.ae' where id='${B}'; insert into auth.users(id,email) values ('33333333-3333-3333-3333-333333333333','c@x.ae');`);
const C3='33333333-3333-3333-3333-333333333333';
await as(A,()=>q(`update companies set lock_date=null where id=$1`,[cA]));
await as(A,()=>q(`insert into invitations(company_id,email,role) values ($1,'c@x.ae','engineer')`,[cA]));
await expectErr('B (viewer) invites', ()=>as(B,()=>q(`insert into invitations(company_id,email,role) values ($1,'z@x.ae','owner')`,[cA])));
console.log('C accepts:', (await as(C3,()=>q(`select accept_invitations() n`)))[0].n, 'people:', (await as(A,()=>q(`select email, role from company_people($1)`,[cA]))).map(r=>r.email+':'+r.role).join(', '));
const cust = (await as(A,()=>q(`insert into contacts(company_id,kind,name) values ($1,'customer','Emaar') returning id`,[cA])))[0].id;
const sub = (await as(A,()=>q(`insert into contacts(company_id,kind,vendor_type,name) values ($1,'vendor','subcontractor','Steel Sub') returning id`,[cA])))[0].id;
const prj = (await as(A,()=>q(`insert into projects(company_id,code,name,client_id,contract_value) values ($1,'P1','Villa',$2,1000000) returning id`,[cA,cust])))[0].id;
const rev = await acc(cA,'revenue'), advc = await acc(cA,'adv_client'), csub = await acc(cA,'cost_sub');
const ipc = (await as(A,()=>q(`select save_doc($1,$2::jsonb) id`,[cA, JSON.stringify({kind:'ipc',contact_id:cust,project_id:prj,doc_date:'2026-09-30',ret_pct:10,cum_to_date:200000,lines:[{description:'Work this period',account_id:rev,qty:1,rate:200000,vat_rate:5},{description:'Advance recovery',account_id:advc,qty:1,rate:-20000,vat_rate:5}]})])))[0].id;
console.log('IPC', (await as(A,()=>q(`select number, ipc_no, subtotal, vat, total, retention, net from docs where id=$1`,[ipc])))[0]);
await as(A,()=>q(`select post_doc($1)`,[ipc]));
console.log('IPC journal', await as(A,()=>q(`select a.code, l.debit, l.credit from journal_lines l join accounts a on a.id=l.account_id join journal_entries e on e.id=l.entry_id where e.source_id=$1 order by a.code`,[ipc])));
const bankId = bank;
await expectErr('over-allocate', ()=>as(A,()=>q(`select save_payment($1,$2::jsonb)`,[cA, JSON.stringify({kind:'receipt',contact_id:cust,bank_account_id:bankId,pay_date:'2026-10-05',amount:300000,allocations:[{doc_id:ipc,amount:300000}]})])));
const rv = (await as(A,()=>q(`select save_payment($1,$2::jsonb) id`,[cA, JSON.stringify({kind:'receipt',contact_id:cust,bank_account_id:bankId,pay_date:'2026-10-05',amount:100000,allocations:[{doc_id:ipc,amount:100000}]})])))[0].id;
console.log('due after receipt', (await as(A,()=>q(`select number, due from doc_list where id=$1`,[ipc])))[0]);
await expectErr('unpost with receipt', ()=>as(A,()=>q(`select unpost_doc($1)`,[ipc])));
await expectErr('delete doc journal by hand', async()=>{ const j=(await as(A,()=>q(`select id from journal_entries where source_id=$1`,[ipc])))[0].id; await as(A,()=>q(`select delete_journal($1)`,[j])); });
// engineer C drafts a subcontractor IPC, cannot post it; owner posts
const sc = (await as(C3,()=>q(`select save_doc($1,$2::jsonb) id`,[cA, JSON.stringify({kind:'sc_ipc',contact_id:sub,project_id:prj,doc_date:'2026-09-30',ret_pct:10,lines:[{account_id:csub,qty:1,rate:50000,vat_rate:5}]})])))[0].id;
await expectErr('engineer posts', ()=>as(C3,()=>q(`select post_doc($1)`,[sc])));
await expectErr('engineer writes invoice', ()=>as(C3,()=>q(`select save_doc($1,$2::jsonb)`,[cA, JSON.stringify({kind:'invoice',contact_id:cust,doc_date:'2026-09-30',lines:[{account_id:rev,qty:1,rate:5,vat_rate:5}]})])));
await as(C3,()=>q(`select submit_doc($1)`,[sc]));
await as(A,()=>q(`select post_doc($1)`,[sc]));
await expectErr('direct insert doc', ()=>as(A,()=>q(`insert into docs(company_id,kind,number,doc_date) values ($1,'bill','X','2026-01-01')`,[cA])));
await expectErr('B sees nothing of A docs', async()=>{ const r=await as(B,()=>q(`select count(*) n from docs where company_id=$1`,[cA])); if(r[0].n>0) throw new Error('viewer sees '+r[0].n+' (ok: member)'); });
// petty cash + expense + transfer
const petty = (await as(A,()=>q(`select create_cash_account($1,'Site petty cash','petty',null,null,'Ali') id`,[cA])))[0].id;
await as(A,()=>q(`select post_transfer($1,'2026-10-01',$2,$3,5000,'Top-up')`,[cA,bankId,petty]));
const site = await acc(cA,'cost_site');
const ex = (await as(A,()=>q(`select save_doc($1,$2::jsonb) id`,[cA, JSON.stringify({kind:'expense',paid_from:petty,project_id:prj,doc_date:'2026-10-02',lines:[{description:'Water',account_id:site,qty:10,rate:21,vat_rate:5}]})])))[0].id;
await as(A,()=>q(`select post_doc($1)`,[ex]));
const tb = await as(A,()=>q(`select code,debit,credit from trial_balance($1,'2026-12-31')`,[cA]));
const D = tb.reduce((s,r)=>s+Number(r.debit),0), Cc = tb.reduce((s,r)=>s+Number(r.credit),0);
console.log('TB balanced:', D.toFixed(2), Cc.toFixed(2), tb.map(r=>r.code+'='+(Number(r.debit)-Number(r.credit))).join(' '));
console.log('balances P&L', (await as(A,()=>q(`select code, period_debit, period_credit, closing from account_balances($1,'2026-01-01','2026-12-31') where type in ('income','expense')`,[cA]))));

// ---- 0007: chart tree ----
const n7 = (await as(A,()=>q(`select count(*) n, count(*) filter (where is_group) g, count(*) filter (where parent_id is null) roots from accounts where company_id=$1`,[cA])))[0];
console.log('chart after 0007:', n7);
const g6 = (await as(A,()=>q(`select id from accounts where company_id=$1 and code='61'`,[cA])))[0].id;
await expectErr('post to group', ()=>as(A,()=>q(`select post_journal($1,'2026-11-01','x',$2::jsonb)`,[cA, JSON.stringify([{account_id:g6,debit:5},{account_id:bankAcc,credit:5}])])));
const na = (await as(A,()=>q(`select save_account($1,$2::jsonb) id`,[cA, JSON.stringify({parent_id:g6, code:'6080', name:'Staff training', name_ar:'تدريب'})])))[0].id;
console.log('new account', (await as(A,()=>q(`select code,type,parent_id is not null p from accounts where id=$1`,[na])))[0]);
await expectErr('viewer adds account', ()=>as(B,()=>q(`select save_account($1,$2::jsonb)`,[cA, JSON.stringify({parent_id:g6, code:'6081', name:'x'})])));
const newCo = (await as(B,()=>q(`select create_company('New Co',null,null) id`)))[0].id;
console.log('new company accounts:', (await as(B,()=>q(`select count(*) n from accounts where company_id=$1`,[newCo])))[0].n);
