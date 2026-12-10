import { setLang } from './actions';
import type { Lang } from '@/lib/i18n';

export default function LangButton({ lang }: { lang: Lang }) {
  const other = lang === 'ar' ? 'en' : 'ar';
  return (
    <form action={setLang.bind(null, other)}>
      <button className="btn" type="submit">{lang === 'ar' ? 'English' : 'العربية'}</button>
    </form>
  );
}
