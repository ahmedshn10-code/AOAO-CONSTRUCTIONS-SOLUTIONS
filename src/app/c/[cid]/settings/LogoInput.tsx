'use client';
import { useState } from 'react';

/** Picks an image, shrinks it in the browser and keeps it as a data URL in a hidden field. */
export default function LogoInput({ initial, L, disabled }: { initial: string | null; L: { logo: string; remove: string; tooBig: string }; disabled?: boolean }) {
  const [val, setVal] = useState(initial ?? '');
  const [err, setErr] = useState('');
  const pick = (f: File | undefined) => {
    setErr('');
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 480 / img.width, 240 / img.height);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      let out = c.toDataURL('image/png');
      if (out.length > 390000) out = c.toDataURL('image/jpeg', 0.85);
      if (out.length > 390000) { setErr(L.tooBig); return; }
      setVal(out);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => setErr(L.tooBig);
    img.src = URL.createObjectURL(f);
  };
  return (
    <div className="fld">
      <label htmlFor="logo_file">{L.logo}</label>
      <div className="tools" style={{ alignItems: 'center' }}>
        {val && <img src={val} alt="" style={{ maxHeight: 56, maxWidth: 160, objectFit: 'contain', background: '#fff', borderRadius: 6, padding: 4, border: '1px solid var(--line)' }} />}
        <input id="logo_file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={disabled} onChange={(e) => pick(e.target.files?.[0])} style={{ minHeight: 0, border: 0, padding: 0 }} />
        {val && !disabled && <button type="button" className="btn sm" onClick={() => setVal('')}>{L.remove}</button>}
      </div>
      <input type="hidden" name="logo_data" value={val} />
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
