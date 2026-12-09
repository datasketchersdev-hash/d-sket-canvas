const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** Compare plural families using the categories actually used by each language. */
export function missingLocaleKeys(locale, union, have) {
  const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
  const hasFamily = (base) => [...union].some((key) => key.startsWith(`${base}_`) && PLURAL_SUFFIX.test(key));

  return [...union].filter((key) => {
    if (have.has(key)) return false;
    const match = key.match(PLURAL_SUFFIX);
    if (match) {
      const base = key.slice(0, -match[0].length);
      if (!categories.includes(match[1])) return false;
      return !(categories.length === 1 && have.has(base));
    }
    if (hasFamily(key) && categories.every((category) => have.has(`${key}_${category}`))) return false;
    return true;
  });
}
