import { useCallback, useMemo, useState } from 'react';
import {
  BoxMasterManager,
  FgMasterManager,
  Header,
  MilkRunPlanView,
  UserManualPage,
  type RibbonTabId,
} from './components/dashboard';
import {
  loadOrders,
  loadSettings,
  resetOrders,
  saveOrders,
  saveSettings,
} from './data/sampleData';
import { calculateMilkRunPlan } from './engine';
import type { Lang } from './i18n/translations';
import {
  loadBoxMasters,
  resetBoxMasters,
  saveBoxMasters,
  type BoxMasterRecord,
} from './types/boxMaster';
import {
  loadFgMasters,
  resetFgMasters,
  saveFgMasters,
  type FgMasterRecord,
} from './types/fgMaster';
import type { OrderRow, PalletSettings } from './types/milkrun';

const LANG_STORAGE_KEY = 'milkrun-lang-v1';

function loadInitialLang(): Lang {
  if (typeof window === 'undefined' || !window.localStorage) return 'th';
  try {
    const val = window.localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'en' ? 'en' : 'th';
  } catch {
    return 'th';
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<RibbonTabId>('plan');
  const [lang, setLang] = useState<Lang>(() => loadInitialLang());
  const [boxMasters, setBoxMasters] = useState<BoxMasterRecord[]>(() =>
    loadBoxMasters()
  );
  const [fgMasters, setFgMasters] = useState<FgMasterRecord[]>(() =>
    loadFgMasters()
  );
  const [orders, setOrders] = useState<OrderRow[]>(() => loadOrders());
  const [settings, setSettings] = useState<PalletSettings>(() => loadSettings());

  const handleChangeLang = useCallback((nextLang: Lang) => {
    setLang(nextLang);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  // Settings persistence
  const handleUpdateSettings = useCallback((patch: Partial<PalletSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // Order CRUD + Persistence
  const updateOrders = useCallback(
    (updater: (prev: OrderRow[]) => OrderRow[]) => {
      setOrders((prev) => {
        const next = updater(prev);
        saveOrders(next);
        return next;
      });
    },
    []
  );

  const handleAddOrder = useCallback(
    (order: Omit<OrderRow, 'id'>) => {
      const id = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      updateOrders((prev) => [...prev, { id, ...order }]);
    },
    [updateOrders]
  );

  const handleUpdateOrder = useCallback(
    (updated: OrderRow) => {
      updateOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
    },
    [updateOrders]
  );

  const handleDeleteOrder = useCallback(
    (id: string) => {
      updateOrders((prev) => prev.filter((o) => o.id !== id));
    },
    [updateOrders]
  );

  const handleQuickQtyChange = useCallback(
    (id: string, qtyBox: number) => {
      updateOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, qtyBox } : o))
      );
    },
    [updateOrders]
  );

  const handleImportOrders = useCallback(
    (imported: OrderRow[], mode: 'replace' | 'append') => {
      updateOrders((prev) =>
        mode === 'replace' ? imported : [...prev, ...imported]
      );
    },
    [updateOrders]
  );

  const handleResetSample = useCallback(() => {
    setOrders(resetOrders());
  }, []);

  // FG Master CRUD + Persistence
  const updateFgMasters = useCallback(
    (updater: (prev: FgMasterRecord[]) => FgMasterRecord[]) => {
      setFgMasters((prev) => {
        const next = updater(prev);
        saveFgMasters(next);
        return next;
      });
    },
    []
  );

  const handleAddFg = useCallback(
    (record: Omit<FgMasterRecord, 'id'>) => {
      const id = `fg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      updateFgMasters((prev) => [...prev, { id, ...record }]);
    },
    [updateFgMasters]
  );

  const handleUpdateFg = useCallback(
    (updated: FgMasterRecord) => {
      updateFgMasters((prev) =>
        prev.map((f) => (f.id === updated.id ? updated : f))
      );
    },
    [updateFgMasters]
  );

  const handleDeleteFg = useCallback(
    (id: string) => {
      updateFgMasters((prev) => prev.filter((f) => f.id !== id));
    },
    [updateFgMasters]
  );

  const handleImportFg = useCallback(
    (records: FgMasterRecord[], mode: 'replace' | 'append') => {
      updateFgMasters((prev) =>
        mode === 'replace' ? records : [...prev, ...records]
      );
    },
    [updateFgMasters]
  );

  const handleResetFg = useCallback(() => {
    setFgMasters(resetFgMasters());
  }, []);

  // Box Master CRUD + Persistence
  const updateBoxMasters = useCallback(
    (updater: (prev: BoxMasterRecord[]) => BoxMasterRecord[]) => {
      setBoxMasters((prev) => {
        const next = updater(prev);
        saveBoxMasters(next);
        return next;
      });
    },
    []
  );

  const handleAddBox = useCallback(
    (record: Omit<BoxMasterRecord, 'id'>) => {
      const id = `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      updateBoxMasters((prev) => [...prev, { id, ...record }]);
    },
    [updateBoxMasters]
  );

  const handleUpdateBox = useCallback(
    (updated: BoxMasterRecord) => {
      updateBoxMasters((prev) =>
        prev.map((b) => (b.id === updated.id ? updated : b))
      );
    },
    [updateBoxMasters]
  );

  const handleDeleteBox = useCallback(
    (id: string) => {
      updateBoxMasters((prev) => prev.filter((b) => b.id !== id));
    },
    [updateBoxMasters]
  );

  const handleImportBox = useCallback(
    (records: BoxMasterRecord[], mode: 'replace' | 'append') => {
      updateBoxMasters((prev) =>
        mode === 'replace' ? records : [...prev, ...records]
      );
    },
    [updateBoxMasters]
  );

  const handleResetBox = useCallback(() => {
    setBoxMasters(resetBoxMasters());
  }, []);

  // Live Load Plan Computation
  const plan = useMemo(
    () => calculateMilkRunPlan(orders, fgMasters, boxMasters, settings),
    [orders, fgMasters, boxMasters, settings]
  );

  return (
    <div className="min-h-screen bg-[#f5f7fa] text-slate-900">
      <Header
        activeTab={activeTab}
        lang={lang}
        onSelectTab={setActiveTab}
        onChangeLang={handleChangeLang}
      />

      <main className="mx-auto max-w-[1560px] px-3 py-3 sm:px-5">
        {activeTab === 'plan' && (
          <MilkRunPlanView
            orders={orders}
            fgMasters={fgMasters}
            boxMasters={boxMasters}
            settings={settings}
            plan={plan}
            lang={lang}
            onUpdateSettings={handleUpdateSettings}
            onAddOrder={handleAddOrder}
            onUpdateOrder={handleUpdateOrder}
            onDeleteOrder={handleDeleteOrder}
            onQuickQtyChange={handleQuickQtyChange}
            onImportOrders={handleImportOrders}
            onResetSample={handleResetSample}
          />
        )}

        {activeTab === 'fg' && (
          <FgMasterManager
            fgMasters={fgMasters}
            boxMasters={boxMasters}
            lang={lang}
            onAddFg={handleAddFg}
            onUpdateFg={handleUpdateFg}
            onDeleteFg={handleDeleteFg}
            onImportFg={handleImportFg}
            onResetFg={handleResetFg}
          />
        )}

        {activeTab === 'box' && (
          <BoxMasterManager
            boxMasters={boxMasters}
            lang={lang}
            onAddBox={handleAddBox}
            onUpdateBox={handleUpdateBox}
            onDeleteBox={handleDeleteBox}
            onImportBox={handleImportBox}
            onResetBox={handleResetBox}
          />
        )}

        {activeTab === 'manual' && <UserManualPage lang={lang} />}
      </main>
    </div>
  );
}

export default App;
