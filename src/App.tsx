import { writeOrders, previousOrders, downloadOrders } from './data/orderDatabase';
import { getSupplierBoxCodes, palletPatternKey } from './types/palletPattern';
import { findPalletStackBlock } from './engine/palletStacking';
import { planningSettingsForVehicle, selectedVehicleForSettings, vehiclesForSettings } from './types/vehicleMaster';
import { resolveOrderRows } from './types/fgMaster';
import { validateOrder } from './utils/orderValidation';
import { roundKey } from './types/milkrun';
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
  loadSettings,


  saveSettings,
} from './data/sampleData';
import { calculateMilkRunPlan } from './engine';
import type { Lang } from './i18n/translations';
import {
  loadBoxMasters,
  saveBoxMasters,
  type BoxMasterRecord,
} from './types/boxMaster';
import {
  loadFgMasters,
  saveFgMasters,
  type FgMasterRecord,
} from './types/fgMaster';
import type { OrderRow, PalletSettings } from './types/milkrun';
import {
  loadPalletPatterns,
  savePalletPatterns,
  type PalletPatternTemplate,
} from './types/palletPattern';
import { exportOrdersToCsv, exportPlanToExcel } from './utils/excelIO';
import type { AppAccount } from './types/account';
import { buildFullBackup, parseFullBackup } from './data/fullBackup';
import { kv } from './data/kvStore';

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

function readConfiguration(): PalletSettings {
  const existing = loadSettings();
  return { ...existing, vehicleProfiles: vehiclesForSettings(existing), selectedVehicleId: selectedVehicleForSettings(existing).id };
}

