import type { SortDirection, SortField } from '../types';

interface Column {
  field: SortField;
  label: string;
  title?: string;
}

const COLUMNS: Column[] = [
  { field: 'name', label: 'Repository' },
  { field: 'isFork', label: 'Fork', title: 'Whether this repo is a fork' },
  { field: 'createdAt', label: 'Created' },
  { field: 'updatedAt', label: 'Last modified', title: 'Last repository update' },
  { field: 'pushedAt', label: 'Last pushed', title: 'Last git push' },
  { field: 'additionalCommits', label: 'Extra commits', title: 'Commits beyond the initial commit' },
  { field: 'totalCommits', label: 'Total commits' },
  { field: 'stargazerCount', label: 'Stars' },
  { field: 'sizeKb', label: 'Size (KB)' },
];

interface SortableHeaderProps {
  field: SortField;
  label: string;
  title?: string;
  activeField: SortField;
  direction: SortDirection;
  onSort: (field: SortField) => void;
}

function SortableHeader({
  field,
  label,
  title,
  activeField,
  direction,
  onSort,
}: SortableHeaderProps) {
  const isActive = activeField === field;
  const indicator = isActive ? (direction === 'asc' ? ' ▲' : ' ▼') : '';

  return (
    <th title={title}>
      <button
        type="button"
        className={`sort-button${isActive ? ' active' : ''}`}
        onClick={() => onSort(field)}
      >
        {label}
        {indicator}
      </button>
    </th>
  );
}

interface RepoTableHeaderProps {
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  allSelected: boolean;
  someSelected: boolean;
  onToggleAll: () => void;
}

export function RepoTableHeader({
  sortField,
  sortDirection,
  onSort,
  allSelected,
  someSelected,
  onToggleAll,
}: RepoTableHeaderProps) {
  return (
    <thead>
      <tr>
        <th className="checkbox-col">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected && !allSelected;
            }}
            onChange={onToggleAll}
            aria-label="Select all on this page"
          />
        </th>
        {COLUMNS.map((col) => (
          <SortableHeader
            key={col.field}
            field={col.field}
            label={col.label}
            title={col.title}
            activeField={sortField}
            direction={sortDirection}
            onSort={onSort}
          />
        ))}
        <th>Description</th>
        <th>Details</th>
      </tr>
    </thead>
  );
}
