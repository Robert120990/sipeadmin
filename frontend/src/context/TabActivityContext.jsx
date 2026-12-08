import React, { createContext, useContext, useMemo } from 'react';

export const TabActivityContext = createContext({
    tabPath: null,
    isActive: true,
    isVisible: true,
    isSplitView: false,
    pane: 'single',
    activationCount: 1,
});

/**
 * Proveedor por panel/pestaña para indicar a los módulos internos si son visibles,
 * si poseen el foco actual (en Pantalla Dividida) y cuántas veces han sido activados.
 */
export function TabActivityProvider({
    tabPath,
    isActive = true,
    isVisible = true,
    isSplitView = false,
    pane = 'single',
    activationCount = 1,
    children,
}) {
    const value = useMemo(
        () => ({
            tabPath,
            isActive,
            isVisible,
            isSplitView,
            pane,
            activationCount,
        }),
        [tabPath, isActive, isVisible, isSplitView, pane, activationCount]
    );

    return (
        <TabActivityContext.Provider value={value}>
            {children}
        </TabActivityContext.Provider>
    );
}

export function useTabActivity() {
    return useContext(TabActivityContext);
}
