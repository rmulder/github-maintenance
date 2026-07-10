import { useMemo, useState } from 'react';
import type { GitHubClient } from '../github/api';
import { usesApiSort } from '../github/api';
import type { DeleteResult, GitHubUser, Repository, SortDirection, SortField } from '../types';
import { filterRepositories, sortRepositories } from '../utils/repos';
import { signOut } from './AuthPanel';
import { RepoRow } from './RepoRow';
import { RepoTableHeader } from './RepoTableHeader';

const PAGE_SIZE = 100;

interface RepoManagerProps {
  client: GitHubClient;
  user: GitHubUser;
  onSignOut: () => void;
}

export function RepoManager({ client, user, onSignOut }: RepoManagerProps) {
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(false);
  const [enrichingCommits, setEnrichingCommits] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPreviousPage, setHasPreviousPage] = useState(false);

  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const [selectedRepos, setSelectedRepos] = useState<Map<string, Repository>>(new Map());
  const [deleting, setDeleting] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [deleteResults, setDeleteResults] = useState<DeleteResult[] | null>(null);

  const pageItems = useMemo(() => {
    const filtered = filterRepositories(repos, search);
    if (usesApiSort(sortField)) {
      return filtered;
    }
    return sortRepositories(filtered, sortField, sortDirection);
  }, [repos, search, sortField, sortDirection]);

  const pageIds = pageItems.map((repo) => repo.id);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedRepos.has(id));
  const somePageSelected = pageIds.some((id) => selectedRepos.has(id));

  async function loadPage(targetPage: number) {
    setLoading(true);
    setLoadError(null);
    setDeleteResults(null);

    try {
      const result = await client.fetchRepositoryPage(
        targetPage,
        PAGE_SIZE,
        sortField,
        sortDirection,
      );

      setRepos(result.repos);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotalCount(result.totalCount);
      setHasNextPage(result.hasNextPage);
      setHasPreviousPage(result.hasPreviousPage);
      setHasLoaded(true);

      setEnrichingCommits(true);
      const withCommits = await client.enrichCommitCounts(result.repos);
      setRepos(withCommits);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load repositories');
    } finally {
      setLoading(false);
      setEnrichingCommits(false);
    }
  }

  function handleSort(field: SortField) {
    const nextDirection =
      field === sortField
        ? sortDirection === 'asc'
          ? 'desc'
          : 'asc'
        : field === 'name' || field === 'createdAt' || field === 'updatedAt'
          ? 'asc'
          : 'desc';

    setSortField(field);
    setSortDirection(nextDirection);

    if (usesApiSort(field) && hasLoaded) {
      void loadPage(1);
    }
  }

  function toggleSelection(repo: Repository) {
    setSelectedRepos((prev) => {
      const next = new Map(prev);
      if (next.has(repo.id)) next.delete(repo.id);
      else next.set(repo.id, repo);
      return next;
    });
  }

  function togglePageSelection() {
    setSelectedRepos((prev) => {
      const next = new Map(prev);
      if (allPageSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageItems.forEach((repo) => next.set(repo.id, repo));
      }
      return next;
    });
  }

  function clearSelection() {
    setSelectedRepos(new Map());
  }

  async function handleBulkDelete() {
    const selected = Array.from(selectedRepos.values());
    if (selected.length === 0) return;

    const names = selected.map((repo) => repo.nameWithOwner).join('\n  • ');
    const confirmed = window.confirm(
      `Permanently delete ${selected.length} repositor${selected.length === 1 ? 'y' : 'ies'}?\n\n  • ${names}\n\nThis cannot be undone.`,
    );
    if (!confirmed) return;

    setDeleting(true);
    setDeleteResults(null);
    setDeleteProgress({ completed: 0, total: selected.length });

    const results = await client.deleteRepositories(
      selected.map((repo) => repo.nameWithOwner),
      (completed, total) => setDeleteProgress({ completed, total }),
    );

    const deletedIds = new Set(
      results
        .filter((result) => result.success)
        .map((result) => {
          const repo = selected.find((item) => item.nameWithOwner === result.nameWithOwner);
          return repo?.id;
        })
        .filter(Boolean) as string[],
    );

    setRepos((prev) => prev.filter((repo) => !deletedIds.has(repo.id)));
    setSelectedRepos((prev) => {
      const next = new Map(prev);
      deletedIds.forEach((id) => next.delete(id));
      return next;
    });
    setDeleteResults(results);
    setDeleting(false);
    setDeleteProgress(null);
  }

  function handleSignOut() {
    signOut();
    onSignOut();
  }

  const failedDeletes = deleteResults?.filter((result) => !result.success) ?? [];
  const clientSortOnly = hasLoaded && !usesApiSort(sortField);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div>
          <h1>GitHub Maintenance</h1>
          <p className="subtitle">
            Signed in as <strong>{user.login}</strong>
            {hasLoaded && ` · ${totalCount}+ repositories`}
          </p>
        </div>
        <div className="top-actions">
          <button
            type="button"
            onClick={() => void loadPage(page)}
            disabled={loading || deleting}
          >
            {loading ? 'Loading…' : hasLoaded ? 'Refresh page' : 'Load repositories'}
          </button>
          <button type="button" className="secondary" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      {loading && (
        <div className="status-banner">
          Loading page {page}…
        </div>
      )}

      {enrichingCommits && !loading && (
        <div className="status-banner">
          Loading commit counts for this page…
        </div>
      )}

      {loadError && <div className="error-banner">{loadError}</div>}

      {hasLoaded && (
        <>
          <section className="toolbar">
            <input
              type="search"
              placeholder="Filter this page by name, description, language, fork parent…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <div className="selection-summary">
              {selectedRepos.size > 0 ? (
                <>
                  <strong>{selectedRepos.size}</strong> selected
                  <button type="button" className="link-button" onClick={clearSelection}>
                    Clear
                  </button>
                </>
              ) : (
                <span className="muted">Select repos to delete</span>
              )}
            </div>

            <button
              type="button"
              className="danger"
              disabled={selectedRepos.size === 0 || deleting}
              onClick={() => void handleBulkDelete()}
            >
              {deleting
                ? `Deleting… ${deleteProgress?.completed ?? 0}/${deleteProgress?.total ?? 0}`
                : `Delete selected (${selectedRepos.size})`}
            </button>
          </section>

          {clientSortOnly && (
            <p className="muted small page-note">
              Sorting by {sortField} applies to the current page only. Use Last modified,
              Created, Pushed, or Name to sort across all pages.
            </p>
          )}

          <div className="table-wrap">
            <table className="repo-table">
              <RepoTableHeader
                sortField={sortField}
                sortDirection={sortDirection}
                onSort={handleSort}
                allSelected={allPageSelected}
                someSelected={somePageSelected}
                onToggleAll={togglePageSelection}
              />
              <tbody>
                {pageItems.map((repo) => (
                  <RepoRow
                    key={repo.id}
                    repo={repo}
                    selected={selectedRepos.has(repo.id)}
                    onToggle={() => toggleSelection(repo)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <footer className="pagination">
            <button
              type="button"
              className="secondary"
              disabled={!hasPreviousPage || loading}
              onClick={() => void loadPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages} · showing {pageItems.length} repositories
              {search ? ' (filtered on this page)' : ''}
            </span>
            <button
              type="button"
              className="secondary"
              disabled={!hasNextPage || loading}
              onClick={() => void loadPage(page + 1)}
            >
              Next
            </button>
          </footer>

          {failedDeletes.length > 0 && (
            <div className="error-banner">
              <strong>{failedDeletes.length} deletion(s) failed:</strong>
              <ul>
                {failedDeletes.map((result) => (
                  <li key={result.nameWithOwner}>
                    {result.nameWithOwner}: {result.error}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {deleteResults && failedDeletes.length === 0 && (
            <div className="success-banner">
              Successfully deleted {deleteResults.length} repositor
              {deleteResults.length === 1 ? 'y' : 'ies'}.
            </div>
          )}
        </>
      )}

      {!loading && !hasLoaded && !loadError && (
        <div className="empty-state">
          <p>
            Click <strong>Load repositories</strong> to fetch the first {PAGE_SIZE} repos.
          </p>
          <p className="muted">
            Repositories load 100 at a time, least recently modified first by default. Use
            Next to load more. Selections persist across pages so you can bulk-delete from
            multiple pages.
          </p>
        </div>
      )}
    </div>
  );
}
