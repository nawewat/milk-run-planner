import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  BoxMasterManager,
  DashboardView,
  FgMasterManager,
  Header,
  OrdersView,
  PalletSimulatorView,
  SettingsView,
  Sidebar,
  TruckView,
  UserManualPage,
  type AppPageId,
} from './components/dashboard';
import {
  loadOrders,
  loadSettings,
  resetOrders,
  resetSettings,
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
import type { OrderRow, PalletSettings, VehicleType } from './types/milkrun';
import {
  loadPalletPatterns,
  savePalletPatterns,
  type PalletPatternTemplate,
} from './types/palletPattern';
import { exportPlanToExcel } from './utils/excelIO';

const LANG_STORAGE_KEY = 'milkrun-lang-v1';
const DARK_MODE_STORAGE_KEY = 'milkrun-darkmode-v1';

function loadInitialLang(): Lang {
  if (typeof window === 'undefined' || !window.localStorage) return 'th';
  try {
    const val = window.localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'en' ? 'en' : 'th';
  } catch {
    return 'th';
  }
}

function loadInitialDarkMode(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function App() {
  const [activePage, setActivePage] = useState<AppPageId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [lang, setLang] = useState<Lang>(() => loadInitialLang());
  const [darkMode, setDarkMode] = useState<boolean>(() => loadInitialDarkMode());
  const [boxMasters, setBoxMasters] = useState<BoxMasterRecord[]>(() =>
    loadBoxMasters()
  );
  const [fgMasters, setFgMasters] = useState<FgMasterRecord[]>(() =>
    loadFgMasters()
  );
  const [orders, setOrders] = useState<OrderRow[]>(() => loadOrders());
  const [settings, setSettings] = useState<PalletSettings>(() => loadSettings());
  const [savedPatterns, setSavedPatterns] = useState<PalletPatternTemplate[]>(() =>
    loadPalletPatterns()
  );
  const [selectedBinTime, setSelectedBinTime] = useState<string>('08:00');

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', darkMode);
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(DARK_MODE_STORAGE_KEY, String(darkMode));
      } catch {
        // Ignore storage errors
      }
    }
  }, [darkMode]);

  const handleToggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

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

  const handleChangeVehicleType = useCallback(
    (vehicleType: VehicleType) => {
      handleUpdateSettings({ vehicleType });
    },
    [handleUpdateSettings]
  );

  const handleResetSettings = useCallback(() => {
    setSettings(resetSettings());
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

  const handleDeleteAllOrders = useCallback(() => {
    updateOrders(() => []);
  }, [updateOrders]);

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

  const handleDeleteAllFg = useCallback(() => {
    updateFgMasters(() => []);
  }, [updateFgMasters]);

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

  const handleDeleteAllBoxes = useCallback(() => {
    updateBoxMasters(() => []);
  }, [updateBoxMasters]);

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

  const handleSavePattern = useCallback((pattern: PalletPatternTemplate) => {
    setSavedPatterns((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.id === pattern.id ||
          (p.supplier.trim().toUpperCase() === pattern.supplier.trim().toUpperCase() &&
            p.deliveryPoint.trim().toUpperCase() === pattern.deliveryPoint.trim().toUpperCase())
      );
      const next =
        idx >= 0 ? prev.map((p, i) => (i === idx ? pattern : p)) : [pattern, ...prev];
      savePalletPatterns(next);
      return next;
    });
  }, []);

  const handleDeletePattern = useCallback((id: string) => {
    setSavedPatterns((prev) => {
      const next = prev.filter((p) => p.id !== id);
      savePalletPatterns(next);
      return next;
    });
  }, []);

  // Defer heavy load-plan recalculation so input typing & button clicks respond immediately (< 16ms)
  const deferredOrders = useDeferredValue(orders);
  const deferredFgMasters = useDeferredValue(fgMasters);
  const deferredBoxMasters = useDeferredValue(boxMasters);
  const deferredSettings = useDeferredValue(settings);
  const deferredSavedPatterns = useDeferredValue(savedPatterns);

  const plan = useMemo(
    () =>
      calculateMilkRunPlan(
        deferredOrders,
        deferredFgMasters,
        deferredBoxMasters,
        deferredSettings,
        deferredSavedPatterns
      ),
    [
      deferredOrders,
      deferredFgMasters,
      deferredBoxMasters,
      deferredSettings,
      deferredSavedPatterns,
    ]
  );
  const deferredPlan = useDeferredValue(plan);

  useEffect(() => {
    if (plan.rounds.length === 0) {
      setSelectedBinTime('');
      return;
    }
    if (!plan.rounds.some((r) => r.binTime === selectedBinTime)) {
      setSelectedBinTime(plan.rounds[0].binTime);
    }
  }, [plan.rounds, selectedBinTime]);

  const handleExportExcel = useCallback(() => {
    exportPlanToExcel(orders, plan);
  }, [orders, plan]);

  const handleOpenTruck3D = useCallback((binTime?: string) => {
    if (binTime) setSelectedBinTime(binTime);
    setActivePage('truck3d');
  }, []);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      {/* Clean NexERP Left Sidebar */}
      <Sidebar
        activePage={activePage}
        lang={lang}
        darkMode={darkMode}
        mobileOpen={mobileMenuOpen}
        onSelectPage={setActivePage}
        onChangeLang={handleChangeLang}
        onToggleDarkMode={handleToggleDarkMode}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Right Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          activePage={activePage}
          lang={lang}
          darkMode={darkMode}
          onChangeLang={handleChangeLang}
          onToggleDarkMode={handleToggleDarkMode}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          onExportExcel={handleExportExcel}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {activePage === 'simulator' && (
            <PalletSimulatorView
              boxMasters={boxMasters}
              fgMasters={fgMasters}
              settings={settings}
              savedPatterns={savedPatterns}
              lang={lang}
              darkMode={darkMode}
              onSavePattern={handleSavePattern}
              onDeletePattern={handleDeletePattern}
            />
          )}

          {activePage === 'dashboard' && (
            <DashboardView
              plan={plan}
              settings={settings}
              selectedBinTime={selectedBinTime}
              lang={lang}
              darkMode={darkMode}
              onSelectBinTime={setSelectedBinTime}
              onChangeVehicleType={handleChangeVehicleType}
              onOpenTruck3D={handleOpenTruck3D}
              onOpenOrders={() => setActivePage('orders')}
              onLoadSample={handleResetSample}
              onExportExcel={handleExportExcel}
            />
          )}

          {activePage === 'truck3d' && (
            <TruckView
              plan={deferredPlan}
              settings={settings}
              selectedBinTime={selectedBinTime}
              lang={lang}
              darkMode={darkMode}
              onSelectBinTime={setSelectedBinTime}
            />
          )}

          {activePage === 'orders' && (
            <OrdersView
              orders={orders}
              fgMasters={fgMasters}
              boxMasters={boxMasters}
              settings={settings}
              plan={plan}
              lang={lang}
              onChangeVehicleType={handleChangeVehicleType}
              onUpdateSettings={handleUpdateSettings}
              onAddOrder={handleAddOrder}
              onUpdateOrder={handleUpdateOrder}
              onDeleteOrder={handleDeleteOrder}
              onDeleteAllOrders={handleDeleteAllOrders}
              onQuickQtyChange={handleQuickQtyChange}
              onImportOrders={handleImportOrders}
              onResetSample={handleResetSample}
            />
          )}

          {activePage === 'fg' && (
            <FgMasterManager
              fgMasters={fgMasters}
              boxMasters={boxMasters}
              lang={lang}
              onAddFg={handleAddFg}
              onUpdateFg={handleUpdateFg}
              onDeleteFg={handleDeleteFg}
              onDeleteAllFg={handleDeleteAllFg}
              onImportFg={handleImportFg}
              onResetFg={handleResetFg}
            />
          )}

          {activePage === 'box' && (
            <BoxMasterManager
              boxMasters={boxMasters}
              lang={lang}
              darkMode={darkMode}
              onAddBox={handleAddBox}
              onUpdateBox={handleUpdateBox}
              onDeleteBox={handleDeleteBox}
              onDeleteAllBoxes={handleDeleteAllBoxes}
              onImportBox={handleImportBox}
              onResetBox={handleResetBox}
            />
          )}

          {activePage === 'settings' && (
            <SettingsView
              settings={settings}
              lang={lang}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
            />
          )}

          {activePage === 'manual' && <UserManualPage lang={lang} />}
        </main>
      </div>
    </div>
  );
}

export default App;
