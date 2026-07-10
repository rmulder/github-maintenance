import type { Repository, SortDirection, SortField } from '../types';

export function sortRepositories(
  repos: Repository[],
  field: SortField,
  direction: SortDirection,
): Repository[] {
  const sorted = [...repos].sort((a, b) => {
    let cmp = 0;

    switch (field) {
      case 'name':
        cmp = a.name.localeCompare(b.name);
        break;
      case 'createdAt':
        cmp = Date.parse(a.createdAt) - Date.parse(b.createdAt);
        break;
      case 'updatedAt':
        cmp = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
        break;
      case 'pushedAt':
        cmp = Date.parse(a.pushedAt ?? '0') - Date.parse(b.pushedAt ?? '0');
        break;
      case 'additionalCommits':
        cmp = a.additionalCommits - b.additionalCommits;
        break;
      case 'totalCommits':
        cmp = a.totalCommits - b.totalCommits;
        break;
      case 'isFork':
        cmp = Number(a.isFork) - Number(b.isFork);
        break;
      case 'stargazerCount':
        cmp = a.stargazerCount - b.stargazerCount;
        break;
      case 'sizeKb':
        cmp = a.sizeKb - b.sizeKb;
        break;
    }

    return direction === 'asc' ? cmp : -cmp;
  });

  return sorted;
}

export function filterRepositories(
  repos: Repository[],
  query: string,
): Repository[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return repos;

  return repos.filter((repo) => {
    const haystack = [
      repo.name,
      repo.nameWithOwner,
      repo.description ?? '',
      repo.language ?? '',
      repo.parent?.nameWithOwner ?? '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalized);
  });
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function totalPages(itemCount: number, pageSize: number): number {
  return Math.max(1, Math.ceil(itemCount / pageSize));
}
