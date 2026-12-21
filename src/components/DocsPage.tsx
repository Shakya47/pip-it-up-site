import { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Menu, X, ChevronDown } from 'lucide-react';
import { docsData, type DocSection } from '../data/docsData';

const sections = docsData.flatMap((category) => category.sections);

const decodeEntities = (text: string) =>
  text
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

const searchText = new Map(sections.map(({ id, content }) =>
  [id, decodeEntities(content).replace(/\s+/g, ' ').toLowerCase()]
));

/**
 * Adds heading ids and copy buttons to the section HTML as a string, before React renders it.
 * Doing this by mutating the DOM after render does not stick: React owns the
 * dangerouslySetInnerHTML subtree and any later re-render discards those edits.
 */
function prepareContent(sectionId: string, html: string) {
  const headings: { id: string; text: string; tag: string }[] = [];
  const usedIds = new Set<string>();
  const withIds = html.replace(/<(h[34])>([\s\S]*?)<\/\1>/g, (_match, tag: string, inner: string) => {
    const slug = decodeEntities(inner).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const base = `heading-${sectionId}--${slug}`;
    let id = base;
    for (let suffix = 2; usedIds.has(id); suffix++) id = `${base}-${suffix}`;
    usedIds.add(id);
    headings.push({ id, text: decodeEntities(inner), tag });
    const level = tag === 'h3' ? 'h2' : 'h3';
    return `<${level} id="${id}">${inner}</${level}>`;
  });
  const withCopy = withIds.replace(
    /<pre class="code-block[^"]*"(?: data-label="([^"]+)")?>([\s\S]*?)<\/pre>/g,
    (_match, label: string | undefined, inner: string) =>
      `<div class="docs-snippet"><div class="docs-snippet-bar"><span>${label ?? 'Code'}</span><button type="button" data-copy aria-live="polite">Copy code</button></div><pre class="code-block" tabindex="0" aria-label="${label ?? 'Code example'}">${inner}</pre></div>`
  );
  const withTables = withCopy.replace(/<table>[\s\S]*?<\/table>/g, (table) => {
    const labels = Array.from(table.matchAll(/<th>(.*?)<\/th>/g), ([, label]) =>
      label.replace(/<[^>]+>/g, '')
    );
    const rows = table.replace(/<tr>[\s\S]*?<\/tr>/g, (row) => {
      let column = 0;
      return row.replace(/<td>/g, () => `<td data-label="${labels[column++]}">`);
    });
    const roles: Record<string, string> = {
      table: 'table', thead: 'rowgroup', tbody: 'rowgroup', tr: 'row', th: 'columnheader', td: 'cell',
    };
    const accessibleRows = rows.replace(/<(table|thead|tbody|tr|th|td)\b/g,
      (_, tag: string) => `<${tag} role="${roles[tag]}"`);
    return `<div class="table-scroll">${accessibleRows}</div>`;
  });
  return { html: withTables, headings };
}

