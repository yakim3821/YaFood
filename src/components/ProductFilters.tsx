import type { Product } from '../../shared/types';

export interface ProductFilterValue { minCalories: string; maxCalories: string; tag: string; }
export const emptyProductFilter: ProductFilterValue = { minCalories: '', maxCalories: '', tag: '' };

export function filterProducts(products: Product[], query: string, filter: ProductFilterValue): Product[] {
  const needle = query.trim().toLowerCase();
  const min = Number(filter.minCalories.replace(',', '.'));
  const max = Number(filter.maxCalories.replace(',', '.'));
  return products.filter((product) => {
    const text = !needle || product.name.toLowerCase().includes(needle) || product.description.toLowerCase().includes(needle) || product.tags.some((tag) => tag.toLowerCase().includes(needle));
    const minOk = !filter.minCalories.trim() || (Number.isFinite(min) && product.calories >= min);
    const maxOk = !filter.maxCalories.trim() || (Number.isFinite(max) && product.calories <= max);
    return text && minOk && maxOk && (!filter.tag || product.tags.includes(filter.tag));
  });
}

export function ProductFilters({ products, value, onChange }: { products: Product[]; value: ProductFilterValue; onChange: (value: ProductFilterValue) => void }) {
  const tags = [...new Set(products.flatMap((product) => product.tags))].sort((a, b) => a.localeCompare(b, 'ru'));
  const set = (key: keyof ProductFilterValue, next: string) => onChange({ ...value, [key]: next });
  return <div className="product-filters" aria-label="Фильтры продуктов">
    <input type="number" min="0" inputMode="decimal" value={value.minCalories} onChange={(e) => set('minCalories', e.target.value)} placeholder="Ккал от" aria-label="Калории от" />
    <input type="number" min="0" inputMode="decimal" value={value.maxCalories} onChange={(e) => set('maxCalories', e.target.value)} placeholder="Ккал до" aria-label="Калории до" />
    <select value={value.tag} onChange={(e) => set('tag', e.target.value)} aria-label="Тег продукта"><option value="">Все теги</option>{tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}</select>
    {(value.minCalories || value.maxCalories || value.tag) && <button type="button" className="filter-clear" onClick={() => onChange(emptyProductFilter)}>Сбросить</button>}
  </div>;
}
