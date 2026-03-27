import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AppState {
    // ── Sidebar layout ──────────────────────────────────────────────────────
    sidebarCollapsed: boolean;
    toggleSidebar: () => void;
    setSidebarCollapsed: (collapsed: boolean) => void;

    // ── Selection state (synced across Sidebar + content) ───────────────────
    selectedPlantId: string | null;
    selectedSubUnitId: string | null;
    setSelectedPlantId: (id: string | null) => void;
    setSelectedSubUnitId: (id: string | null) => void;

    // ── Menu expansion state (replaces local useState in Sidebar) ───────────
    expandedMenus: Record<string, boolean>;
    setExpandedMenus: (expandedMenus: Record<string, boolean>) => void;
    setExpandedMenu: (menuId: string, expanded: boolean) => void;
    toggleExpandedMenu: (menuId: string) => void;
}

export const useAppStore = create<AppState>()(
    persist(
        (set) => ({
            // Defaults
            sidebarCollapsed: false,
            selectedPlantId: null,
            selectedSubUnitId: null,
            expandedMenus: {},

            // Actions
            toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
            setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
            setSelectedPlantId: (id) => set({ selectedPlantId: id }),
            setSelectedSubUnitId: (id) => set({ selectedSubUnitId: id }),
            setExpandedMenus: (expandedMenus) => set({ expandedMenus }),
            setExpandedMenu: (menuId, expanded) =>
                set((state) => ({
                    expandedMenus: { ...state.expandedMenus, [menuId]: expanded },
                })),
            toggleExpandedMenu: (menuId) =>
                set((state) => ({
                    expandedMenus: {
                        ...state.expandedMenus,
                        [menuId]: !state.expandedMenus[menuId],
                    },
                })),
        }),
        {
            name: 'cemlab-app',
            // Persist sidebar layout + selection + menu expansion across sessions
            partialize: (state) => ({
                sidebarCollapsed: state.sidebarCollapsed,
                selectedPlantId: state.selectedPlantId,
                expandedMenus: state.expandedMenus,
            }),
        }
    )
);