export function App({ initial, account }: { initial: { revision: number; rows: OrderRow[] }; account?: AppAccount }) {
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
  const [snapshot, setSnapshot] = useState(initial);
  const orders = snapshot.rows;
  const [configuration, setSettings] = useState<PalletSettings>(readConfiguration);
  const settings = useMemo(() => planningSettingsForVehicle(configuration), [configuration]);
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

  const handleSelectVehicle = (id: string) => {
    handleUpdateSettings({ vehicleProfiles: vehiclesForSettings(configuration), selectedVehicleId: id });
  };

  // Order CRUD + Persistence
  const updateOrders = useCallback(
    async (updater: (prev: OrderRow[]) => OrderRow[]) => {
      try {
        setSnapshot(await writeOrders(snapshot, updater(snapshot.rows)));
        return true;
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ');
        return false;
      }
    }, [snapshot]
  );

  const handleAddOrder = useCallback(
    (order: Omit<OrderRow, 'id'>) => {
      const id = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      return updateOrders((prev) => [...prev, { id, ...order }]);
    },
    [updateOrders]
  );

  const handleUpdateOrder = useCallback(
    (updated: OrderRow) => {
      return updateOrders((prev) =>
        prev.map((o) => (o.id === updated.id ? updated : o))
      );
    },
    [updateOrders]
  );

  const handleDeleteOrder = useCallback(
    (id: string) => {
      return updateOrders((prev) => prev.filter((o) => o.id !== id));
    },
    [updateOrders]
  );

  const handleDeleteAllOrders = useCallback(() => {
    updateOrders(() => []);
  }, [updateOrders]);

  const handleQuickQtyChange = useCallback(
    (id: string, qtyBox: number) => {
      return updateOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, qtyBox } : o))
      );
    },
    [updateOrders]
  );

  const handleImportOrders = useCallback(
    (imported: OrderRow[], mode: 'replace' | 'append') => {
      return updateOrders((prev) =>
        mode === 'replace' ? imported : [...prev, ...imported]
      );
    },
    [updateOrders]
  );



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

  const handleSavePattern = useCallback((pattern: PalletPatternTemplate): boolean => {
    const key = palletPatternKey(pattern.supplier, pattern.deliveryPoint);
    const allowed = getSupplierBoxCodes(fgMasters, pattern.supplier);
    if (!pattern.boxes.length || pattern.boxes.some((box) => !allowed.has(box.boxNo.trim().toUpperCase())) ||
      savedPatterns.some((item) => item.id === pattern.id && palletPatternKey(item.supplier, item.deliveryPoint) !== key)) return false;
    const next = [pattern, ...savedPatterns.filter(
      (item) => palletPatternKey(item.supplier, item.deliveryPoint) !== key
    )];
    if (!savePalletPatterns(next)) return false;
    setSavedPatterns(next);
    return true;
  }, [fgMasters, savedPatterns]);

  const handleRestoreBackup = useCallback(async (file: File) => {
    const th = lang === 'th';
    try {
      const backup = parseFullBackup(await file.text());
      const c = backup.counts;
      const summary = [
        `${th ? 'ออเดอร์' : 'Orders'}: ${c.orders}`,
        c.fgMaster !== undefined && `FG: ${c.fgMaster}`,
        c.boxMaster !== undefined && `${th ? 'กล่อง' : 'Boxes'}: ${c.boxMaster}`,
        c.palletPatterns !== undefined && `${th ? 'แพทเทิร์น' : 'Patterns'}: ${c.palletPatterns}`,
        c.settings && (th ? 'การตั้งค่า' : 'Settings'),
      ].filter(Boolean).join('\n');
      if (!window.confirm((th ? 'แทนที่ข้อมูลปัจจุบันด้วยไฟล์สำรองนี้?\n\n' : 'Replace your current data with this backup?\n\n') + summary)) return;
      backup.datasets.forEach((value, key) => kv().set(key, value));
      setFgMasters(loadFgMasters());
      setBoxMasters(loadBoxMasters());
      setSettings(readConfiguration());
      setSavedPatterns(loadPalletPatterns());
      if (await updateOrders(() => backup.orders)) window.alert(th ? 'กู้คืนข้อมูลเรียบร้อย' : 'Backup restored');
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error));
    }
  }, [lang, updateOrders]);

  const handleDeletePattern = useCallback((id: string): boolean => {
    const next = savedPatterns.filter((pattern) => pattern.id !== id);
    if (!savePalletPatterns(next)) return false;
    setSavedPatterns(next);
    return true;
  }, [savedPatterns]);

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
    if (!plan.rounds.some((r) => roundKey(r) === selectedBinTime)) {
      setSelectedBinTime(roundKey(plan.rounds[0]));
    }
  }, [plan.rounds, selectedBinTime]);

  const [exportFormat, setExportFormat] = useState<'xlsx' | 'csv'>();
  const handleExportExcel = () => setExportFormat('xlsx');
  const exportReview = useMemo(() => {
    if (!exportFormat) return null;
    const currentPlan = calculateMilkRunPlan(orders, fgMasters, boxMasters, settings, savedPatterns);
    const issues = orders.flatMap((order, index) =>
      validateOrder(order, true, lang).map((issue) => `${lang === 'th' ? 'แถว' : 'Row'} ${index + 1} · ${order.fgCode} · ${issue}`)
    );
    if (!orders.length) issues.push(lang === 'th' ? 'ไม่มีออเดอร์ให้ส่งออก' : 'There are no orders to export');
    const ids = new Set<string>();
    const duplicateWarnings: string[] = [];
    const orderSignatures = new Map<string, number>();
    orders.forEach((order, index) => {
      if (ids.has(order.id)) issues.push(`#${index + 1} · Order ID: ${order.id}`);
      ids.add(order.id);
      const { id, ...fields } = order;
      const signature = JSON.stringify(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)));
      const otherRow = orderSignatures.get(signature);
      if (otherRow !== undefined) {
        duplicateWarnings.push(lang === 'th'
          ? `ออเดอร์ข้อมูลเหมือนกันที่แถว ${otherRow} และ ${index + 1}`
          : `Orders on rows ${otherRow} and ${index + 1} have identical data`);
      } else {
        orderSignatures.set(signature, index + 1);
      }
    });
    currentPlan.unplacedOrders.forEach(({ order, reason, unplacedQty }) => {
      issues.push(`${order.fgCode} · ${order.date ?? '—'} ${order.binTime} · ×${unplacedQty} · ${reason}`);
    });
    const expected = orders.reduce((sum, order) => sum + order.qtyBox, 0);
    if (currentPlan.totalBoxes !== expected && !currentPlan.unplacedOrders.length) {
      issues.push(lang === 'th' ? 'จำนวนกล่องในแผนไม่ตรงกับออเดอร์' : 'Planned box count differs from the orders');
    }
    for (const round of currentPlan.rounds) {
      const bayHeights = new Map<string, number>();
      const is4w = round.vehicleType === '4w';
      const truck = is4w ? settings.truck4W : settings.truck6W;
      const topTiers = new Map<string, number>();
      for (const pallet of round.pallets) {
        const key = `${pallet.truckNumber}/${pallet.bayNumber}`;
        topTiers.set(key, Math.max(topTiers.get(key) ?? 0, pallet.tier));
      }
      for (const pallet of round.pallets) {
        const key = `${pallet.truckNumber}/${pallet.bayNumber}`;
        if (!is4w) {
          const stackBlock = findPalletStackBlock(pallet.layers);
          if ((pallet.noPalletStack || stackBlock) && pallet.tier < (topTiers.get(key) ?? 0)) {
            issues.push(`${roundKey(round)} · P${pallet.palletNumber} · ${lang === 'th' ? 'ห้ามวางพาเลตทับ' : 'Do not stack on top'}`);
          }
        }
        if (pallet.layers.some((layer) => layer.boxes.some(
          (box) => box.deliveryPoint.trim().toUpperCase() !== pallet.deliveryPoint.trim().toUpperCase()
        ))) {
          issues.push(`${roundKey(round)} · P${pallet.palletNumber} · ${lang === 'th' ? 'ปนจุดส่ง' : 'Mixed delivery points'}`);
        }
        const height = (bayHeights.get(key) ?? 0) + pallet.totalHeightWithBase;
        bayHeights.set(key, height);
        if (height > truck.height + 1e-6) {
          issues.push(`${roundKey(round)} · Trip/Bay ${key} · ${height.toFixed(3)} m > ${truck.height} m`);
        }
      }
    }
    const warnings = currentPlan.rounds.flatMap((round) =>
      round.pallets.flatMap((pallet) => {
        if (pallet.isFloorZone) return [];
        const reason = findPalletStackBlock(pallet.layers);
        return reason === 'uneven-top' || reason === 'uneven-support'
          ? [`${roundKey(round)} · Trip ${pallet.truckNumber} · P${pallet.palletNumber} · ${lang === 'th' ? 'ห้ามวางพาเลตทับ · ผิวบนต่างระดับ' : 'Do not stack on top · Uneven top'}`]
          : [];
      })
    );
    return { plan: currentPlan, issues, warnings, duplicateWarnings };
  }, [exportFormat, orders, fgMasters, boxMasters, settings, savedPatterns, lang]);

  const confirmExport = () => {
    if (!exportReview || exportReview.issues.length) return;
    if (exportFormat === 'csv') {
      const suppliers = new Map(resolveOrderRows(orders, fgMasters, boxMasters).map(
        (order) => [order.id, order.supplier]
      ));
      exportOrdersToCsv(orders, suppliers);
    } else {
      exportPlanToExcel(orders, exportReview.plan, fgMasters, boxMasters);
    }
    setExportFormat(undefined);
  };

  const handleOpenTruck3D = useCallback((binTime?: string) => {
    if (binTime) setSelectedBinTime(binTime);
    setActivePage('truck3d');
  }, []);

  return (
    <div className={`flex bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100 ${activePage === 'simulator' ? 'min-h-screen lg:h-dvh lg:overflow-hidden' : 'min-h-screen'}`}>
      {exportReview && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/50 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="export-review-title"
            className="w-full max-w-xl space-y-4 rounded-xl bg-white p-5 shadow-xl dark:bg-slate-900">
            <h2 id="export-review-title" className="text-lg font-semibold">
              {lang === 'th' ? 'ตรวจสอบก่อนส่งออก' : 'Review before export'}
            </h2>
            <p>{orders.length} {lang === 'th' ? 'ออเดอร์' : 'orders'} · {exportReview.plan.totalBoxes} {lang === 'th' ? 'กล่องในแผน' : 'planned boxes'} · {exportReview.plan.totalTrucks} {lang === 'th' ? 'เที่ยวรถ' : 'trips'}</p>
            <p className="text-sm">{[...new Set(orders.map((order) => order.date).filter(Boolean))].sort().join(', ')}</p>
            <div className="max-h-[45dvh] space-y-3 overflow-y-auto">
              {exportReview.issues.length ? <ul className="list-disc space-y-1 pl-5 text-sm text-rose-600 dark:text-rose-400">
                {exportReview.issues.map((issue, index) => <li key={index}>{issue}</li>)}
              </ul> : <p className="text-sm">{lang === 'th' ? 'ข้อมูลออเดอร์ครบและยอดกล่องตรงกับแผน' : 'Order data is complete and box counts match.'}</p>}
              {exportReview.duplicateWarnings.length > 0 && <ul className="rounded bg-amber-100 p-3 text-sm text-amber-950">
                {exportReview.duplicateWarnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>}
              {exportReview.warnings.length > 0 && <div className="rounded bg-amber-100 p-3 text-sm text-amber-950">
                <strong>{lang === 'th' ? 'ชั้นรองรับมีผิวต่างระดับ' : 'Uneven supporting layers'}</strong>
                <ul>{exportReview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
              </div>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-flat" onClick={() => setExportFormat(undefined)}>
                {lang === 'th' ? 'ยกเลิก' : 'Cancel'}
              </button>
              {exportReview.issues.length > 0 && <button type="button" className="btn-flat" onClick={() => {
                setExportFormat(undefined);
                setActivePage('orders');
              }}>{lang === 'th' ? 'กลับไปแก้ออเดอร์' : 'Edit orders'}</button>}
              <button type="button" className="btn-primary disabled:opacity-50"
                disabled={exportReview.issues.length > 0} onClick={confirmExport}>
                {lang === 'th' ? 'ยืนยันส่งออก' : 'Confirm export'} {exportFormat?.toUpperCase()}
              </button>
            </div>
          </section>
        </div>
      )}
      <Sidebar
        activePage={activePage}
        lang={lang}
        darkMode={darkMode}
        mobileOpen={mobileMenuOpen}
        onSelectPage={setActivePage}
        onChangeLang={handleChangeLang}
        onToggleDarkMode={handleToggleDarkMode}
        onCloseMobile={() => setMobileMenuOpen(false)}
        account={account}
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

        <main className={`mx-auto w-full flex-1 ${activePage === 'settings' ? 'max-w-none' : 'max-w-[1440px]'} ${activePage === 'simulator' ? 'min-h-0 p-2 sm:px-4' : 'p-4 sm:p-6'}`}>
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
              onSelectVehicle={handleSelectVehicle}
              onOpenTruck3D={handleOpenTruck3D}
              onOpenOrders={() => setActivePage('orders')}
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
              onSelectVehicle={handleSelectVehicle}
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
              onSelectVehicle={handleSelectVehicle}
              onOpenSettings={() => setActivePage('settings')}
              onAddOrder={handleAddOrder}
              onUpdateOrder={handleUpdateOrder}
              onDeleteOrder={handleDeleteOrder}
              onDeleteAllOrders={handleDeleteAllOrders}
              onQuickQtyChange={handleQuickQtyChange}
              onImportOrders={handleImportOrders}
              onExport={setExportFormat}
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
            />
          )}

          {activePage === 'settings' && <section className="panel-card mb-4 flex flex-col gap-3 p-4">
            <div>
              <h2 className="font-semibold">{lang === 'th' ? 'สำรองและกู้คืนข้อมูล' : 'Backup and restore'}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'th'
                  ? 'ไฟล์เดียวรวมออเดอร์ ข้อมูล FG ข้อมูลกล่อง การตั้งค่า และแพทเทิร์นพาเลท ควรดาวน์โหลดเก็บไว้เป็นระยะ เช่น สัปดาห์ละครั้ง'
                  : 'One file with your orders, FG master, box master, settings and pallet patterns. Download one regularly, e.g. weekly.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-primary" onClick={() => downloadOrders(buildFullBackup(orders),
                `milk-run-backup-${new Date().toISOString().slice(0, 10)}.json`)}>
                {lang === 'th' ? 'ดาวน์โหลดสำรองข้อมูลทั้งหมด' : 'Download full backup'}
              </button>
              <label className="btn-flat cursor-pointer">
                {lang === 'th' ? 'กู้คืนจากไฟล์สำรอง…' : 'Restore from backup…'}
                <input type="file" accept=".json,application/json" className="sr-only" onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void handleRestoreBackup(file);
                }}/>
              </label>
              <button className="btn-flat" onClick={async () => {
                try {
                  const rows = await previousOrders();
                  if (window.confirm(lang === 'th' ? 'กู้คืนออเดอร์ก่อนบันทึกล่าสุด?' : 'Restore the previous orders?')) await updateOrders(() => rows);
                } catch (error) { window.alert(String(error)); }
              }}>{lang === 'th' ? 'ย้อนออเดอร์ที่บันทึกล่าสุด' : 'Undo last order save'}</button>
            </div>
          </section>}
          {activePage === 'settings' && (
            <SettingsView
              settings={configuration}
              lang={lang}
              onUpdateSettings={handleUpdateSettings}
            />
          )}

          {activePage === 'manual' && <UserManualPage lang={lang} />}
          {activePage === 'users' && account?.renderUsersPage?.(lang)}
        </main>
      </div>
    </div>
  );
}

export default App;
