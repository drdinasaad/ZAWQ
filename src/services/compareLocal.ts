import { Product } from '../types';

export interface DeterministicCompareSummary {
  mode: 'fragrance' | 'skincare' | 'general';
  summary: string;
  highlights: { productId: string; bestFor: string }[];
  aiEnriched: boolean;
}

export function buildDeterministicCompareSummary(
  items: Product[],
  language: 'en' | 'ar'
): DeterministicCompareSummary {
  const categories = new Set(items.map((p) => p.category));
  const mode: DeterministicCompareSummary['mode'] =
    categories.size === 1 && categories.has('Fragrance')
      ? 'fragrance'
      : categories.has('Skincare') || categories.has('Haircare')
      ? 'skincare'
      : 'general';

  const summary =
    language === 'ar'
      ? `مقارنة موضوعية بين ${items.map((p) => p.name).join(' و')} من حيث السعر التقديري والمكونات وملاءمة البشرة.`
      : `Objective side-by-side comparison across ${items.map((p) => p.name).join(', ')} based on catalog specs and estimated prices.`;

  const highlights = items.map((p) => ({
    productId: p.id,
    bestFor:
      language === 'ar'
        ? `${p.skinTypes.join(' / ')} · ${p.ingredients?.slice(0, 2).join('، ') || p.category}`
        : `Best suited for ${p.skinTypes.join('/')} · ${p.ingredients?.slice(0, 2).join(', ') || p.category}`,
  }));

  return {
    mode,
    summary,
    highlights,
    aiEnriched: false,
  };
}
