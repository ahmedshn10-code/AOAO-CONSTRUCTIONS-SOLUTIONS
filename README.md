# AHSO Construction ERP

Bilingual (Arabic / English) accounting and project finance for UAE contracting companies.
Next.js 15 + Supabase (Postgres, Auth, Row Level Security).

## What is in this first version

- Sign up, sign in, email confirmation.
- Create a company: you become its owner and get a chart of accounts for a UAE contractor, cost codes and document numbering.
- One login can belong to several companies, each with its own role: owner, accountant, site engineer, viewer.
- Chart of accounts, customers and vendors, projects, bank accounts (each with its own ledger account).
- Manual journals and opening balances, a trial balance, and a dashboard.
- Arabic and English with right-to-left layout.

## How the data is protected

- Every table carries `company_id`. Row Level Security lets a user read only the companies they belong to.
- Journals can only be written through `post_journal()`: it checks the role, the lock date, that every account, project and contact belongs to the same company, and that debits equal credits. A database trigger checks the balance again when each transaction commits.
- `companies.lock_date` closes a period: nothing dated on or before it can be posted, changed or deleted.
- There is no admin back door in the database policies.

The migrations were run against an in-memory Postgres with tests for: another company's data being invisible, unbalanced journals, accounts from another company, viewers posting, locked periods, and removing the last owner. All were blocked.

## Setting it up (step by step)

1. **Supabase**: open your project → SQL Editor → run every file in `supabase/migrations/` in order (0001 … 0010). On an existing database, run only the new ones.
2. **Supabase → Authentication → URL Configuration**: set Site URL to your Vercel address (for example `https://aoao.vercel.app`) and add `https://aoao.vercel.app/auth/callback` to Redirect URLs.
3. **Vercel**: Add New → Project → import the GitHub repository. Under Environment Variables add:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL from Supabase → Project Settings → API
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the anon (publishable) key from the same page
4. Deploy. Open the address, create an account, create your company.

Never put the `service_role` key or the database password in the code, in Vercel, or in a chat.

## Running it on a computer

```bash
npm install
cp .env.example .env.local   # then fill in the two values
npm run dev                  # http://localhost:3000
```

## Next on the roadmap

IPCs with BOQ measurement and retention, receipts and payments, vendor bills and subcontracts, petty cash, VAT report, P&L and balance sheet, PDF documents, approvals, then the marketing site and subscriptions.