export default function DocsPage() {
  const [mounted, setMounted] = useState(false);
  const [hash, setHash] = useState('');
  const legacyHeading = hash.includes('--') ? null : hash.match(/^heading-(.+)-(\d+)$/);
  const sectionId = hash.startsWith('heading-') && hash.includes('--')
    ? hash.slice('heading-'.length).split('--')[0]
    : legacyHeading?.[1] ?? hash;
  const activeSectionId = sections.find((section) => section.id === sectionId)?.id ?? sections[0].id;
  const [searchQuery, setSearchQuery] = useState('');
  // Below md the sidebar is a full-screen drawer instead of a block stacked above the content.
  const [menuOpen, setMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLButtonElement>(null);
  const closeMenuRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  
  const activeIndex = sections.findIndex((section) => section.id === activeSectionId);
  const activeSection = sections[activeIndex];
  const activeCategory = docsData.find((category) => category.sections.includes(activeSection));
  const previousSection = sections[activeIndex - 1];
  const nextSection = sections[activeIndex + 1];

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash.slice(1));
    syncHash();
    setMounted(true);
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const { html: contentHtml, headings } = useMemo(
    () => prepareContent(activeSection.id, activeSection.content),
    [activeSection]
  );

  useEffect(() => {
    if (!mounted) return;
    document.title = `${activeSection.title} — pip-it-up Documentation`;
    const target = headings.find((heading) => heading.id === hash)
      ?? (legacyHeading ? headings[Number(legacyHeading[2])] : undefined);
    const frame = requestAnimationFrame(() => {
      if (target) {
        document.getElementById(target.id)?.scrollIntoView({ behavior: 'instant' });
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [mounted, headings, hash]);

  // Event delegation handles the buttons generated inside the section HTML.
  const handleContentClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-copy]');
    const code = button?.closest('.docs-snippet')?.querySelector('code');
    if (!button || !code || button.dataset.copy === 'pending') return;
    button.dataset.copy = 'pending';
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy failed';
    }
    setTimeout(() => {
      button.textContent = 'Copy code';
      button.dataset.copy = '';
    }, 1500);
  };

  // The drawer is phone-only: close it if the viewport grows past md (rotate, resize).
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => e.matches && setMenuOpen(false);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Keep keyboard focus in the mobile drawer until it closes.
  useEffect(() => {
    if (!menuOpen) return;
    const siteHeader = document.querySelector('header.fixed');
    siteHeader?.setAttribute('inert', '');
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeMenuRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      } else if (event.key === 'Tab') {
        const controls = sidebarRef.current?.querySelectorAll<HTMLElement>('button, input, a[href]');
        const first = controls?.[0];
        const last = controls?.[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      siteHeader?.removeAttribute('inert');
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
      pickerRef.current?.focus({ preventScroll: true });
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!mounted || searchQuery) return;
    const menu = sidebarRef.current;
    const current = menu?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!menu || !current) return;
    const item = current.getBoundingClientRect();
    const bounds = menu.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      menu.scrollTop += item.top - bounds.top - menu.clientHeight / 2;
    }
  }, [mounted, menuOpen, activeSectionId, searchQuery]);

  const selectSection = (id: string) => {
    setHash(id);
    setMenuOpen(false);
    window.location.hash = id;
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  // Perform search filtering
  const searchResults: { categoryTitle: string; section: DocSection }[] = [];
  if (searchQuery.trim() !== '') {
    const q = searchQuery.trim().toLowerCase();
    docsData.forEach((cat) => {
      cat.sections.forEach((sec) => {
        const matchesTitle = sec.title.toLowerCase().includes(q);
        const matchesSummary = sec.summary.toLowerCase().includes(q);
        const matchesKeywords = sec.keywords.some((kw) => kw.toLowerCase().includes(q));
        const matchesContent = searchText.get(sec.id)?.includes(q);
        
        if (matchesTitle || matchesSummary || matchesKeywords || matchesContent) {
          searchResults.push({ categoryTitle: cat.title, section: sec });
        }
      });
    });
  }

  return (
    <div className="docs-layout max-w-[88rem] mx-auto px-4 sm:px-6 xl:px-10 pt-5 md:pt-9 pb-16 md:pb-24 flex flex-col md:flex-row items-start gap-4 lg:gap-6 xl:gap-8 relative md:z-10">

      {/* ─── Mobile section picker: sticky under the navbar, opens the drawer ─── */}
      <div inert={menuOpen} className="md:hidden sticky top-16 z-40 self-stretch px-0 py-2 bg-[var(--color-bg)] border-b border-[var(--color-border-subtle)]">
        <button
          type="button"
          ref={pickerRef}
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          aria-controls="docs-sidebar"
          className="w-full min-h-11 flex items-center gap-3 px-3 py-2 bg-[var(--paper-white)] border border-[var(--color-border-subtle)] rounded-lg text-left cursor-pointer"
        >
          <Menu size={18} className="shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-xs text-[var(--color-text-dim)] font-sans leading-none mb-0.5">
              {activeCategory?.title}
            </span>
            <span className="block text-base font-bold text-[var(--color-text)] truncate leading-tight">{activeSection.title}</span>
          </span>
          <ChevronDown size={18} className="shrink-0" />
        </button>
      </div>

      {/* ─── Section navigation ─── */}
      <aside
        ref={sidebarRef}
        id="docs-sidebar"
        role={menuOpen ? 'dialog' : undefined}
        aria-modal={menuOpen ? true : undefined}
        aria-label="Documentation menu"
        className={`w-full md:w-56 xl:w-60 shrink-0 bg-[var(--paper-white)] md:border md:rounded-xl border-[var(--color-border-subtle)] md:sticky md:top-24 md:max-h-[calc(100dvh-7rem)] z-10 overflow-y-auto max-md:fixed max-md:inset-0 max-md:z-[70] ${menuOpen ? '' : 'max-md:hidden'}`}
      >
        {/* Drawer header (phones only) */}
        <div className="md:hidden flex items-center justify-between px-5 py-3 border-b-2 border-[var(--color-border)]">
          <span className="text-xl font-bold">Docs</span>
          <button
            type="button"
            ref={closeMenuRef}
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
            className="min-h-11 min-w-11 flex items-center justify-center border-2 border-[var(--color-border)] rounded-md cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>
        <div className="p-4">
        {/* Search Box */}
        <div className="relative mb-6">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[var(--color-text-dim)]">
            <Search size={15} />
          </span>
          <input
            type="search"
            aria-label="Search documentation"
            placeholder="Search docs..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-[var(--color-bg-code)] border border-[var(--color-border-subtle)] rounded-md text-sm text-[var(--color-text)] placeholder-[var(--color-text-dim)] focus:outline-none focus:border-[var(--color-accent-light)]"
          />
        </div>

        {/* Categories / Navigation list */}
        {searchQuery.trim() === '' ? (
          <nav aria-label="Documentation sections" className="flex flex-col gap-6">
            {docsData.map((cat) => (
              <div key={cat.id} className="flex flex-col gap-1.5">
                <h2 className="text-xs font-semibold tracking-wide text-[var(--color-text-dim)] uppercase px-2">
                  {cat.title}
                </h2>
                <ul className="flex flex-col gap-1">
                  {cat.sections.map((sec) => {
                    const isActive = sec.id === activeSectionId;
                    return (
                      <li key={sec.id}>
                        <button
                          onClick={() => selectSection(sec.id)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full text-left py-2 md:py-1.5 px-2.5 rounded-md text-sm leading-snug transition-colors cursor-pointer font-medium ${
                            isActive
                              ? 'text-[var(--note-yellow-ink)] bg-[var(--note-yellow-bg)] border border-[var(--note-yellow-line)]'
                              : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-bg-elevated)] border border-transparent'
                          }`}
                        >
                          {sec.title}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}

            {/* External Links */}
            <div className="flex flex-col gap-1.5 border-t border-[var(--color-border)] pt-4 mt-2">
              <h2 className="text-xs font-semibold tracking-wide text-[var(--color-text-dim)] uppercase px-2">
                Resources
              </h2>
              <ul className="flex flex-col gap-1 px-2.5 text-sm text-[var(--color-text-muted)] font-bold">
                <li>
                  <a href="https://github.com/Shakya47/pip-it-up" target="_blank" rel="noopener" className="hover:text-[var(--color-text)] transition-colors flex items-center justify-between py-1 group">
                    <span>GitHub Repository</span>
                    <span aria-hidden="true" className="text-[10px] text-[var(--color-text-dim)] group-hover:text-[var(--color-accent-dark)] transition-colors">↗</span>
                  </a>
                </li>
                <li>
                  <a href="https://www.npmjs.com/package/@pip-it-up/core" target="_blank" rel="noopener" className="hover:text-[var(--color-text)] transition-colors flex items-center justify-between py-1 group font-mono">
                    <span>@pip-it-up/core</span>
                    <span aria-hidden="true" className="text-[10px] text-[var(--color-text-dim)] group-hover:text-[var(--color-accent-dark)] transition-colors">↗</span>
                  </a>
                </li>
                <li>
                  <a href="https://www.npmjs.com/package/@pip-it-up/react" target="_blank" rel="noopener" className="hover:text-[var(--color-text)] transition-colors flex items-center justify-between py-1 group font-mono">
                    <span>@pip-it-up/react</span>
                    <span aria-hidden="true" className="text-[10px] text-[var(--color-text-dim)] group-hover:text-[var(--color-accent-dark)] transition-colors">↗</span>
                  </a>
                </li>
                <li><a href="https://pip-it-up-playground.vercel.app" target="_blank" rel="noopener" className="flex items-center justify-between py-1 hover:text-[var(--color-text)]">Playground <span aria-hidden="true">↗</span></a></li>
                <li><a href="/llms-full.txt" className="block py-1 underline underline-offset-2">Full docs for agents</a></li>
                <li><a href="/llms.txt" className="block py-1 underline underline-offset-2">llms.txt</a></li>
              </ul>
            </div>
          </nav>
        ) : (
          /* Search Results Pane */
          <div className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold text-[var(--color-text-dim)] px-2">
              Results ({searchResults.length})
            </h2>
            {searchResults.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {searchResults.map(({ categoryTitle, section }) => (
                  <li key={section.id}>
                    <button
                      onClick={() => {
                        selectSection(section.id);
                        setSearchQuery('');
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-card-hover)] border border-[var(--color-border)] hover:border-[var(--color-accent-light)] transition-all cursor-pointer group"
                    >
                      <div className="text-[10px] text-[var(--color-text-dim)] font-semibold uppercase mb-0.5">
                        {categoryTitle}
                      </div>
                      <div className="text-sm font-semibold text-[var(--color-text)] group-hover:text-[var(--color-accent-dark)] transition-colors">
                        {section.title}
                      </div>
                      <div className="text-xs text-[var(--color-text-muted)] line-clamp-1 mt-1 font-sans">
                        {section.summary}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-xs text-[var(--color-text-dim)] px-2 py-4 font-sans">
                No results match your query.
              </div>
            )}
          </div>
        )}
        </div>
      </aside>

      <main inert={menuOpen} className="w-full flex-1 min-w-0 bg-[var(--paper-white)] border border-[var(--color-border-subtle)] rounded-xl px-4 py-6 sm:p-8 xl:p-10">
        <article className="max-w-[76ch] mx-auto">
          <header className="mb-6 border-b border-[var(--color-border-subtle)] pb-6">
            <p className="mb-2 text-sm font-semibold text-[var(--color-accent-dark)]">{activeCategory?.title}</p>
            <h1 className="mb-3 text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
              {activeSection.title}
            </h1>
            <p className="text-base sm:text-lg text-[var(--color-text-muted)] leading-relaxed">
              {activeSection.summary}
            </p>
          </header>

          {headings.length > 0 && (
            <details key={activeSection.id} className="lg:hidden mb-6 border border-[var(--color-border-subtle)] rounded-lg bg-[var(--color-bg-elevated)]">
              <summary className="px-3 py-2.5 text-sm font-semibold cursor-pointer">
                On this page ({headings.length})
              </summary>
              <Outline headings={headings} />
            </details>
          )}

          <div
            className="docs-content"
            onClick={handleContentClick}
            dangerouslySetInnerHTML={{ __html: contentHtml }}
          />

          <nav aria-label="Read next" className="grid sm:grid-cols-2 gap-3 mt-10 pt-6 border-t border-[var(--color-border-subtle)]">
            {previousSection && (
              <button type="button" onClick={() => selectSection(previousSection.id)} className="docs-pagination">
                <span>Previous</span>
                {previousSection.title}
              </button>
            )}
            {nextSection && (
              <button type="button" onClick={() => selectSection(nextSection.id)} className="docs-pagination sm:col-start-2">
                <span>Next</span>
                {nextSection.title}
              </button>
            )}
          </nav>
        </article>
      </main>

      {headings.length > 0 && (
        <nav aria-label="On this page" className="hidden lg:block w-40 xl:w-48 shrink-0 sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto border-l border-[var(--color-border-subtle)]">
          <p className="text-sm font-semibold px-3 mb-1">On This Page</p>
          <Outline headings={headings} />
        </nav>
      )}
    </div>
  );
}

function Outline({ headings }: { headings: ReturnType<typeof prepareContent>['headings'] }) {
  return (
    <ul className="pb-2 px-3 flex flex-col gap-1">
      {headings.map((heading) => (
        <li key={heading.id} className={heading.tag === 'h4' ? 'pl-3' : undefined}>
          <a
            href={`#${heading.id}`}
            onClick={(event) => {
              const outline = event.currentTarget.closest('details');
              if (outline) outline.open = false;
            }}
            className="block py-1.5 text-sm leading-snug wrap-anywhere text-[var(--color-text-muted)] hover:underline underline-offset-4"
          >
            {heading.text}
          </a>
        </li>
      ))}
    </ul>
  );
}
