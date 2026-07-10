export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
  public_repos: number;
  total_private_repos?: number;
}

export interface RepoParent {
  nameWithOwner: string;
  url: string;
}

export interface Repository {
  id: string;
  name: string;
  nameWithOwner: string;
  description: string | null;
  url: string;
  createdAt: string;
  updatedAt: string;
  pushedAt: string | null;
  isFork: boolean;
  isArchived: boolean;
  isPrivate: boolean;
  stargazerCount: number;
  forkCount: number;
  parent: RepoParent | null;
  totalCommits: number;
  /** Commits beyond the initial commit (totalCommits - 1, floored at 0). */
  additionalCommits: number;
  defaultBranch: string | null;
  language: string | null;
  sizeKb: number;
}

export type SortField =
  | 'name'
  | 'createdAt'
  | 'updatedAt'
  | 'pushedAt'
  | 'additionalCommits'
  | 'totalCommits'
  | 'isFork'
  | 'stargazerCount'
  | 'sizeKb';

export type SortDirection = 'asc' | 'desc';

export interface SortState {
  field: SortField;
  direction: SortDirection;
}

export interface DeleteResult {
  nameWithOwner: string;
  success: boolean;
  error?: string;
}

export interface RepositoryPageResult {
  repos: Repository[];
  page: number;
  pageSize: number;
  totalPages: number;
  totalCount: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}
