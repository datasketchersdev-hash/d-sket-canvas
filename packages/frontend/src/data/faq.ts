/**
 * FAQ data types
 * FAQ category data is built at runtime using i18n translation keys in Help.tsx.
 */

import type { ElementType } from 'react';

/**
 * A single FAQ question/answer pair
 */
export interface FAQItem {
  /** Unique identifier for deep-link support (#887) */
  id?: string;
  question: string;
  answer: string;
}

/**
 * A category grouping FAQ items, with an icon component
 */
export interface FAQCategory {
  title: string;
  icon: ElementType;
  items: FAQItem[];
}
