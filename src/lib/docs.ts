export const KINDS = ['invoice', 'ipc', 'credit_note', 'bill', 'sc_ipc', 'debit_note', 'expense'] as const;
export type Kind = (typeof KINDS)[number];

export const isKind = (k: string): k is Kind => (KINDS as readonly string[]).includes(k);
export const sideOf = (k: Kind) => (k === 'invoice' || k === 'ipc' || k === 'credit_note' ? 'sales' : 'purchase');
export const isIpc = (k: Kind) => k === 'ipc' || k === 'sc_ipc';
export const hasRetention = (k: Kind) => k === 'invoice' || k === 'ipc' || k === 'bill' || k === 'sc_ipc';
export const isNote = (k: Kind) => k === 'credit_note' || k === 'debit_note';
export const payable = (k: Kind) => k === 'invoice' || k === 'ipc' || k === 'bill' || k === 'sc_ipc';

/** The system account a new line starts on. */
export const DEFAULT_ACCOUNT: Record<Kind, string> = {
  invoice: 'revenue', ipc: 'revenue', credit_note: 'revenue',
  bill: 'cost_mat', sc_ipc: 'cost_sub', debit_note: 'cost_mat', expense: 'cost_site',
};

/** Document titles, singular and plural, English and Arabic. */
export const KIND_LABEL: Record<Kind, { en: string; ar: string; enP: string; arP: string; printEn: string; printAr: string }> = {
  invoice: { en: 'Invoice', ar: 'فاتورة', enP: 'Invoices', arP: 'الفواتير', printEn: 'Tax invoice', printAr: 'فاتورة ضريبية' },
  ipc: { en: 'IPC', ar: 'مستخلص', enP: 'Client IPCs', arP: 'مستخلصات العملاء', printEn: 'Interim payment certificate · Tax invoice', printAr: 'مستخلص جاري · فاتورة ضريبية' },
  credit_note: { en: 'Credit note', ar: 'إشعار دائن', enP: 'Credit notes', arP: 'الإشعارات الدائنة', printEn: 'Tax credit note', printAr: 'إشعار دائن ضريبي' },
  bill: { en: 'Vendor bill', ar: 'فاتورة مورد', enP: 'Vendor bills', arP: 'فواتير الموردين', printEn: 'Vendor bill', printAr: 'فاتورة مورد' },
  sc_ipc: { en: 'Subcontractor IPC', ar: 'مستخلص مقاول باطن', enP: 'Subcontractor IPCs', arP: 'مستخلصات الباطن', printEn: 'Subcontractor payment certificate', printAr: 'مستخلص مقاول باطن' },
  debit_note: { en: 'Debit note', ar: 'إشعار مدين', enP: 'Debit notes', arP: 'الإشعارات المدينة', printEn: 'Debit note', printAr: 'إشعار مدين' },
  expense: { en: 'Expense', ar: 'مصروف', enP: 'Expenses & petty cash', arP: 'المصروفات والعُهد', printEn: 'Expense voucher', printAr: 'سند مصروف' },
};

export const kindLabel = (k: Kind, lang: 'ar' | 'en', plural = false) => {
  const l = KIND_LABEL[k];
  return lang === 'ar' ? (plural ? l.arP : l.ar) : plural ? l.enP : l.en;
};
