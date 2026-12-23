import { PersonWorkspace } from '../../_workspace/PersonWorkspace';

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PersonWorkspace personId={id} />;
}
