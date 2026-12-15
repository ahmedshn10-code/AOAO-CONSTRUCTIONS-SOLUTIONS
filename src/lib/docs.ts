export const KINDS = ['invoice', 'ipc', 'credit_note', 'bill', 'sc_ipc', 'debit_note', 'expense', 'quotation', 'proforma'] as const;
export type Kind = (typeof KINDS)[number];

export const isKind = (k: string): k is Kind => (KINDS as readonly string[]).includes(k);
export const sideOf = (k: Kind) => (k === 'invoice' || k === 'ipc' || k === 'credit_note' || k === 'quotation' || k === 'proforma' ? 'sales' : 'purchase');
/** Documents that make a journal entry. A client IPC is only a certificate; a quotation and a proforma are only offers. */
export const inLedger = (k: string) => k === 'invoice' || k === 'credit_note' || k === 'bill' || k === 'sc_ipc' || k === 'debit_note' || k === 'expense';
/** What a document can be turned into. */
export const convertTargets = (k: Kind): Kind[] => (k === 'ipc' ? ['invoice'] : k === 'quotation' ? ['proforma', 'invoice'] : []);
export const isIpc = (k: Kind) => k === 'ipc' || k === 'sc_ipc';
export const hasRetention = (k: Kind) => k === 'invoice' || k === 'ipc' || k === 'bill' || k === 'sc_ipc';
export const isNote = (k: Kind) => k === 'credit_note' || k === 'debit_note';
export const payable = (k: Kind) => k === 'invoice' || k === 'bill' || k === 'sc_ipc';

/** The system account a new line starts on. */
export const DEFAULT_ACCOUNT: Record<Kind, string> = {
  invoice: 'revenue', ipc: 'revenue', credit_note: 'revenue',
  bill: 'cost_mat', sc_ipc: 'cost_sub', debit_note: 'cost_mat', expense: 'cost_site', quotation: 'revenue', proforma: 'revenue',
};

/** Document titles, singular and plural, English and Arabic. */
export const KIND_LABEL: Record<Kind, { en: string; ar: string; enP: string; arP: string; printEn: string; printAr: string }> = {
  invoice: { en: 'Invoice', ar: 'فاتورة', enP: 'Invoices', arP: 'الفواتير', printEn: 'Tax invoice', printAr: 'فاتورة ضريبية' },
  ipc: { en: 'IPC', ar: 'مستخلص', enP: 'Client IPCs', arP: 'مستخلصات العملاء', printEn: 'Interim payment certificate', printAr: 'مستخلص جاري' },
  credit_note: { en: 'Credit note', ar: 'إشعار دائن', enP: 'Credit notes', arP: 'الإشعارات الدائنة', printEn: 'Tax credit note', printAr: 'إشعار دائن ضريبي' },
  bill: { en: 'Vendor bill', ar: 'فاتورة مورد', enP: 'Vendor bills', arP: 'فواتير الموردين', printEn: 'Vendor bill', printAr: 'فاتورة مورد' },
  sc_ipc: { en: 'Subcontractor IPC', ar: 'مستخلص مقاول باطن', enP: 'Subcontractor IPCs', arP: 'مستخلصات الباطن', printEn: 'Subcontractor payment certificate', printAr: 'مستخلص مقاول باطن' },
  debit_note: { en: 'Debit note', ar: 'إشعار مدين', enP: 'Debit notes', arP: 'الإشعارات المدينة', printEn: 'Debit note', printAr: 'إشعار مدين' },
  expense: { en: 'Expense', ar: 'مصروف', enP: 'Expenses & petty cash', arP: 'المصروفات والعُهد', printEn: 'Expense voucher', printAr: 'سند مصروف' },
  quotation: { en: 'Quotation', ar: 'عرض سعر', enP: 'Quotations', arP: 'عروض الأسعار', printEn: 'Quotation', printAr: 'عرض سعر' },
  proforma: { en: 'Proforma invoice', ar: 'فاتورة مبدئية', enP: 'Proforma invoices', arP: 'الفواتير المبدئية', printEn: 'Proforma invoice', printAr: 'فاتورة مبدئية' },
};

export const kindLabel = (k: Kind, lang: 'ar' | 'en', plural = false) => {
  const l = KIND_LABEL[k];
  return lang === 'ar' ? (plural ? l.arP : l.ar) : plural ? l.enP : l.en;
};
