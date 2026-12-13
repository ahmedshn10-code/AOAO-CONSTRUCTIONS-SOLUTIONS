/** Amounts in words for printed invoices, English and Arabic, in UAE dirhams and fils. */

const EN_ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function en999(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${EN_ONES[h]} Hundred`);
  if (r) parts.push(r < 20 ? EN_ONES[r] : `${EN_TENS[Math.floor(r / 10)]}${r % 10 ? '-' + EN_ONES[r % 10] : ''}`);
  return parts.join(' ');
}

function enInt(n: number): string {
  if (n === 0) return 'Zero';
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  const out: string[] = [];
  for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) {
    const g = n % 1000;
    if (g) out.unshift(`${en999(g)}${scales[i] ? ' ' + scales[i] : ''}`);
  }
  return out.join(' ');
}

const AR_ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const AR_TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR_HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function ar999(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(AR_HUNDREDS[h]);
  if (r) {
    if (r < 10) parts.push(AR_ONES[r]);
    else if (r < 20) parts.push(AR_TEENS[r - 10]);
    else parts.push(r % 10 ? `${AR_ONES[r % 10]} و${AR_TENS[Math.floor(r / 10)]}` : AR_TENS[Math.floor(r / 10)]);
  }
  return parts.join(' و');
}

function arScale(g: number, one: string, two: string, few: string, many: string): string {
  if (g === 1) return one;
  if (g === 2) return two;
  if (g <= 10) return `${ar999(g)} ${few}`;
  return `${ar999(g)} ${many}`;
}

function arInt(n: number): string {
  if (n === 0) return 'صفر';
  const b = Math.floor(n / 1e9), m = Math.floor((n % 1e9) / 1e6), t = Math.floor((n % 1e6) / 1e3), r = n % 1000;
  const parts: string[] = [];
  if (b) parts.push(arScale(b, 'مليار', 'ملياران', 'مليارات', 'مليار'));
  if (m) parts.push(arScale(m, 'مليون', 'مليونان', 'ملايين', 'مليون'));
  if (t) parts.push(arScale(t, 'ألف', 'ألفان', 'آلاف', 'ألف'));
  if (r) parts.push(ar999(r));
  return parts.join(' و');
}

const split = (v: number) => {
  const cents = Math.round(Math.abs(v) * 100);
  return { int: Math.floor(cents / 100), fils: cents % 100 };
};

export function amountInWordsEn(v: number): string {
  const { int, fils } = split(v);
  return `UAE Dirhams ${enInt(int)}${fils ? ` and Fils ${enInt(fils)}` : ''} Only`;
}

export function amountInWordsAr(v: number): string {
  const { int, fils } = split(v);
  return `فقط ${arInt(int)} درهم إماراتي${fils ? ` و${arInt(fils)} فلس` : ''} لا غير`;
}
