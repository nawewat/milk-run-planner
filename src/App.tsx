import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, LayoutGrid } from 'lucide-react';
import {
  BoxAppearanceManager,
  Header,
  MasterDataManager,
  PresetBar,
  SmartAlertPanel,
  SummaryKPIs,
  type MainViewMode,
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
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  TRUCK_MAX_PALLETS,
  type BoxCategory,
  type BoxItem,
} from './types/milkrun';

interface RecommendationBackup {
  items: BoxItem[];
  pulledItemIds: string[];
  summaryText: string;
}

type TruckViewMode = '3d' | '2d';

export function App() {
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
  const [activeTab, setActiveTab] = useState<MainViewMode>('all');
  const [truckViewMode, setTruckViewMode] = useState<TruckViewMode>('3d');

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
    const fresh = resetAppearanceStore();
    setAppearanceStore(fresh);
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
      setActiveTab('appearance');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [items]
  );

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

  // Keep selectedPalletNumber synced to an existing pallet in displayedPlan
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

  const totalCurrentSkus = useMemo(
    () => items.filter((i) => i.cycle === 'current').length,
    [items]
  );
  const totalNextSkus = useMemo(
    () => items.filter((i) => i.cycle === 'next').length,
    [items]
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

  const handleExportJson = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      presetId: activePresetId,
      items,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `milk-run-plan-${activePresetId || 'custom'}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [activePresetId, items]);

  const handleImportItems = useCallback((importedItems: BoxItem[]) => {
    setActivePresetId('custom');
    setItems(importedItems);
    setHasModifications(true);
    setPulledItemIds([]);
    setAppliedRecommendationBackup(null);
    setIsPreviewingProjected(false);
    setSelectedPalletNumber(1);
  }, []);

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
    const summaryText = `ดึงออเดอร์รอบถัดไป ${plan.recommendation.recommendedItems.length} รายการ (+${totalPulledBoxes} กล่อง)`;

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

  const showPlannerSection = activeTab === 'all' || activeTab === 'planner';
  const showMasterDataSection =
    activeTab === 'all' || activeTab === 'masterdata';
  const showAppearanceSection = activeTab === 'appearance';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-900">
      <Header
        viewMode={activeTab}
        onViewModeChange={setActiveTab}
        totalCurrentSkus={totalCurrentSkus}
        totalNextSkus={totalNextSkus}
        onPrint={handlePrint}
      />

      <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6">
        {/* Preset Switcher & Import/Export */}
        <PresetBar
          presets={SAMPLE_PRESETS}
          activePresetId={activePresetId}
          hasModifications={hasModifications}
          onSelectPreset={handleSelectPreset}
          onResetPreset={handleResetPreset}
          onExportJson={handleExportJson}
          onImportItems={handleImportItems}
        />

        {/* Executive KPI Strip */}
        <SummaryKPIs
          plan={displayedPlan}
          isPreviewingProjected={canPreview}
        />

        {/* Smart Alert & Recommendation Engine Panel */}
        {!showAppearanceSection && (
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

        {/* Dedicated Box Appearance & 3D Texture Studio */}
        {showAppearanceSection && (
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

        {/* Visualizer Section: 3D Truck Simulator / 2D Floor Map + 3D/2D Pallet Inspector */}
        {showPlannerSection && (
          <div className="space-y-5">
            {/* Truck 3D / 2D Segmented Switcher */}
            <div className="space-y-3">
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xs">
                  <button
                    type="button"
                    onClick={() => setTruckViewMode('3d')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-bold transition-colors ${
                      truckViewMode === '3d'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5 text-sky-400" />
                    <span>จำลองรถ 3 มิติ (3D Truck Simulator)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTruckViewMode('2d')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-bold transition-colors ${
                      truckViewMode === '2d'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>ผังพื้นรถ 2 มิติ (2D Floor Map)</span>
                  </button>
                </div>

                <span className="text-xs text-slate-500">
                  คลิกที่ Pallet บนรถเพื่อซูมตรวจสอบชั้นวาง 3D/2D และทิศทางบาร์โค้ดด้านล่าง
                </span>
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
            </div>

            <div ref={inspectorSectionRef} className="scroll-mt-20">
              <PalletInspector
                pallet={selectedPallet}
                allPallets={displayedPlan.pallets}
                onSelectPallet={setSelectedPalletNumber}
                appearanceStore={appearanceStore}
              />
            </div>
          </div>
        )}

        {/* Interactive Master Data & SKU CRUD Manager */}
        {showMasterDataSection && (
          <MasterDataManager
            items={items}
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
          />
        )}
      </main>

      {/* Industrial Footer */}
      <footer className="no-print mt-8 border-t border-slate-200 bg-white/80 py-4 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>
            <strong className="text-slate-700">
              Milk Run Load Planner &amp; 3D Palletization
            </strong>{' '}
            — Client-Side Logistics Planning &amp; Three.js 3D Simulator
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            Constraints: {TRUCK_MAX_PALLETS} Pallets/Truck •{' '}
            {PALLET_WIDTH.toFixed(2)}×{PALLET_LENGTH.toFixed(2)}×
            {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m (Base{' '}
            {PALLET_BASE_HEIGHT.toFixed(2)}m / Net {PALLET_NET_HEIGHT.toFixed(2)}
            m) • Outward-Edge Label • 2D Rotation Only
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
