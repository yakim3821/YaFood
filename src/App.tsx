import { useCallback, useEffect, useState } from 'react';
import { toDateString } from '../shared/calc';
import type { Product } from '../shared/types';
import { api } from './api';
import { Icon, type IconName } from './components/Icon';
import { InventoryTab } from './components/InventoryTab';
import { ProductsTab } from './components/ProductsTab';
import { RationTab } from './components/RationTab';
import { Toast, type ToastKind, type ToastMessage } from './components/Toast';

type Tab = 'products' | 'inventory' | 'ration';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'products', label: 'База продуктов', icon: 'package' },
  { id: 'inventory', label: 'Хранилище', icon: 'archive' },
  { id: 'ration', label: 'Рацион', icon: 'utensils' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('products');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState(() => toDateString(new Date()));
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((text: string, kind: ToastKind = 'success') => {
    setToast({ id: Date.now() + Math.random(), kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.kind === 'error' ? 7000 : 4500,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reloadProducts = useCallback(async () => {
    try {
      setProducts(await api.listProducts());
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Не удалось загрузить продукты',
        'error',
      );
    }
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;
    api
      .listProducts()
      .then((list) => {
        if (!cancelled) setProducts(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          showToast(
            error instanceof Error ? error.message : 'Не удалось загрузить продукты',
            'error',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand"
            onClick={() => setTab('products')}
            aria-label="YaFood — к базе продуктов"
          >
            <span className="brand-mark">
              <Icon name="leaf" size={20} />
            </span>
            <span className="brand-text">
              <span className="brand-name">YaFood</span>
              <span className="brand-tagline">контроль питания</span>
            </span>
          </button>

          <nav className="tabs" aria-label="Разделы">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`tab ${tab === item.id ? 'is-active' : ''}`}
                onClick={() => setTab(item.id)}
                aria-current={tab === item.id ? 'page' : undefined}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
                {item.id === 'products' && !loading && (
                  <span className="tab-count">{products.length}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="main">
        {tab === 'products' && (
          <ProductsTab
            products={products}
            loading={loading}
            reload={reloadProducts}
            notify={showToast}
          />
        )}
        {tab === 'inventory' && (
          <InventoryTab
            products={products}
            date={date}
            onDateChange={setDate}
            notify={showToast}
            onOpenProducts={() => setTab('products')}
          />
        )}
        {tab === 'ration' && (
          <RationTab
            products={products}
            date={date}
            onDateChange={setDate}
            notify={showToast}
            onOpenProducts={() => setTab('products')}
            onOpenInventory={() => setTab('inventory')}
          />
        )}
      </main>

      <footer className="footer">YaFood · данные хранятся на вашем сервере</footer>

      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
    </div>
  );
}
