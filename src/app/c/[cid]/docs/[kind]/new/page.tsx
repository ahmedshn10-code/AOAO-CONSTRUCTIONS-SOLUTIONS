import { notFound } from 'next/navigation';
import { isKind } from '@/lib/docs';
import DocFormPage from '../../load';

export default async function NewDoc({ params, searchParams }: { params: Promise<{ cid: string; kind: string }>; searchParams: Promise<{ acc?: string }> }) {
  const { cid, kind } = await params;
  if (!isKind(kind)) notFound();
  const { acc } = await searchParams;
  return <DocFormPage cid={cid} kind={kind} accCode={acc} />;
}
