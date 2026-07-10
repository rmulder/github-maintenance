import type {
  DeleteResult,
  GitHubUser,
  Repository,
  RepositoryPageResult,
  SortDirection,
  SortField,
} from '../types';

// GitHub API blocks browser CORS; route through the local Vite dev proxy.
const GITHUB_API = '/api/github-api';
const GITHUB_GRAPHQL = `${GITHUB_API}/graphql`;

const API_SORT_FIELDS = new Set<SortField>([
  'name',
  'createdAt',
  'updatedAt',
  'pushedAt',
]);

const REST_SORT_FIELD: Record<
  'name' | 'createdAt' | 'updatedAt' | 'pushedAt',
  string
> = {
  name: 'full_name',
  createdAt: 'created',
  updatedAt: 'updated',
  pushedAt: 'pushed',
};

interface RestRepo {
  id: number;
  node_id: string;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
  pushed_at: string | null;
  fork: boolean;
  archived: boolean;
  private: boolean;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  size: number;
  default_branch: string | null;
  parent?: { full_name: string; html_url: string } | null;
}

async function githubFetch(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        'Could not reach GitHub API. Restart npm run dev and try again.',
      );
    }
    throw error;
  }
}

function formatApiError(status: number, body: string): string {
  if (body.includes('<html') || body.includes('Bad Gateway')) {
    return `GitHub API request failed (${status}). Restart npm run dev and try again.`;
  }

  try {
    const payload = JSON.parse(body) as {
      message?: string;
      errors?: Array<{ message: string }>;
    };
    if (payload.errors?.length) {
      return payload.errors.map((entry) => entry.message).join('; ');
    }
    if (payload.message) {
      return payload.message;
    }
  } catch {
    // Fall through to raw body.
  }

  return body || `GitHub API request failed (${status})`;
}

function parseLinkPages(linkHeader: string | null) {
  const pages: Partial<Record<'next' | 'prev' | 'last', number>> = {};

  if (!linkHeader) {
    return pages;
  }

  for (const part of linkHeader.split(',')) {
    const match = part.match(/[?&]page=(\d+)[^>]*>;\s*rel="(\w+)"/);
    if (!match) continue;
    pages[match[2] as 'next' | 'prev' | 'last'] = Number(match[1]);
  }

  return pages;
}

function mapRestRepo(repo: RestRepo): Repository {
  return {
    id: repo.node_id,
    name: repo.name,
    nameWithOwner: repo.full_name,
    description: repo.description,
    url: repo.html_url,
    createdAt: repo.created_at,
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
    isFork: repo.fork,
    isArchived: repo.archived,
    isPrivate: repo.private,
    stargazerCount: repo.stargazers_count,
    forkCount: repo.forks_count,
    parent: repo.parent
      ? {
          nameWithOwner: repo.parent.full_name,
          url: repo.parent.html_url,
        }
      : null,
    totalCommits: 0,
    additionalCommits: 0,
    defaultBranch: repo.default_branch,
    language: repo.language,
    sizeKb: repo.size,
  };
}

function getRestSort(sortField: SortField, sortDirection: SortDirection) {
  const field = API_SORT_FIELDS.has(sortField)
    ? REST_SORT_FIELD[sortField as keyof typeof REST_SORT_FIELD]
    : REST_SORT_FIELD.updatedAt;

  return {
    sort: field,
    direction: sortDirection,
    usesApiSort: API_SORT_FIELDS.has(sortField),
  };
}

const COMMIT_COUNT_QUERY = `
  query CommitCount($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef {
        target {
          ... on Commit {
            history { totalCount }
          }
        }
      }
    }
  }
`;

export class GitHubClient {
  constructor(private token: string) {}

  private headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  async validateToken(): Promise<GitHubUser> {
    const response = await githubFetch(`${GITHUB_API}/user`, { headers: this.headers() });
    if (!response.ok) {
      throw new Error(
        response.status === 401
          ? 'Invalid token. Check that your PAT is correct and not expired.'
          : `Failed to authenticate (${response.status})`,
      );
    }
    return response.json() as Promise<GitHubUser>;
  }

