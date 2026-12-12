import { notFound } from 'next/navigation';
import { isKind } from '@/lib/docs';
import DocFormPage from '../../load';

export default async function NewDoc({ params }: { params: Promise<{ cid: string; kind: string }> }) {
  const { cid, kind } = await params;
  if (!isKind(kind)) notFound();
  return <DocFormPage cid={cid} kind={kind} />;
}
