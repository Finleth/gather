import { Icon } from '../_components/Icon';

export function DirectoryPlaceholder() {
  return <div className="workspace-empty">
    <span className="stat-icon green"><Icon name="people" /></span>
    <strong>The directory isn’t available yet</strong>
    <span>This is where you’ll find people and the teams they serve on.</span>
  </div>;
}