  async fetchRepositoryPage(
    page: number,
    pageSize: number,
    sortField: SortField,
    sortDirection: SortDirection,
  ): Promise<RepositoryPageResult> {
    const { sort, direction } = getRestSort(sortField, sortDirection);
    const params = new URLSearchParams({
      affiliation: 'owner',
      per_page: String(pageSize),
      page: String(page),
      sort,
      direction,
    });

    const response = await githubFetch(`${GITHUB_API}/user/repos?${params}`, {
      headers: this.headers(),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(formatApiError(response.status, text));
    }

    const payload = (await response.json()) as RestRepo[];
    const linkPages = parseLinkPages(response.headers.get('Link'));
    const totalPages = linkPages.last ?? (linkPages.next ? page + 1 : page);
    const totalCount = totalPages * pageSize;

    return {
      repos: payload.map(mapRestRepo),
      page,
      pageSize,
      totalPages,
      totalCount,
      hasNextPage: Boolean(linkPages.next),
      hasPreviousPage: page > 1,
    };
  }

  async enrichCommitCounts(repos: Repository[]): Promise<Repository[]> {
    const enriched = [...repos];
    const concurrency = 4;

    for (let index = 0; index < enriched.length; index += concurrency) {
      const batch = enriched.slice(index, index + concurrency);
      const counts = await Promise.all(
        batch.map((repo) => this.fetchCommitCount(repo.nameWithOwner)),
      );

      batch.forEach((repo, batchIndex) => {
        const absoluteIndex = index + batchIndex;
        const totalCommits = counts[batchIndex];
        enriched[absoluteIndex] = {
          ...repo,
          totalCommits,
          additionalCommits: Math.max(0, totalCommits - 1),
        };
      });
    }

    return enriched;
  }

  private async fetchCommitCount(nameWithOwner: string): Promise<number> {
    const [owner, name] = nameWithOwner.split('/');
    if (!owner || !name) return 0;

    try {
      const response = await githubFetch(GITHUB_GRAPHQL, {
        method: 'POST',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: COMMIT_COUNT_QUERY,
          variables: { owner, name },
        }),
      });

      if (!response.ok) {
        return 0;
      }

      const payload = (await response.json()) as {
        data?: {
          repository?: {
            defaultBranchRef?: {
              target?: { history?: { totalCount?: number } };
            };
          };
        };
      };

      return payload.data?.repository?.defaultBranchRef?.target?.history?.totalCount ?? 0;
    } catch {
      return 0;
    }
  }

  async deleteRepository(nameWithOwner: string): Promise<void> {
    const response = await githubFetch(`${GITHUB_API}/repos/${nameWithOwner}`, {
      method: 'DELETE',
      headers: this.headers(),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(body || `Delete failed (${response.status})`);
    }
  }

  async deleteRepositories(
    nameWithOwners: string[],
    onProgress?: (completed: number, total: number, latest: DeleteResult) => void,
    concurrency = 3,
  ): Promise<DeleteResult[]> {
    const results: DeleteResult[] = [];
    const queue = [...nameWithOwners];
    let completed = 0;

    async function worker(client: GitHubClient) {
      while (queue.length > 0) {
        const nameWithOwner = queue.shift();
        if (!nameWithOwner) return;

        let result: DeleteResult;
        try {
          await client.deleteRepository(nameWithOwner);
          result = { nameWithOwner, success: true };
        } catch (error) {
          result = {
            nameWithOwner,
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }

        results.push(result);
        completed += 1;
        onProgress?.(completed, nameWithOwners.length, result);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, nameWithOwners.length) }, () =>
        worker(this),
      ),
    );

    return results;
  }
}

export function usesApiSort(field: SortField): boolean {
  return API_SORT_FIELDS.has(field);
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
