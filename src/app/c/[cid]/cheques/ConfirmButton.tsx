'use client';

/** A submit button that asks before it runs its server action. */
export default function ConfirmButton({ action, label, question, className }: {
  action: (f: FormData) => void | Promise<void>; label: string; question: string; className?: string;
}) {
  return (
    <button className={className} type="submit" formAction={action}
      onClick={(e) => { if (!window.confirm(question)) e.preventDefault(); }}>
      {label}
    </button>
  );
}
