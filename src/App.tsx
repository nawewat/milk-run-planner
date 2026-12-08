import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Database,
  FileSpreadsheet,
  LayoutGrid,
  Package,
} from 'lucide-react';
import {
  BoxAppearanceManager,
  BoxMasterManager,
  ErpSidebar,
  ExcelUploadPage,
  Header,
  MasterDataManager,
  PresetBar,
  SmartAlertPanel,
  SummaryKPIs,
  UserManualPage,
  type ErpScreenId,
} from './components/dashboard';
import {
  PalletInspector,
  Truck3DView,
  TruckLayoutView,
} from './components/visualizer';
import {
  DEFAULT_PRESET_ID,
  SAMPLE_PRESETS,
  clonePresetItems,
  getSamplePresetById,
} from './data/sampleData';
import { applyRecommendations, calculateMilkRunPlan } from './engine';
import {
  loadAppearanceStore,
  resetAppearanceStore,
  saveAppearanceStore,
  type BoxAppearanceConfig,
  type BoxAppearanceStore,
} from './types/appearance';
import {
  loadBoxMasters,
  resetBoxMasters,
  saveBoxMasters,
  type BoxMasterRecord,
} from './types/boxMaster';
import type { BoxCategory, BoxItem } from './types/milkrun';
import {
  downloadExcelTemplate,
  exportToCsv,
  exportToExcel,
} from './utils/excelIO';

interface RecommendationBackup {
  items: BoxItem[];
  pulledItemIds: string[];
  summaryText: string;
}

type TruckViewMode = '3d' | '2d';

