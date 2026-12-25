import { PersonWorkspace } from '../../_workspace/PersonWorkspace';

export const metadata = { title: 'Person profile | Gather' };

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PersonWorkspace personId={id} />;
}
