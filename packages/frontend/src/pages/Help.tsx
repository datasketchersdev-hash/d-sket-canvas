/**
 * Help Page
 * Help documentation and FAQ
 */

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import type React from 'react';
import { Helmet } from 'react-helmet-async';


import { useTranslation } from 'react-i18next';
import {
  HelpCircle,
  BookOpen,
  MessageCircle,
  ExternalLink,
  Search,
  Keyboard,
  MousePointer,
  Layers,
  Share2,
  Sparkles,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';

import { Button } from '@d-sket/design-system';
import { cn } from '@/lib/utils';

/**
 * FAQ item type
 */
interface FAQItem {
  /** Optional id for URL hash deep-link (#887) */
  id?: string;
  question: string;
  answer: string;
}

/**
 * FAQ category type
 */
interface FAQCategory {
  title: string;
  icon: typeof BookOpen;
  items: FAQItem[];
}

/**
 * FAQ Accordion Item component
 * #520: keyboard nav, #887: deep-link id + defaultOpen + onToggle
 */
interface FAQAccordionItemProps extends FAQItem {
  index: number;
  groupRef: React.RefObject<HTMLDivElement>;
  defaultOpen?: boolean;
  onToggle?: (id: string, isOpen: boolean) => void;
}

function FAQAccordionItem({ id, question, answer, index, groupRef, defaultOpen = false, onToggle }: FAQAccordionItemProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const buttonId = `faq-btn-${index}`;
  const panelId = `faq-panel-${index}`;

  // #887: sync if defaultOpen changes on mount
  useEffect(() => {
    if (defaultOpen) setIsOpen(true);
  }, [defaultOpen]);

  const handleToggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (id && onToggle) onToggle(id, next);
  };

  // #520: ArrowDown/Up/Home/End 키보드 내비게이션
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!groupRef.current) return;
    const buttons = Array.from(
      groupRef.current.querySelectorAll<HTMLButtonElement>('button[data-faq-trigger]')
    );
    const currentIndex = buttons.indexOf(e.currentTarget);

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const next = buttons[(currentIndex + 1) % buttons.length];
        next?.focus();
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prev = buttons[(currentIndex - 1 + buttons.length) % buttons.length];
        prev?.focus();
        break;
      }
      case 'Home': {
        e.preventDefault();
        buttons[0]?.focus();
        break;
      }
      case 'End': {
        e.preventDefault();
        buttons[buttons.length - 1]?.focus();
        break;
      }
    }
  };

  return (
    <div id={id} className="border-b border-[var(--color-border)] last:border-b-0">
      <button
        type="button"
        id={buttonId}
        data-faq-trigger
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className="flex w-full items-center justify-between py-4 text-left"
      >
        <span className="text-sm font-medium text-[var(--color-text-primary)]">
          {question}
        </span>
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-[var(--color-text-secondary)] shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 text-[var(--color-text-secondary)] shrink-0" />
        )}
      </button>
      {isOpen && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={buttonId}
          className="pb-4"
        >
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {answer}
          </p>
        </div>
      )}
    </div>
  );
}


/**
 * FAQ Accordion Group — #520: role="group" + groupRef for keyboard navigation
 * #887: openFaqId + onToggle for deep-link support
 */