export function App() {
  const [activeScreen, setActiveScreen] = useState<ErpScreenId>('MR0101');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);

  const [activePresetId, setActivePresetId] =
    useState<string>(DEFAULT_PRESET_ID);
  const [items, setItems] = useState<BoxItem[]>(() =>
    clonePresetItems(getSamplePresetById(DEFAULT_PRESET_ID))
  );
  const [hasModifications, setHasModifications] = useState<boolean>(false);
  const [pulledItemIds, setPulledItemIds] = useState<string[]>([]);
  const [appliedRecommendationBackup, setAppliedRecommendationBackup] =
    useState<RecommendationBackup | null>(null);
  const [isPreviewingProjected, setIsPreviewingProjected] =
    useState<boolean>(false);
  const [selectedPalletNumber, setSelectedPalletNumber] = useState<
    number | null
  >(1);
  const [truckViewMode, setTruckViewMode] = useState<TruckViewMode>('3d');

  // Box Master state (persisted in localStorage)
  const [boxMasters, setBoxMasters] = useState<BoxMasterRecord[]>(() =>
    loadBoxMasters()
  );

  // Extensible Box Appearance & Texture Store (persisted in localStorage)
  const [appearanceStore, setAppearanceStore] = useState<BoxAppearanceStore>(
    () => loadAppearanceStore()
  );
  const [appearanceStorageError, setAppearanceStorageError] = useState<
    string | null
  >(null);
  const [appearanceFocus, setAppearanceFocus] = useState<{
    mode: 'category' | 'sku';
    category: BoxCategory;
    sku: string | null;
  }>({
    mode: 'category',
    category: 'BLACK',
    sku: null,
  });

  const inspectorSectionRef = useRef<HTMLDivElement>(null);

  // Box Master persistence handlers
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

  const handleAddBoxMaster = useCallback(
    (record: Omit<BoxMasterRecord, 'id'>) => {
      const id = `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      updateBoxMasters((prev) => [...prev, { id, ...record }]);
    },
    [updateBoxMasters]
  );

  const handleUpdateBoxMaster = useCallback(
    (updated: BoxMasterRecord) => {
      updateBoxMasters((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
    },
    [updateBoxMasters]
  );

  const handleDeleteBoxMaster = useCallback(
    (id: string) => {
      updateBoxMasters((prev) => prev.filter((m) => m.id !== id));
    },
    [updateBoxMasters]
  );

  const handleImportBoxMasters = useCallback(
    (records: BoxMasterRecord[], mode: 'replace' | 'append') => {
      updateBoxMasters((prev) =>
        mode === 'replace' ? records : [...prev, ...records]
      );
    },
    [updateBoxMasters]
  );

  const handleResetBoxMasters = useCallback(() => {
    setBoxMasters(resetBoxMasters());
  }, []);

  // Appearance persistence handlers
  const persistAppearanceStore = useCallback(
    (updater: (prev: BoxAppearanceStore) => BoxAppearanceStore) => {
      setAppearanceStore((prev) => {
        const next = updater(prev);
        const res = saveAppearanceStore(next);
        setAppearanceStorageError(res.ok ? null : (res.error ?? null));
        return next;
      });
    },
    []
  );

  const handleUpdateCategoryAppearance = useCallback(
    (category: BoxCategory, patch: Partial<BoxAppearanceConfig> | null) => {
      persistAppearanceStore((prev) => {
        const nextCategoryOverrides = { ...prev.categoryOverrides };
        if (patch === null) {
          delete nextCategoryOverrides[category];
        } else {
          nextCategoryOverrides[category] = {
            ...(nextCategoryOverrides[category] ?? {}),
            ...patch,
            updatedAt: new Date().toISOString(),
          };
        }
        return {
          ...prev,
          categoryOverrides: nextCategoryOverrides,
        };
      });
    },
    [persistAppearanceStore]
  );

  const handleUpdateSkuAppearance = useCallback(
    (sku: string, patch: Partial<BoxAppearanceConfig> | null) => {
      const skuKey = sku.trim();
      if (!skuKey) return;
      persistAppearanceStore((prev) => {
        const nextSkuOverrides = { ...prev.skuOverrides };
        if (patch === null) {
          delete nextSkuOverrides[skuKey];
        } else {
          nextSkuOverrides[skuKey] = {
            ...(nextSkuOverrides[skuKey] ?? {}),
            ...patch,
            updatedAt: new Date().toISOString(),
          };
        }
        return {
          ...prev,
          skuOverrides: nextSkuOverrides,
        };
      });
    },
    [persistAppearanceStore]
  );

  const handleResetAllAppearances = useCallback(() => {
    setAppearanceStore(resetAppearanceStore());
    setAppearanceStorageError(null);
  }, []);

  const handleOpenAppearanceForSku = useCallback(
    (sku: string) => {
      const matched = items.find((i) => i.sku === sku);
      setAppearanceFocus({
        mode: 'sku',
        category: matched?.category ?? 'BLACK',
        sku,
      });
      setActiveScreen('MM0203');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [items]
  );

  // Core Load Plan Calculation
  const pulledIdSet = useMemo(() => new Set(pulledItemIds), [pulledItemIds]);

  const plan = useMemo(
    () => calculateMilkRunPlan(items, pulledIdSet),
    [items, pulledIdSet]
  );

  const canPreview =
    isPreviewingProjected &&
    plan.recommendation.triggered &&
    Boolean(plan.recommendation.projectedPlan);

  const displayedPlan =
    canPreview && plan.recommendation.projectedPlan
      ? plan.recommendation.projectedPlan
      : plan;

  useEffect(() => {
    if (displayedPlan.pallets.length === 0) {
      if (selectedPalletNumber !== null) {
        setSelectedPalletNumber(null);
      }
      return;
    }

    const exists = displayedPlan.pallets.some(
      (p) => p.palletNumber === selectedPalletNumber
    );
    if (!exists) {
      setSelectedPalletNumber(displayedPlan.pallets[0].palletNumber);
    }
  }, [displayedPlan.pallets, selectedPalletNumber]);

  const selectedPallet = useMemo(
    () =>
      displayedPlan.pallets.find(
        (p) => p.palletNumber === selectedPalletNumber
      ) ??
      displayedPlan.pallets[0] ??
      null,
    [displayedPlan.pallets, selectedPalletNumber]
  );

  const handleSelectPalletFromTruck3D = useCallback((palletNumber: number) => {
    setSelectedPalletNumber(palletNumber);
    window.setTimeout(() => {
      inspectorSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  }, []);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = getSamplePresetById(presetId);
    setActivePresetId(preset.id);
    setItems(clonePresetItems(preset));
    setHasModifications(false);
    setPulledItemIds([]);
    setAppliedRecommendationBackup(null);
    setIsPreviewingProjected(false);
    setSelectedPalletNumber(1);
  }, []);

  const handleResetPreset = useCallback(() => {
    const preset = getSamplePresetById(activePresetId || DEFAULT_PRESET_ID);
    setActivePresetId(preset.id);
    setItems(clonePresetItems(preset));
    setHasModifications(false);
    setPulledItemIds([]);
    setAppliedRecommendationBackup(null);
    setIsPreviewingProjected(false);
    setSelectedPalletNumber(1);
  }, [activePresetId]);

  const handleImportOrderItems = useCallback(
    (importedItems: BoxItem[], mode: 'replace' | 'append') => {
      setActivePresetId('custom');
      setItems((prev) =>
        mode === 'replace' ? importedItems : [...prev, ...importedItems]
      );
      setHasModifications(true);
      if (mode === 'replace') {
        setPulledItemIds([]);
        setAppliedRecommendationBackup(null);
      }
      setIsPreviewingProjected(false);
      setSelectedPalletNumber(1);
    },
    []
  );

  const handleExportExcel = useCallback(() => {
    exportToExcel(items, displayedPlan);
  }, [items, displayedPlan]);

  const handleExportCsv = useCallback(() => {
    exportToCsv(items);
  }, [items]);

  const handleApplyRecommendations = useCallback(() => {
    if (
      !plan.recommendation.triggered ||
      plan.recommendation.recommendedItems.length === 0
    ) {
      return;
    }

    const totalPulledBoxes = plan.recommendation.recommendedItems.reduce(
      (sum, r) => sum + r.pullQuantity,
      0
    );
    const summaryText = `Pulled +${totalPulledBoxes} boxes (${plan.recommendation.recommendedItems.length} SKUs)`;

    const previousCurrentIds = new Set(
      items.filter((i) => i.cycle === 'current').map((i) => i.id)
    );
    const updatedItems = applyRecommendations(items, plan.recommendation);

    const newlyPulledIds = updatedItems
      .filter((i) => i.cycle === 'current' && !previousCurrentIds.has(i.id))
      .map((i) => i.id);

    setAppliedRecommendationBackup({
      items: items.map((i) => ({ ...i })),
      pulledItemIds: [...pulledItemIds],
      summaryText,
    });
    setItems(updatedItems);
    setPulledItemIds((prev) =>
      Array.from(new Set([...prev, ...newlyPulledIds]))
    );
    setHasModifications(true);
    setIsPreviewingProjected(false);
  }, [items, plan.recommendation, pulledItemIds]);

  const handleUndoRecommendations = useCallback(() => {
    if (!appliedRecommendationBackup) return;
    setItems(appliedRecommendationBackup.items.map((i) => ({ ...i })));
    setPulledItemIds([...appliedRecommendationBackup.pulledItemIds]);
    setAppliedRecommendationBackup(null);
    setIsPreviewingProjected(false);
  }, [appliedRecommendationBackup]);

  const handleTogglePreview = useCallback(() => {
    setIsPreviewingProjected((prev) => !prev);
  }, []);

  const handleAddItem = useCallback((newItem: Omit<BoxItem, 'id'>) => {
    const id = `sku-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev, { id, ...newItem }]);
    setHasModifications(true);
    setIsPreviewingProjected(false);
  }, []);

  const handleUpdateItem = useCallback((updated: BoxItem) => {
    setItems((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    setHasModifications(true);
    setIsPreviewingProjected(false);
  }, []);

  const handleDeleteItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setPulledItemIds((prev) => prev.filter((pid) => pid !== id));
    setHasModifications(true);
    setIsPreviewingProjected(false);
  }, []);

  const handleQuickQuantityChange = useCallback(
    (id: string, newQuantity: number) => {
      if (!Number.isFinite(newQuantity) || newQuantity < 1) return;
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, quantity: Math.floor(newQuantity) } : item
        )
      );
      setHasModifications(true);
      setIsPreviewingProjected(false);
    },
    []
  );

  const handleToggleCycle = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, cycle: item.cycle === 'current' ? 'next' : 'current' }
          : item
      )
    );
    setPulledItemIds((prev) => prev.filter((pid) => pid !== id));
    setHasModifications(true);
    setIsPreviewingProjected(false);
  }, []);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  return (
    <div className="min-h-screen bg-[#eef3f8] text-slate-900">
      {/* Authentic G-TAP Blue Gradient ERP Top Bar */}
      <Header
        activeScreen={activeScreen}
        onNavigate={setActiveScreen}
        onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        onExportExcel={handleExportExcel}
        onReset={handleResetPreset}
        onPrint={handlePrint}
      />

      {/* ERP Shell: Collapsible Left TreeView Sidebar + Main Workspace */}
      <div className="flex min-h-[calc(100vh-42px)]">
        <ErpSidebar
          activeScreen={activeScreen}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileSidebarOpen}
          trucksUsed={displayedPlan.trucksUsed}
          totalPallets={displayedPlan.totalPallets}
          truckCapacityPallets={displayedPlan.truckCapacityPallets}
          overallUtilizationPct={displayedPlan.overallUtilizationPct}
          totalSkus={items.length}
          onSelectScreen={setActiveScreen}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="min-w-0 flex-1 p-2.5 sm:p-3.5">
          <div className="mx-auto max-w-[1520px] space-y-2.5">
            {/* [MR0101] Load Summary & Alert */}
            {activeScreen === 'MR0101' && (
              <>
                <PresetBar
                  presets={SAMPLE_PRESETS}
                  activePresetId={activePresetId}
                  hasModifications={hasModifications}
                  onSelectPreset={handleSelectPreset}
                  onResetPreset={handleResetPreset}
                  onOpenExcelUpload={() => setActiveScreen('IO0301')}
                  onDownloadExcelTemplate={downloadExcelTemplate}
                  onExportExcel={handleExportExcel}
                  onExportCsv={handleExportCsv}
                />

                <SummaryKPIs
                  plan={displayedPlan}
                  isPreviewingProjected={canPreview}
                />

                <SmartAlertPanel
                  plan={plan}
                  isPreviewingProjected={canPreview}
                  canUndo={appliedRecommendationBackup !== null}
                  appliedCountSummary={
                    appliedRecommendationBackup?.summaryText ?? null
                  }
                  onApplyRecommendations={handleApplyRecommendations}
                  onUndoRecommendations={handleUndoRecommendations}
                  onTogglePreview={handleTogglePreview}
                />

                {/* Compact ERP Quick-Navigation Bar */}
                <div className="no-print erp-panel flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="text-xs font-bold text-[#153e75]">
                    Quick Actions
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveScreen('MR0102')}
                      className="erp-btn-primary"
                    >
                      <Box className="h-3.5 w-3.5" />
                      <span>Open 3D Truck &amp; Pallet Simulator</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('MM0201')}
                      className="erp-btn"
                    >
                      <Package className="h-3.5 w-3.5 text-[#1a5eb8]" />
                      <span>Master กล่อง ({boxMasters.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('MM0202')}
                      className="erp-btn"
                    >
                      <Database className="h-3.5 w-3.5 text-[#1a5eb8]" />
                      <span>Order / SKU Master ({items.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveScreen('IO0301')}
                      className="erp-btn"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Upload Excel / CSV</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* [MR0102] 3D Truck & Pallet Simulator */}
            {activeScreen === 'MR0102' && (
              <>
                <PresetBar
                  presets={SAMPLE_PRESETS}
                  activePresetId={activePresetId}
                  hasModifications={hasModifications}
                  onSelectPreset={handleSelectPreset}
                  onResetPreset={handleResetPreset}
                  onOpenExcelUpload={() => setActiveScreen('IO0301')}
                  onDownloadExcelTemplate={downloadExcelTemplate}
                  onExportExcel={handleExportExcel}
                  onExportCsv={handleExportCsv}
                />

                <SummaryKPIs
                  plan={displayedPlan}
                  isPreviewingProjected={canPreview}
                />

                {(plan.recommendation.triggered ||
                  appliedRecommendationBackup !== null) && (
                  <SmartAlertPanel
                    plan={plan}
                    isPreviewingProjected={canPreview}
                    canUndo={appliedRecommendationBackup !== null}
                    appliedCountSummary={
                      appliedRecommendationBackup?.summaryText ?? null
                    }
                    onApplyRecommendations={handleApplyRecommendations}
                    onUndoRecommendations={handleUndoRecommendations}
                    onTogglePreview={handleTogglePreview}
                  />
                )}

                {/* Truck 3D / 2D Switcher */}
                <div className="no-print flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTruckViewMode('3d')}
                      className={
                        truckViewMode === '3d' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      <Box className="h-3.5 w-3.5" />
                      <span>3D Truck Simulator (10 Bays × 2 Tiers)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTruckViewMode('2d')}
                      className={
                        truckViewMode === '2d' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span>2D Floor Map (Tier 1 &amp; Tier 2)</span>
                    </button>
                  </div>
                </div>

                {truckViewMode === '3d' ? (
                  <Truck3DView
                    pallets={displayedPlan.pallets}
                    trucksUsed={displayedPlan.trucksUsed}
                    selectedPalletNumber={selectedPallet?.palletNumber ?? null}
                    onSelectPallet={handleSelectPalletFromTruck3D}
                    appearanceStore={appearanceStore}
                  />
                ) : (
                  <TruckLayoutView
                    pallets={displayedPlan.pallets}
                    trucksUsed={displayedPlan.trucksUsed}
                    selectedPalletNumber={selectedPallet?.palletNumber ?? null}
                    onSelectPallet={setSelectedPalletNumber}
                    appearanceStore={appearanceStore}
                  />
                )}

                <div ref={inspectorSectionRef} className="scroll-mt-12">
                  <PalletInspector
                    pallet={selectedPallet}
                    allPallets={displayedPlan.pallets}
                    onSelectPallet={setSelectedPalletNumber}
                    appearanceStore={appearanceStore}
                  />
                </div>
              </>
            )}

            {/* [MM0201] Master กล่อง (Box Master) */}
            {activeScreen === 'MM0201' && (
              <BoxMasterManager
                boxMasters={boxMasters}
                onAddMaster={handleAddBoxMaster}
                onUpdateMaster={handleUpdateBoxMaster}
                onDeleteMaster={handleDeleteBoxMaster}
                onImportMasters={handleImportBoxMasters}
                onResetMasters={handleResetBoxMasters}
              />
            )}

            {/* [MM0202] Order / SKU Master Data */}
            {activeScreen === 'MM0202' && (
              <MasterDataManager
                items={items}
                boxMasters={boxMasters}
                unplacedItems={displayedPlan.unplacedItems}
                warnings={displayedPlan.warnings}
                appearanceStore={appearanceStore}
                onAddItem={handleAddItem}
                onUpdateItem={handleUpdateItem}
                onDeleteItem={handleDeleteItem}
                onQuickQuantityChange={handleQuickQuantityChange}
                onToggleCycle={handleToggleCycle}
                onOpenAppearanceForSku={handleOpenAppearanceForSku}
                onUpdateSkuAppearance={handleUpdateSkuAppearance}
                onOpenExcelUpload={() => setActiveScreen('IO0301')}
                onExportExcel={handleExportExcel}
              />
            )}

            {/* [MM0203] Container 3D Appearance */}
            {activeScreen === 'MM0203' && (
              <BoxAppearanceManager
                items={items}
                appearanceStore={appearanceStore}
                initialMode={appearanceFocus.mode}
                initialCategory={appearanceFocus.category}
                initialSku={appearanceFocus.sku}
                storageError={appearanceStorageError}
                onUpdateCategoryAppearance={handleUpdateCategoryAppearance}
                onUpdateSkuAppearance={handleUpdateSkuAppearance}
                onResetAllAppearances={handleResetAllAppearances}
              />
            )}

            {/* [IO0301] Upload / Export Excel & CSV */}
            {activeScreen === 'IO0301' && (
              <ExcelUploadPage
                items={items}
                boxMasters={boxMasters}
                plan={displayedPlan}
                onImportOrderItems={handleImportOrderItems}
                onImportBoxMasters={handleImportBoxMasters}
              />
            )}

            {/* [HP0401] User Manual */}
            {activeScreen === 'HP0401' && <UserManualPage />}
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
