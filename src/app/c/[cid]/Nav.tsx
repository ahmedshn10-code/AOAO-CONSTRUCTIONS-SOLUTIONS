'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Nav({ cid, groups }: { cid: string; groups: { title?: string; items: [string, string][] }[] }) {
  const path = usePathname();
  const base = `/c/${cid}`;
  return (
    <>
      {groups.map((g, i) => (
        <div key={i} style={{ display: 'contents' }}>
          {g.title && <div className="grp">{g.title}</div>}
          {g.items.map(([href, label]) => {
            const full = href ? `${base}/${href}` : base;
            const on = href ? path.startsWith(full) : path === base;
            return <Link key={href} href={full} className={`nav${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>{label}</Link>;
          })}
        </div>
      ))}
    </>
  );
}
