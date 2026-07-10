import { formatDate, formatDateTime } from '../github/api';
import type { Repository } from '../types';

interface RepoRowProps {
  repo: Repository;
  selected: boolean;
  onToggle: (id: string) => void;
}

export function RepoRow({ repo, selected, onToggle }: RepoRowProps) {
  const forkLabel = repo.isFork
    ? repo.parent
      ? `Fork of ${repo.parent.nameWithOwner}`
      : 'Fork'
    : '—';

  const badges = [
    repo.isPrivate && <span key="private" className="badge badge-private">Private</span>,
    repo.isArchived && <span key="archived" className="badge badge-archived">Archived</span>,
    repo.language && <span key="lang" className="badge">{repo.language}</span>,
    repo.defaultBranch && (
      <span key="branch" className="badge badge-muted">{repo.defaultBranch}</span>
    ),
  ].filter(Boolean);

  const commitClass =
    repo.additionalCommits === 0 ? 'commit-zero' : 'commit-active';

  return (
    <tr className={`repo-row${selected ? ' selected' : ''}`}>
      <td className="checkbox-col">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggle(repo.id)}
          aria-label={`Select ${repo.nameWithOwner}`}
        />
      </td>
      <td className="name-cell">
        <a
          className="repo-name"
          href={repo.url}
          target="_blank"
          rel="noreferrer"
        >
          {repo.nameWithOwner}
        </a>
      </td>
      <td className="fork-cell">
        {repo.isFork && repo.parent ? (
          <a href={repo.parent.url} target="_blank" rel="noreferrer">
            {forkLabel}
          </a>
        ) : (
          forkLabel
        )}
      </td>
      <td>{formatDate(repo.createdAt)}</td>
      <td>{formatDateTime(repo.updatedAt)}</td>
      <td>{formatDateTime(repo.pushedAt)}</td>
      <td className={`numeric ${commitClass}`}>{repo.additionalCommits}</td>
      <td className="numeric">{repo.totalCommits}</td>
      <td className="numeric">{repo.stargazerCount}</td>
      <td className="numeric">{repo.sizeKb.toLocaleString()}</td>
      <td className="description-cell">
        {repo.description || <span className="muted">No description</span>}
      </td>
      <td className="details-cell">
        <div className="badge-row">{badges}</div>
        <div className="meta-row">
          Created {formatDate(repo.createdAt)}
          {repo.forkCount > 0 && ` · ${repo.forkCount} forks`}
        </div>
      </td>
    </tr>
  );
}
