/**
 * FAQAccordionItem — expandable FAQ question/answer component
 * #887: id prop for deep-link support (URL hash navigation)
 */

import { useState, useEffect } from 'react';
import { useId } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { FAQItem } from '@/data/faq';

interface FAQAccordionItemProps extends FAQItem {
  /** Called when toggled — parent can sync URL hash (#887) */
  onToggle?: (id: string, isOpen: boolean) => void;
  /** Whether this item is forced open (controlled by parent for deep-link) */
  defaultOpen?: boolean;
}

export function FAQAccordionItem({ id, question, answer, onToggle, defaultOpen = false }: FAQAccordionItemProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const panelId = useId();

  // #887: sync open state when defaultOpen changes (e.g., hash navigation on mount)
  useEffect(() => {
    if (defaultOpen) setIsOpen(true);
  }, [defaultOpen]);

  const handleToggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (id && onToggle) onToggle(id, next);
  };

  return (
    <div id={id} className="border-b border-[var(--color-border)] last:border-b-0">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={handleToggle}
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
        <div id={panelId} role="region" className="pb-4">
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {answer}
          </p>
        </div>
      )}
    </div>
  );
}

export default FAQAccordionItem;
