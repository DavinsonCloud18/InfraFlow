import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Database, Layers, Link2, Loader2, Network, Radar, Search, X } from 'lucide-react';
import {
  executeGlobalSearch,
  type GlobalSearchResultItemDto,
} from '@/modules/dashboard/services/dashboardApi';
import { cn } from '@/utils/cn';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectResult: (item: GlobalSearchResultItemDto) => void;
}

const ENTITY_META = {
  diagram: { label: 'Diagram', icon: Network, badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  component: {
    label: 'Component',
    icon: Database,
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  zone: { label: 'Zone', icon: Layers, badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  connection: {
    label: 'Connection',
    icon: Link2,
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  discovery_session: {
    label: 'Discovery',
    icon: Radar,
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
} as const;

function HighlightedText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded bg-amber-200/80 px-0.5 text-slate-900">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function GlobalSearchModal({
  open,
  onClose,
  onSelectResult,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const trimmed = query.trim();

  const searchQuery = useQuery({
    queryKey: ['global-search', trimmed, includeArchived],
    queryFn: () => executeGlobalSearch({ q: trimmed, include_archived: includeArchived, limit: 20 }),
    enabled: open && trimmed.length >= 1,
  });

  const items = searchQuery.data?.items ?? [];

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, includeArchived, items.length]);

  if (!open) return null;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (items.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = items[activeIndex];
      if (target) {
        onSelectResult(target);
        onClose();
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/45 px-4 pt-16"
    >
      <div className="flex max-h-[75vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            aria-label="Search diagrams, components, IPs, hostnames, zones, and connections"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search diagrams, components, IPs, hostnames, zones, connections..."
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {searchQuery.isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close global search"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-1.5 text-[11px] text-muted-foreground">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            <span>Include archived records</span>
          </label>
          <span>Use ↑/↓ and Enter to navigate • Esc to close</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {trimmed.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              Type a component name, IP address, hostname, zone, connection, or diagram name.
            </p>
          ) : searchQuery.isError ? (
            <p className="px-3 py-8 text-center text-xs text-destructive">
              Search failed. Make sure the local backend is running.
            </p>
          ) : !searchQuery.isFetching && items.length === 0 ? (
            <p
              data-testid="global-search-empty"
              className="px-3 py-8 text-center text-xs text-muted-foreground"
            >
              No results found for &ldquo;{trimmed}&rdquo;.
            </p>
          ) : (
            <ul role="listbox" aria-label="Search results" className="space-y-1">
              {items.map((item, idx) => {
                const meta = ENTITY_META[item.entity_type];
                const Icon = meta.icon;
                const isActive = idx === activeIndex;
                return (
                  <li key={`${item.entity_type}-${item.id}`} role="option" aria-selected={isActive}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelectResult(item);
                        onClose();
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition-colors',
                        isActive ? 'bg-muted text-foreground' : 'hover:bg-muted/60',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-foreground">
                            <HighlightedText text={item.title} query={trimmed} />
                          </div>
                          {item.subtitle ? (
                            <div className="truncate text-[11px] text-muted-foreground">
                              <HighlightedText text={item.subtitle} query={trimmed} />
                            </div>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.status === 'archived' ? (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Archived
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                            meta.badge,
                          )}
                        >
                          {meta.label}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
