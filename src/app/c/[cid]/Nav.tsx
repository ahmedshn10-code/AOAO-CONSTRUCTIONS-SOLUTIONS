'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

type Group = { icon?: string; title?: string; items: [string, string][] };

const P: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9',
  sales: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01',
  buy: 'M6 8h12l-1 12H7L6 8Zm3 0V6a3 3 0 0 1 6 0v2',
  bank: 'M3 9 12 4l9 5M4 9h16M6 9v8m4-8v8m4-8v8m4-8v8M3 20h18',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4a7.6 7.6 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1c.7.6 1.4 1 2.2 1.3l.4 2.4h4l.4-2.4c.8-.3 1.5-.7 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z',
};

function Ico({ n }: { n?: string }) {
  if (!n || !P[n]) return null;
  return (
    <svg className="ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  );
}

export default function Nav({ cid, groups }: { cid: string; groups: Group[] }) {
  const path = usePathname();
  const base = `/c/${cid}`;
  const full = (href: string) => (href ? `${base}/${href}` : base);
  const isOn = (href: string) => (href ? path.startsWith(full(href)) : path === base);
  const activeGroup = groups.findIndex((g) => g.title && g.items.some(([h]) => isOn(h)));
  const [open, setOpen] = useState<Record<number, boolean>>(() => (activeGroup >= 0 ? { [activeGroup]: true } : {}));

  useEffect(() => {
    if (activeGroup >= 0) setOpen((o) => (o[activeGroup] ? o : { ...o, [activeGroup]: true }));
  }, [activeGroup]);

  return (
    <>
      {groups.map((g, i) => {
        if (!g.title) {
          return g.items.map(([href, label]) => {
            const on = isOn(href);
            return (
              <Link key={href || 'home'} href={full(href)} className={`nav top1${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
                <Ico n={g.icon} />{label}
              </Link>
            );
          });
        }
        const isOpen = !!open[i];
        return (
          <div key={i} className={`ng${isOpen ? ' open' : ''}${i === activeGroup ? ' act' : ''}`}>
            <button type="button" className="gh" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}>
              <span className="chev" aria-hidden="true">›</span>
              <Ico n={g.icon} />
              <span>{g.title}</span>
            </button>
            <div className="gi">
              {g.items.map(([href, label]) => {
                const on = isOn(href);
                return <Link key={href} href={full(href)} className={`nav${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>{label}</Link>;
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