function FAQAccordionGroup({
  items,
  openFaqId,
  onToggle,
}: {
  items: FAQItem[];
  openFaqId?: string | null;
  onToggle?: (id: string, isOpen: boolean) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={groupRef} role="group">
      {items.map((item, idx) => (
        <FAQAccordionItem
          key={item.question}
          id={item.id}
          question={item.question}
          answer={item.answer}
          index={idx}
          groupRef={groupRef}
          defaultOpen={!!item.id && item.id === openFaqId}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}

/**
 * Help page component
 */
export default function Help() {
  const [searchQuery, setSearchQuery] = useState('');
  const { t } = useTranslation(['help', 'common']);

  // #887: Deep-link — read URL hash on mount to auto-open matching FAQ item
  const [openFaqId, setOpenFaqId] = useState<string | null>(() => {
    return window.location.hash ? window.location.hash.replace('#', '') : null;
  });

  // #887: Scroll to hashed FAQ item on mount
  useEffect(() => {
    if (!openFaqId) return;
    const el = document.getElementById(openFaqId);
    if (el) {
      // Delay to allow render
      setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    }
  }, [openFaqId]);

  // #887: Update URL hash when accordion item is toggled
  const handleFaqToggle = useCallback((id: string, isOpen: boolean) => {
    if (isOpen) {
      setOpenFaqId(id);
      history.replaceState(null, '', `#${id}`);
    } else {
      setOpenFaqId(null);
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const faqCategories: FAQCategory[] = useMemo(() => [
    {
      title: t('categories.gettingStarted.title'),
      icon: BookOpen,
      items: [
        {
          id: 'faq-create-canvas',
          question: t('categories.gettingStarted.items.createCanvas.question'),
          answer: t('categories.gettingStarted.items.createCanvas.answer'),
        },
        {
          id: 'faq-navigate-canvas',
          question: t('categories.gettingStarted.items.navigateCanvas.question'),
          answer: t('categories.gettingStarted.items.navigateCanvas.answer'),
        },
        {
          id: 'faq-offline-mode',
          question: t('categories.gettingStarted.items.offlineMode.question'),
          answer: t('categories.gettingStarted.items.offlineMode.answer'),
        },
      ],
    },
    {
      title: t('categories.canvasFeatures.title'),
      icon: Layers,
      items: [
        {
          id: 'faq-node-types',
          question: t('categories.canvasFeatures.items.nodeTypes.question'),
          answer: t('categories.canvasFeatures.items.nodeTypes.answer'),
        },
        {
          id: 'faq-connect-nodes',
          question: t('categories.canvasFeatures.items.connectNodes.question'),
          answer: t('categories.canvasFeatures.items.connectNodes.answer'),
        },
        {
          id: 'faq-group-nodes',
          question: t('categories.canvasFeatures.items.groupNodes.question'),
          answer: t('categories.canvasFeatures.items.groupNodes.answer'),
        },
      ],
    },
    {
      title: t('categories.aiFeatures.title'),
      icon: Sparkles,
      items: [
        {
          id: 'faq-ai-capabilities',
          question: t('categories.aiFeatures.items.aiCapabilities.question'),
          answer: t('categories.aiFeatures.items.aiCapabilities.answer'),
        },
        {
          id: 'faq-generate-diagrams',
          question: t('categories.aiFeatures.items.generateDiagrams.question'),
          answer: t('categories.aiFeatures.items.generateDiagrams.answer'),
        },
      ],
    },
    {
      title: t('categories.collaboration.title'),
      icon: Share2,
      items: [
        {
          id: 'faq-share-canvas',
          question: t('categories.collaboration.items.shareCanvas.question'),
          answer: t('categories.collaboration.items.shareCanvas.answer'),
        },
        {
          id: 'faq-realtime-editing',
          question: t('categories.collaboration.items.realtimeEditing.question'),
          answer: t('categories.collaboration.items.realtimeEditing.answer'),
        },
        {
          id: 'faq-workspaces-teams',
          question: t('categories.collaboration.items.workspacesTeams.question'),
          answer: t('categories.collaboration.items.workspacesTeams.answer'),
        },
      ],
    },
  ], [t]);

  const keyboardShortcuts = [
    { keys: ['Ctrl/Cmd', 'N'], description: t('shortcuts.createCanvas') },
    { keys: ['Ctrl/Cmd', 'S'], description: t('shortcuts.save') },
    { keys: ['Ctrl/Cmd', 'Z'], description: t('shortcuts.undo') },
    { keys: ['Ctrl/Cmd', 'Shift', 'Z'], description: t('shortcuts.redo') },
    { keys: ['Space', 'Drag'], description: t('shortcuts.pan') },
    { keys: ['Scroll'], description: t('shortcuts.zoom') },
    { keys: ['Delete/Backspace'], description: t('shortcuts.delete') },
    { keys: ['Ctrl/Cmd', 'A'], description: t('shortcuts.selectAll') },
    { keys: ['Ctrl/Cmd', 'D'], description: t('shortcuts.duplicate') },
  ];

  // Filter FAQ items based on search — memoized to avoid recomputation on unrelated re-renders
  const filteredCategories = useMemo(
    () =>
      faqCategories
        .map((category) => ({
          ...category,
          items: category.items.filter(
            (item) =>
              item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
              item.answer.toLowerCase().includes(searchQuery.toLowerCase())
          ),
        }))
        .filter((category) => category.items.length > 0),
    [faqCategories, searchQuery]
  );

  return (
    <div className="p-6 lg:p-8">
      {/* #889: react-helmet-async로 document.title 관리 */}
      <Helmet>
        <title>{`${t('title')} — ${t('common:appName')}`}</title>
      </Helmet>
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-100 dark:bg-primary-900">
            <HelpCircle className="h-5 w-5 text-primary-500" />
          </div>
          <h1 className="text-3xl font-bold text-[var(--color-text-primary)]">
            {t('title')}
          </h1>
        </div>
        <p className="mt-2 text-[var(--color-text-secondary)]">
          {t('subtitle')}
        </p>
      </div>

      {/* Search */}
      <div className="mb-8 max-w-xl">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
          <input
            type="text"
            aria-label={t('searchPlaceholder')}
            placeholder={t('searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(
              'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] py-3 pl-10 pr-4',
              'text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-tertiary)]',
              'focus:border-[var(--color-border-strong)] focus:outline-none'
            )}
          />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        {/* FAQ Section */}
        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-xl font-semibold text-[var(--color-text-primary)]">
            {t('faqTitle')}
          </h2>

          {filteredCategories.length > 0 ? (
            filteredCategories.map((category) => {
              const Icon = category.icon;
              return (
                <section
                  key={category.title}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
                >
                  <div className="flex items-center gap-2 mb-4">
                    <Icon className="h-5 w-5 text-primary-500" />
                    <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
                      {category.title}
                    </h3>
                  </div>
                  <FAQAccordionGroup
                    items={category.items}
                    openFaqId={openFaqId}
                    onToggle={handleFaqToggle}
                  />
                </section>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--color-border)] p-8 text-center">
              <HelpCircle className="h-8 w-8 mx-auto mb-2 text-[var(--color-text-tertiary)]" />
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('noResults', { query: searchQuery })}
              </p>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Keyboard Shortcuts */}
          <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <div className="flex items-center gap-2 mb-4">
              <Keyboard className="h-5 w-5 text-primary-500" />
              <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
                {t('shortcuts.title')}
              </h3>
            </div>
            <div className="space-y-2">
              {keyboardShortcuts.map((shortcut) => (
                <div
                  key={shortcut.description}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-[var(--color-text-secondary)]">
                    {shortcut.description}
                  </span>
                  <div className="flex gap-1">
                    {shortcut.keys.map((key) => (
                      <kbd
                        key={key}
                        className={cn(
                          'rounded border border-[var(--color-border)] bg-[var(--color-background)] px-1.5 py-0.5',
                          'text-xs font-mono text-[var(--color-text-primary)]'
                        )}
                      >
                        {key}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Quick Links */}
          <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <div className="flex items-center gap-2 mb-4">
              <MousePointer className="h-5 w-5 text-primary-500" />
              <h3 className="text-lg font-semibold text-[var(--color-text-primary)]">
                {t('quickLinks.title')}
              </h3>
            </div>
            <div className="space-y-2">
              <a
                href="https://docs.d-sket.io"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] hover:text-primary-500 transition-colors"
              >
                <BookOpen className="h-4 w-4" />
                {t('quickLinks.documentation')}
                <ExternalLink className="h-3 w-3 ml-auto" />
              </a>
              <a
                href="https://community.d-sket.io"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)] hover:text-primary-500 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                {t('quickLinks.communityForum')}
                <ExternalLink className="h-3 w-3 ml-auto" />
              </a>
            </div>
          </section>

          {/* Contact Support */}
          <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
            <h3 className="text-lg font-semibold text-[var(--color-text-primary)] mb-2">
              {t('support.title')}
            </h3>
            <p className="text-sm text-[var(--color-text-secondary)] mb-4">
              {t('support.description')}
            </p>
            <Button
              variant="primary"
              size="sm"
              className="w-full gap-2"
              onClick={() => window.open('mailto:support@d-sket.io', '_blank')}
            >
              <MessageCircle className="h-4 w-4" />
              {t('support.contactButton')}
            </Button>
          </section>
        </div>
      </div>
    </div>
  );
}
