import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogOut, ChevronDown, ChevronRight, ChevronLeft, FileText, UserCircle, LayoutDashboard, X, Sun, Moon, Menu as MenuIcon, Home, MoreHorizontal, Palette, GitCommit, Search, Ticket, BookOpen, PanelLeftOpen, Globe, Mail } from 'lucide-react';
import { useTheme } from '../components/ThemeProvider';
import { useViewport } from '../hooks/useViewport';
import NotificationBell from '../components/NotificationBell';
import CommandPalette from '../components/CommandPalette';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import SipeBrandLogo from '../components/SipeBrandLogo';
import { useTickets } from '../context/TicketContext';
import ColorIcon from '../components/ColorIcon';
import WorkspaceTabsBar from '../components/workspace/WorkspaceTabsBar';
import WorkspaceTabViewport from '../components/workspace/WorkspaceTabViewport';
import SidebarCollapsedFlyout from '../components/workspace/SidebarCollapsedFlyout';
import EmailPushWatcher from '../components/email/EmailPushWatcher';
import { useWorkspaceTabShortcuts } from '../hooks/useWorkspaceTabShortcuts';
import { miCorreoNavItem, tutorialesNavItem, exploradorWebNavItem, catalogItems, bancosMenu, bancosReportes, finanzasMenu, rrhhMenu, operacionesMenu, consultasItemsRoot, consultasEstaciones, consultasOtras, securityItems, configuracionMenu, estrategiaMenu } from '../config/navigation';

import {
    LEGACY_ROUTE_REDIRECTS,
    hasRoutePermission
} from '../config/routeRegistry';
import pkg from '../../package.json';
import { getStoredUser, syncStoredUser, USER_UPDATED_EVENT } from '../utils/auth';
import api from '../services/api';
import { clearErrorLogs } from '../utils/errorDiagnostics';

const MAX_OPEN_TABS = 12;
const MAX_ALIVE_TABS = 8;
const DEFAULT_DASHBOARD_TAB = {
    path: '/dashboard',
    name: 'Dashboard',
    icon: LayoutDashboard,
    pinned: false,
    reloadNonce: 0,
    activationCount: 1
};

const sortTabsPinnedFirst = (list) => {
    const pinned = list.filter((t) => t.pinned);
    const regular = list.filter((t) => !t.pinned);
    return [...pinned, ...regular];
};

const clampRatio = (val) => Math.max(28, Math.min(72, Math.round(Number(val) * 10) / 10));

export default function DashboardLayout() {
    const navigate = useNavigate();
    const location = useLocation();
    const { theme, toggleTheme, openThemeModal } = useTheme();
    const { isMobile } = useViewport();
    const { openQuickTicket } = useTickets();
    const { addToast } = useToast();
    
    // UI State
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [hoveredFlyout, setHoveredFlyout] = useState(null);
    const closeFlyoutTimerRef = useRef(null);
    const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
    const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
    const [showAltHints, setShowAltHints] = useState(false);
    const [openMenus, setOpenMenus] = useState({
        estrategia: false,
        catalogs: false,
        consultas: false,
        consultasEstaciones: false,
        consultasOtras: false,
        security: false,
        operaciones: false,
        bancos: false,
        bancosReportes: false,
        finanzas: false,
        rrhh: false,
        configuracion: false
    });

    // Listen to toggle-command-palette custom event
    useEffect(() => {
        const handleTogglePalette = () => {
            setIsCommandPaletteOpen((prev) => !prev);
        };
        window.addEventListener('toggle-command-palette', handleTogglePalette);
        return () => window.removeEventListener('toggle-command-palette', handleTogglePalette);
    }, []);

    const [user, setUser] = useState(() => getStoredUser());
    useEffect(() => {
        const syncUserFromStorage = () => setUser(getStoredUser());
        window.addEventListener('storage', syncUserFromStorage);
        window.addEventListener(USER_UPDATED_EVENT, syncUserFromStorage);

        let lastVerifyAt = 0;
        const refreshLivePermissions = async (force = false) => {
            const now = Date.now();
            if (!force && now - lastVerifyAt < 60000) return;
            lastVerifyAt = now;
            try {
                const res = await api.get('/verify');
                if (res.data?.valid && res.data?.user) {
                    const changed = syncStoredUser(res.data.user);
                    if (changed) setUser(getStoredUser());
                }
            } catch (_) {
                // Silent fallback; global axios interceptor handles 401/403
            }
        };

        refreshLivePermissions(true);
        const handleWindowFocus = () => refreshLivePermissions(false);
        window.addEventListener('focus', handleWindowFocus);

        return () => {
            window.removeEventListener('storage', syncUserFromStorage);
            window.removeEventListener(USER_UPDATED_EVENT, syncUserFromStorage);
            window.removeEventListener('focus', handleWindowFocus);
        };
    }, []);
    const storageKey = useMemo(
        () => `sipe_admin_workspace_tabs_v1:${user?.id || user?.username || 'anon'}`,
        [user?.id, user?.username]
    );
    const hasPermission = useCallback((path) => hasRoutePermission(user, path), [user]);

    const allNavItems = useMemo(() => ([
        { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        miCorreoNavItem,
        tutorialesNavItem,
        exploradorWebNavItem,
        ...estrategiaMenu,
        ...catalogItems,
        ...operacionesMenu,
        ...bancosMenu,
        ...bancosReportes,
        ...finanzasMenu,
        ...rrhhMenu,
        ...consultasItemsRoot,
        ...consultasEstaciones,
        ...consultasOtras,
        ...securityItems,
        ...configuracionMenu
    ]), []);

    const navMetaByPath = useMemo(() => {
        const map = new Map();
        for (const item of allNavItems) {
            if (item?.path && !map.has(item.path)) {
                map.set(item.path, item);
            }
        }
        return map;
    }, [allNavItems]);

    // Tabs & Split Screen State (hydrated from localStorage per user)
    const [tabs, setTabs] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed?.tabs) && parsed.tabs.length > 0) {
                    const restored = [];
                    const seen = new Set();
                    for (const saved of parsed.tabs) {
                        const path = saved?.path;
                        if (!path || seen.has(path)) continue;
                        if (path !== '/dashboard' && !hasRoutePermission(user, path)) continue;
                        const meta = allNavItems.find((i) => i.path === path);
                        if (!meta) continue;
                        seen.add(path);
                        restored.push({
                            path,
                            name: meta.name,
                            icon: meta.icon || FileText,
                            pinned: Boolean(saved.pinned),
                            reloadNonce: 0,
                            activationCount: 1
                        });
                    }
                    if (restored.length > 0) {
                        return sortTabsPinnedFirst(restored).slice(0, MAX_OPEN_TABS);
                    }
                }
            }
        } catch {
            /* ignorar cache corrupta */
        }
        return [{ ...DEFAULT_DASHBOARD_TAB }];
    });

    const [activeTabPath, setActiveTabPath] = useState('/dashboard');
    const [split, setSplit] = useState(() => {
        let savedRatio = 50;
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed?.splitRatio) savedRatio = clampRatio(parsed.splitRatio);
        } catch {
            /* ignore */
        }
        return {
            enabled: false,
            leftTabPath: null,
            rightTabPath: null,
            focusedPane: 'left',
            ratio: savedRatio
        };
    });
    const [mountedTabPaths, setMountedTabPaths] = useState(() => new Set(['/dashboard']));

    const tabsRef = useRef(tabs);
    tabsRef.current = tabs;
    const activeTabPathRef = useRef(activeTabPath);
    activeTabPathRef.current = activeTabPath;
    const splitRef = useRef(split);
    splitRef.current = split;
    const mruOrderRef = useRef(['/dashboard']);
    const skipNextUrlSyncRef = useRef(null);
    const lastSyncedPathnameRef = useRef(null);

    const pushMru = useCallback((path) => {
        if (!path) return;
        const next = mruOrderRef.current.filter((p) => p !== path);
        next.push(path);
        mruOrderRef.current = next;
    }, []);

    // Persist tabs (only serializable fields) & split ratio per user
    useEffect(() => {
        try {
            localStorage.setItem(storageKey, JSON.stringify({
                tabs: tabs.map((t) => ({ path: t.path, pinned: Boolean(t.pinned) })),
                splitRatio: split.ratio
            }));
        } catch {
            /* ignore storage quota errors */
        }
    }, [tabs, split.ratio, storageKey]);

    // Disable split screen automatically on mobile viewport
    useEffect(() => {
        if (isMobile && splitRef.current.enabled) {
            setSplit((prev) => ({
                ...prev,
                enabled: false,
                leftTabPath: null,
                rightTabPath: null
            }));
        }
    }, [isMobile]);

    // Defer tab DOM rendering: keep active & split tabs mounted and limit memory to MAX_ALIVE_TABS
    useEffect(() => {
        setMountedTabPaths((prev) => {
            const protectedPaths = new Set([activeTabPath]);
            if (split.enabled && !isMobile) {
                if (split.leftTabPath) protectedPaths.add(split.leftTabPath);
                if (split.rightTabPath) protectedPaths.add(split.rightTabPath);
            }

            let changed = false;
            const next = new Set(prev);
            for (const p of protectedPaths) {
                if (p && !next.has(p)) {
                    next.add(p);
                    changed = true;
                }
            }
            if (!changed && next.size <= MAX_ALIVE_TABS) return prev;

            const pinnedSet = new Set(tabsRef.current.filter((t) => t.pinned).map((t) => t.path));
            if (next.size > MAX_ALIVE_TABS) {
                for (const p of [...next]) {
                    if (next.size <= MAX_ALIVE_TABS) break;
                    if (protectedPaths.has(p) || pinnedSet.has(p)) continue;
                    next.delete(p);
                    changed = true;
                }
            }
            return changed ? next : prev;
        });
    }, [activeTabPath, split.enabled, split.leftTabPath, split.rightTabPath, isMobile]);

    // Mobile UI State
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [moreOpen, setMoreOpen] = useState(false);

    const focusedTabPath = (split.enabled && !isMobile)
        ? (split.focusedPane === 'left' ? split.leftTabPath : split.rightTabPath)
        : activeTabPath;

    const resolveTabMeta = useCallback((path, fallbackMeta = null) => {
        const known = navMetaByPath.get(path);
        if (known) {
            return {
                path: known.path,
                name: known.name,
                icon: known.icon || FileText
            };
        }
        if (fallbackMeta) {
            return {
                path: fallbackMeta.path || path,
                name: fallbackMeta.name || path,
                icon: fallbackMeta.icon || FileText
            };
        }
        return { path, name: path, icon: FileText };
    }, [navMetaByPath]);

    const ensureTabEntry = useCallback((path, fallbackMeta = null, { bumpActivation = true } = {}) => {
        const meta = resolveTabMeta(path, fallbackMeta);
        setTabs((prev) => {
            const existing = prev.find((t) => t.path === meta.path);
            if (existing) {
                if (!bumpActivation) return prev;
                return prev.map((t) => (t.path === meta.path
                    ? { ...t, activationCount: (t.activationCount || 1) + 1 }
                    : t));
            }
            let base = [...prev];
            if (base.length >= MAX_OPEN_TABS) {
                const currentSplit = splitRef.current;
                const victim = base.find(
                    (t) => !t.pinned
                        && t.path !== activeTabPathRef.current
                        && t.path !== currentSplit.leftTabPath
                        && t.path !== currentSplit.rightTabPath
                ) || base.find((t) => !t.pinned && t.path !== activeTabPathRef.current);
                if (victim) {
                    base = base.filter((t) => t.path !== victim.path);
                } else {
                    addToast(`Máximo ${MAX_OPEN_TABS} pestañas abiertas (desfija o cierra una).`, 'warning', 2500);
                    return prev;
                }
            }
            return sortTabsPinnedFirst([
                ...base,
                {
                    path: meta.path,
                    name: meta.name,
                    icon: meta.icon,
                    pinned: false,
                    reloadNonce: 0,
                    activationCount: 1
                }
            ]);
        });
        return meta.path;
    }, [resolveTabMeta, addToast]);

    // Sync with URL location
    useEffect(() => {
        const resolvedPathname = LEGACY_ROUTE_REDIRECTS[location.pathname] || location.pathname;
        if (resolvedPathname !== location.pathname) {
            navigate(resolvedPathname, { replace: true });
            return;
        }

        let item = allNavItems.find((i) => i.path === resolvedPathname);
        // Rutas hijas (ej. check-designer/edit/1): abrir el tab del módulo padre
        if (!item) {
            item = allNavItems
                .filter((i) => i.path !== '/dashboard' && resolvedPathname.startsWith(i.path + '/'))
                .sort((a, b) => b.path.length - a.path.length)[0];
        }

        const targetPath = item ? item.path : (resolvedPathname === '/dashboard' ? '/dashboard' : null);
        if (!targetPath) return;

        if (!hasPermission(targetPath) && targetPath !== '/dashboard') {
            setActiveTabPath('/dashboard');
            navigate('/dashboard', { replace: true });
            return;
        }

        const pathnameChanged = lastSyncedPathnameRef.current !== resolvedPathname;
        lastSyncedPathnameRef.current = resolvedPathname;

        if (skipNextUrlSyncRef.current === targetPath) {
            skipNextUrlSyncRef.current = null;
            return;
        }

        ensureTabEntry(targetPath, item, { bumpActivation: pathnameChanged });
        setActiveTabPath(targetPath);
        pushMru(targetPath);
        if (pathnameChanged) {
            setDrawerOpen(false);
        }

        const curSplit = splitRef.current;
        if (curSplit.enabled && !isMobile) {
            if (targetPath === curSplit.leftTabPath) {
                setSplit((prev) => ({ ...prev, focusedPane: 'left' }));
            } else if (targetPath === curSplit.rightTabPath) {
                setSplit((prev) => ({ ...prev, focusedPane: 'right' }));
            } else {
                const targetSide = !curSplit.leftTabPath
                    ? 'left'
                    : (!curSplit.rightTabPath ? 'right' : curSplit.focusedPane);
                setSplit((prev) => ({
                    ...prev,
                    focusedPane: targetSide,
                    leftTabPath: targetSide === 'left' ? targetPath : prev.leftTabPath,
                    rightTabPath: targetSide === 'right' ? targetPath : prev.rightTabPath
                }));
            }
        }
    }, [location.pathname, allNavItems, hasPermission, ensureTabEntry, pushMru, navigate, isMobile]);

    // Android back: close mobile overlays before leaving the app
    useEffect(() => {
        const onPopState = () => {
            setDrawerOpen(false);
            setMoreOpen(false);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);

    const handleLogout = () => {
        clearErrorLogs();
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.dispatchEvent(new Event('sipe:auth-changed'));
        navigate('/login');
    };

    const openTab = useCallback((item) => {
        if (!item?.path) return;
        if (!hasPermission(item.path) && item.path !== '/dashboard') return;
        const targetPath = ensureTabEntry(item.path, item);
        setDrawerOpen(false);
        setActiveTabPath(targetPath);
        pushMru(targetPath);

        const curSplit = splitRef.current;
        if (curSplit.enabled && !isMobile) {
            if (targetPath === curSplit.leftTabPath) {
                setSplit((prev) => ({ ...prev, focusedPane: 'left' }));
            } else if (targetPath === curSplit.rightTabPath) {
                setSplit((prev) => ({ ...prev, focusedPane: 'right' }));
            } else {
                const targetSide = !curSplit.leftTabPath
                    ? 'left'
                    : (!curSplit.rightTabPath ? 'right' : curSplit.focusedPane);
                setSplit((prev) => ({
                    ...prev,
                    focusedPane: targetSide,
                    leftTabPath: targetSide === 'left' ? targetPath : prev.leftTabPath,
                    rightTabPath: targetSide === 'right' ? targetPath : prev.rightTabPath
                }));
            }
        }

        if (location.pathname !== targetPath) {
            skipNextUrlSyncRef.current = targetPath;
            navigate(targetPath);
        }
    }, [hasPermission, ensureTabEntry, pushMru, isMobile, location.pathname, navigate]);

    const activateTab = useCallback((path) => {
        if (!path) return;
        const curSplit = splitRef.current;
        if (curSplit.enabled && !isMobile) {
            if (path === curSplit.leftTabPath) {
                setSplit((prev) => ({ ...prev, focusedPane: 'left' }));
                setActiveTabPath(path);
                pushMru(path);
                if (location.pathname !== path) {
                    skipNextUrlSyncRef.current = path;
                    navigate(path);
                }
                return;
            }
            if (path === curSplit.rightTabPath) {
                setSplit((prev) => ({ ...prev, focusedPane: 'right' }));
                setActiveTabPath(path);
                pushMru(path);
                if (location.pathname !== path) {
                    skipNextUrlSyncRef.current = path;
                    navigate(path);
                }
                return;
            }
            const targetSide = curSplit.focusedPane || 'right';
            setSplit((prev) => ({
                ...prev,
                focusedPane: targetSide,
                leftTabPath: targetSide === 'left' ? path : prev.leftTabPath,
                rightTabPath: targetSide === 'right' ? path : prev.rightTabPath
            }));
        }

        setTabs((prev) => prev.map((t) => (t.path === path ? { ...t, activationCount: (t.activationCount || 1) + 1 } : t)));
        setActiveTabPath(path);
        pushMru(path);
        if (location.pathname !== path) {
            skipNextUrlSyncRef.current = path;
            navigate(path);
        }
    }, [isMobile, pushMru, location.pathname, navigate]);

    const closeTab = useCallback((path) => {
        const current = tabsRef.current;
        const target = current.find((t) => t.path === path);
        if (!target) return;
        if (target.pinned) {
            addToast('Desfija la pestaña antes de cerrarla', 'warning', 2200);
            return;
        }
        if (current.length <= 1 && path === '/dashboard') return;

        let nextTabs = current.filter((t) => t.path !== path);
        if (nextTabs.length === 0) {
            nextTabs = [{ ...DEFAULT_DASHBOARD_TAB }];
        }
        setTabs(nextTabs);
        mruOrderRef.current = mruOrderRef.current.filter((p) => p !== path);

        setMountedTabPaths((prev) => {
            if (!prev.has(path)) return prev;
            const next = new Set(prev);
            next.delete(path);
            return next;
        });

        const curSplit = splitRef.current;
        let nextActive = activeTabPathRef.current;

        if (curSplit.enabled && (curSplit.leftTabPath === path || curSplit.rightTabPath === path)) {
            const survivor = curSplit.leftTabPath === path ? curSplit.rightTabPath : curSplit.leftTabPath;
            nextActive = (survivor && nextTabs.some((t) => t.path === survivor))
                ? survivor
                : nextTabs[nextTabs.length - 1].path;
            setSplit((prev) => ({ ...prev, enabled: false, leftTabPath: null, rightTabPath: null }));
        } else if (nextActive === path) {
            const mruLast = [...mruOrderRef.current].reverse().find((p) => nextTabs.some((t) => t.path === p));
            nextActive = mruLast || nextTabs[nextTabs.length - 1].path;
        }

        if (nextActive && nextActive !== activeTabPathRef.current) {
            setActiveTabPath(nextActive);
            pushMru(nextActive);
            if (location.pathname !== nextActive) {
                skipNextUrlSyncRef.current = nextActive;
                navigate(nextActive);
            }
        }
    }, [addToast, pushMru, location.pathname, navigate]);

    const closeOtherTabs = useCallback((keepPath) => {
        const current = tabsRef.current;
        const nextTabs = current.filter((t) => t.path === keepPath || t.pinned);
        if (nextTabs.length === 0) return;

        const keptSet = new Set(nextTabs.map((t) => t.path));
        setTabs(nextTabs);
        mruOrderRef.current = mruOrderRef.current.filter((p) => keptSet.has(p));
        setMountedTabPaths((prev) => new Set([...prev].filter((p) => keptSet.has(p))));

        const curSplit = splitRef.current;
        if (curSplit.enabled && (!keptSet.has(curSplit.leftTabPath) || !keptSet.has(curSplit.rightTabPath))) {
            setSplit((prev) => ({ ...prev, enabled: false, leftTabPath: null, rightTabPath: null }));
        }

        const nextActive = keptSet.has(keepPath) ? keepPath : nextTabs[0].path;
        setActiveTabPath(nextActive);
        pushMru(nextActive);
        if (location.pathname !== nextActive) {
            skipNextUrlSyncRef.current = nextActive;
            navigate(nextActive);
        }
    }, [pushMru, location.pathname, navigate]);

    const closeAllTabs = useCallback(() => {
        const pinnedTabs = tabsRef.current.filter((t) => t.pinned);
        const nextTabs = pinnedTabs.length > 0 ? pinnedTabs : [{ ...DEFAULT_DASHBOARD_TAB }];
        const keptSet = new Set(nextTabs.map((t) => t.path));

        setTabs(nextTabs);
        mruOrderRef.current = [nextTabs[0].path];
        setMountedTabPaths(new Set([nextTabs[0].path]));
        setSplit((prev) => ({ ...prev, enabled: false, leftTabPath: null, rightTabPath: null }));

        const nextActive = keptSet.has(activeTabPathRef.current) ? activeTabPathRef.current : nextTabs[0].path;
        setActiveTabPath(nextActive);
        if (location.pathname !== nextActive) {
            skipNextUrlSyncRef.current = nextActive;
            navigate(nextActive);
        }
    }, [location.pathname, navigate]);

    const togglePinTab = useCallback((path) => {
        setTabs((prev) => {
            const next = prev.map((t) => (t.path === path ? { ...t, pinned: !t.pinned } : t));
            return sortTabsPinnedFirst(next);
        });
    }, []);

    const reloadTab = useCallback((path) => {
        const target = path || activeTabPathRef.current;
        if (!target) return;
        setTabs((prev) =>
            prev.map((t) => (t.path === target ? { ...t, reloadNonce: (t.reloadNonce || 0) + 1 } : t))
        );
        addToast('Pestaña recargada', 'info', 1400);
    }, [addToast]);

    const toggleSplitScreen = useCallback(() => {
        if (isMobile) return;
        const cur = splitRef.current;
        if (cur.enabled) {
            const focusedPath = (cur.focusedPane === 'left' ? cur.leftTabPath : cur.rightTabPath)
                || cur.leftTabPath
                || cur.rightTabPath
                || activeTabPathRef.current
                || '/dashboard';
            setSplit((prev) => ({ ...prev, enabled: false, leftTabPath: null, rightTabPath: null }));
            setActiveTabPath(focusedPath);
            pushMru(focusedPath);
            if (location.pathname !== focusedPath) {
                skipNextUrlSyncRef.current = focusedPath;
                navigate(focusedPath);
            }
            return;
        }
        const leftPath = activeTabPathRef.current || tabsRef.current[0]?.path || '/dashboard';
        setSplit((prev) => ({
            ...prev,
            enabled: true,
            leftTabPath: leftPath,
            rightTabPath: null,
            focusedPane: 'right'
        }));
    }, [isMobile, pushMru, location.pathname, navigate]);

    const openTabInSplit = useCallback((tabPath, side = 'right') => {
        if (isMobile || !tabPath) return;
        if (!hasPermission(tabPath) && tabPath !== '/dashboard') return;

        ensureTabEntry(tabPath);
        const cur = splitRef.current;
        const curActive = activeTabPathRef.current || tabsRef.current[0]?.path || '/dashboard';

        if (!cur.enabled) {
            // Al abrir la pestaña actualmente activa en pantalla dividida, se fija a la izquierda
            // y se abre el selector a la derecha; si es otra pestaña, se coloca frente a frente.
            if (tabPath === curActive) {
                setSplit((prev) => ({
                    ...prev,
                    enabled: true,
                    leftTabPath: tabPath,
                    rightTabPath: null,
                    focusedPane: 'right'
                }));
                return;
            }
            setSplit((prev) => ({
                ...prev,
                enabled: true,
                leftTabPath: curActive,
                rightTabPath: tabPath,
                focusedPane: 'right'
            }));
            setActiveTabPath(tabPath);
            pushMru(tabPath);
            if (location.pathname !== tabPath) {
                skipNextUrlSyncRef.current = tabPath;
                navigate(tabPath);
            }
            return;
        }

        const otherSide = side === 'left' ? 'right' : 'left';
        const currentOther = otherSide === 'left' ? cur.leftTabPath : cur.rightTabPath;

        setSplit((prev) => ({
            ...prev,
            enabled: true,
            leftTabPath: side === 'left' ? tabPath : (currentOther === tabPath ? null : prev.leftTabPath),
            rightTabPath: side === 'right' ? tabPath : (currentOther === tabPath ? null : prev.rightTabPath),
            focusedPane: side
        }));
        setActiveTabPath(tabPath);
        pushMru(tabPath);
        if (location.pathname !== tabPath) {
            skipNextUrlSyncRef.current = tabPath;
            navigate(tabPath);
        }
    }, [isMobile, hasPermission, ensureTabEntry, pushMru, location.pathname, navigate]);

    const focusSplitPane = useCallback((side) => {
        const cur = splitRef.current;
        if (!cur.enabled || isMobile) return;
        const panePath = side === 'left' ? cur.leftTabPath : cur.rightTabPath;
        setSplit((prev) => (prev.focusedPane === side ? prev : { ...prev, focusedPane: side }));
        if (panePath) {
            setActiveTabPath(panePath);
            pushMru(panePath);
            if (location.pathname !== panePath) {
                skipNextUrlSyncRef.current = panePath;
                navigate(panePath);
            }
        }
    }, [isMobile, pushMru, location.pathname, navigate]);

    const toggleFocusedPane = useCallback(() => {
        const cur = splitRef.current;
        if (!cur.enabled || isMobile) return;
        focusSplitPane(cur.focusedPane === 'left' ? 'right' : 'left');
    }, [isMobile, focusSplitPane]);

    const swapSplitPanes = useCallback(() => {
        const cur = splitRef.current;
        if (!cur.enabled || isMobile) return;
        setSplit((prev) => ({
            ...prev,
            leftTabPath: prev.rightTabPath,
            rightTabPath: prev.leftTabPath,
            focusedPane: prev.focusedPane === 'left' ? 'right' : 'left'
        }));
    }, [isMobile]);

    const clearSplitPane = useCallback((side) => {
        setSplit((prev) => ({
            ...prev,
            focusedPane: side,
            leftTabPath: side === 'left' ? null : prev.leftTabPath,
            rightTabPath: side === 'right' ? null : prev.rightTabPath
        }));
    }, []);

    const closeSplitPane = useCallback((closingSide) => {
        const cur = splitRef.current;
        if (!cur.enabled) return;
        const survivor = closingSide === 'left' ? cur.rightTabPath : cur.leftTabPath;
        const nextPath = survivor || activeTabPathRef.current || tabsRef.current[0]?.path || '/dashboard';
        setSplit((prev) => ({ ...prev, enabled: false, leftTabPath: null, rightTabPath: null }));
        setActiveTabPath(nextPath);
        pushMru(nextPath);
        if (location.pathname !== nextPath) {
            skipNextUrlSyncRef.current = nextPath;
            navigate(nextPath);
        }
    }, [pushMru, location.pathname, navigate]);

    const setSplitRatio = useCallback((pct) => {
        setSplit((prev) => ({ ...prev, ratio: clampRatio(pct) }));
    }, []);

    // Global Workspace Tab Keyboard Shortcuts (desktop only)
    useWorkspaceTabShortcuts({
        enabled: !isMobile && !isCommandPaletteOpen && !isShortcutsModalOpen,
        activateTabByIndex: (idx) => {
            const target = tabsRef.current[idx];
            if (target) activateTab(target.path);
        },
        activateLastTab: () => {
            const list = tabsRef.current;
            if (list.length > 0) activateTab(list[list.length - 1].path);
        },
        toggleLastUsedTab: () => {
            const openSet = new Set(tabsRef.current.map((t) => t.path));
            const candidate = [...mruOrderRef.current]
                .reverse()
                .find((p) => p !== activeTabPathRef.current && openSet.has(p));
            if (candidate) activateTab(candidate);
        },
        activateAdjacentTab: (delta) => {
            const list = tabsRef.current;
            if (list.length < 2) return;
            const curPath = focusedTabPath || activeTabPathRef.current;
            const idx = list.findIndex((t) => t.path === curPath);
            if (idx === -1) return;
            const nextIdx = (idx + delta + list.length) % list.length;
            activateTab(list[nextIdx].path);
        },
        closeActiveTab: () => {
            const curPath = focusedTabPath || activeTabPathRef.current;
            if (curPath) closeTab(curPath);
        },
        reloadActiveTab: () => {
            const curPath = focusedTabPath || activeTabPathRef.current;
            if (curPath) reloadTab(curPath);
        },
        toggleSplitScreen,
        toggleFocusedPane,
        setShowAltHints
    });

    // Mobile overlays: push a history state so Android back closes them first
    const openDrawer = () => {
        setDrawerOpen(true);
        window.history.pushState({ overlay: 'drawer' }, '');
    };

    const openMore = () => {
        setMoreOpen(true);
        window.history.pushState({ overlay: 'more' }, '');
    };

    const closeDrawer = () => {
        setDrawerOpen(false);
        if (window.history.state?.overlay) window.history.back();
    };

    const closeMore = () => {
        setMoreOpen(false);
        if (window.history.state?.overlay) window.history.back();
    };

    // Filtered Menus (memoized to avoid invalidating CommandPalette items on every render)
    const filteredEstrategia = useMemo(() => estrategiaMenu.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredCatalogs = useMemo(() => catalogItems.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredOperaciones = useMemo(() => operacionesMenu.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredBancosMenu = useMemo(() => bancosMenu.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredBancosReportes = useMemo(() => bancosReportes.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredFinanzasMenu = useMemo(() => finanzasMenu.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredRrhhMenu = useMemo(() => rrhhMenu.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredConsultasRoot = useMemo(() => consultasItemsRoot.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredEstaciones = useMemo(() => consultasEstaciones.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredOtras = useMemo(() => consultasOtras.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredSecurity = useMemo(() => securityItems.filter(item => hasPermission(item.path)), [hasPermission]);
    const filteredConfiguracionMenu = useMemo(() => configuracionMenu.filter(item => hasPermission(item.path)), [hasPermission]);

    const commandPaletteItems = useMemo(() => {
        const groups = [
            { category: 'General', items: [{ name: 'Dashboard Principal', path: '/dashboard', icon: LayoutDashboard }, ...(hasPermission(miCorreoNavItem.path) ? [miCorreoNavItem] : []), tutorialesNavItem, exploradorWebNavItem] },
            { category: 'Dirección Estratégica', items: filteredEstrategia },
            { category: 'Catálogos', items: filteredCatalogs },
            { category: 'Operaciones', items: filteredOperaciones },
            { category: 'Bancos', items: filteredBancosMenu },
            { category: 'Bancos · Reportes', items: filteredBancosReportes },
            { category: 'Finanzas', items: filteredFinanzasMenu },
            { category: 'Recursos Humanos', items: filteredRrhhMenu },
            { category: 'Consultas', items: filteredConsultasRoot },
            { category: 'Consultas · Estaciones', items: filteredEstaciones },
            { category: 'Consultas · Otras', items: filteredOtras },
            { category: 'Seguridad', items: filteredSecurity },
            { category: 'Configuración', items: filteredConfiguracionMenu }
        ];
        const list = [];
        const seen = new Set();
        for (const group of groups) {
            for (const item of group.items) {
                if (!seen.has(item.path)) {
                    seen.add(item.path);
                    list.push({
                        ...item,
                        category: group.category
                    });
                }
            }
        }
        return list;
    }, [
        filteredEstrategia,
        filteredCatalogs,
        filteredOperaciones,
        filteredBancosMenu,
        filteredBancosReportes,
        filteredFinanzasMenu,
        filteredRrhhMenu,
        filteredConsultasRoot,
        filteredEstaciones,
        filteredOtras,
        filteredSecurity,
        filteredConfiguracionMenu
    ]);

    const toggleMenu = (key) => {
        if (isCollapsed) return;
        setOpenMenus(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const cancelCloseFlyout = useCallback(() => {
        if (closeFlyoutTimerRef.current) {
            clearTimeout(closeFlyoutTimerRef.current);
            closeFlyoutTimerRef.current = null;
        }
    }, []);

    const closeFlyoutNow = useCallback(() => {
        cancelCloseFlyout();
        setHoveredFlyout(null);
    }, [cancelCloseFlyout]);

    const scheduleCloseFlyout = useCallback(() => {
        cancelCloseFlyout();
        closeFlyoutTimerRef.current = setTimeout(() => {
            setHoveredFlyout(null);
            closeFlyoutTimerRef.current = null;
        }, 150);
    }, [cancelCloseFlyout]);

    const openFlyoutForGroup = useCallback((group, targetEl) => {
        if (!group || !targetEl || !isCollapsed || isMobile) return;
        cancelCloseFlyout();
        const rect = targetEl.getBoundingClientRect();
        setHoveredFlyout({
            group,
            anchorRect: {
                top: rect.top,
                right: rect.right,
                bottom: rect.bottom,
                height: rect.height
            }
        });
    }, [isCollapsed, isMobile, cancelCloseFlyout]);

    useEffect(() => {
        if (!isCollapsed || isMobile) {
            cancelCloseFlyout();
            setHoveredFlyout(null);
        }
        return () => cancelCloseFlyout();
    }, [isCollapsed, isMobile, cancelCloseFlyout]);

    const sidebarGroups = useMemo(() => {
        const rawGroups = [
            {
                key: 'estrategia',
                label: 'Dirección Estratégica',
                shortLabel: 'Estrat.',
                icon: <ColorIcon icon="fluent-emoji-flat:compass" size={20} />,
                sections: [{ key: 'main', items: filteredEstrategia }]
            },
            {
                key: 'catalogs',
                label: 'Catálogos',
                shortLabel: 'Catál.',
                icon: <ColorIcon icon="flat-color-icons:opened-folder" size={20} />,
                sections: [{ key: 'main', items: filteredCatalogs }]
            },
            {
                key: 'operaciones',
                label: 'Operaciones',
                shortLabel: 'Operac.',
                icon: <ColorIcon icon="fluent-color:briefcase-24" size={20} />,
                sections: [{ key: 'main', items: filteredOperaciones }]
            },
            {
                key: 'bancos',
                label: 'Bancos',
                shortLabel: 'Bancos',
                icon: <ColorIcon icon="fluent-emoji-flat:bank" size={20} />,
                sections: [
                    { key: 'main', items: filteredBancosMenu },
                    {
                        key: 'reportes',
                        title: 'Reportes',
                        icon: <ColorIcon icon="fluent-color:data-pie-24" size={14} />,
                        items: filteredBancosReportes
                    }
                ]
            },
            {
                key: 'finanzas',
                label: 'Finanzas',
                shortLabel: 'Finanz.',
                icon: <ColorIcon icon="flat-color-icons:money-transfer" size={20} />,
                sections: [{ key: 'main', items: filteredFinanzasMenu }]
            },
            {
                key: 'rrhh',
                label: 'Recursos Humanos',
                shortLabel: 'RRHH',
                icon: <ColorIcon icon="fluent-color:people-community-24" size={20} />,
                sections: [{ key: 'main', items: filteredRrhhMenu }]
            },
            {
                key: 'consultas',
                label: 'Consultas',
                shortLabel: 'Consult.',
                icon: <ColorIcon icon="flat-color-icons:search" size={20} />,
                sections: [
                    { key: 'main', items: filteredConsultasRoot },
                    {
                        key: 'estaciones',
                        title: 'Estaciones',
                        icon: <ColorIcon icon="flat-color-icons:document" size={14} />,
                        items: filteredEstaciones
                    },
                    {
                        key: 'otras',
                        title: 'Otras',
                        icon: <ColorIcon icon="flat-color-icons:folder" size={14} />,
                        items: filteredOtras
                    }
                ]
            },
            {
                key: 'security',
                label: 'Seguridad',
                shortLabel: 'Segur.',
                icon: <ColorIcon icon="fluent-color:shield-24" size={20} />,
                sections: [{ key: 'main', items: filteredSecurity }]
            },
            {
                key: 'configuracion',
                label: 'Configuración',
                shortLabel: 'Config.',
                icon: <ColorIcon icon="fluent-color:settings-24" size={20} />,
                sections: [{ key: 'main', items: filteredConfiguracionMenu }]
            }
        ];

        return rawGroups
            .map((g) => {
                const sections = g.sections.filter((s) => Array.isArray(s.items) && s.items.length > 0);
                const pathsSet = new Set();
                sections.forEach((s) => s.items.forEach((it) => { if (it?.path) pathsSet.add(it.path); }));
                return { ...g, sections, pathsSet };
            })
            .filter((g) => g.sections.length > 0);
    }, [
        filteredEstrategia,
        filteredCatalogs,
        filteredOperaciones,
        filteredBancosMenu,
        filteredBancosReportes,
        filteredFinanzasMenu,
        filteredRrhhMenu,
        filteredConsultasRoot,
        filteredEstaciones,
        filteredOtras,
        filteredSecurity,
        filteredConfiguracionMenu
    ]);

    const renderNavItem = (item, isSubItem = false, depth = 1) => {
        const Icon = item.icon || FileText;
        const isActive = activeTabPath === item.path;
        
        let pad = '0.75rem';
        if (isSubItem && !isCollapsed) {
            pad = depth === 2 ? '3.5rem' : '2.5rem';
        }

        return (
            <div
                key={item.name}
                onClick={() => openTab(item)}
                className={`nav-item ${isActive ? 'active' : ''}`}
                style={{ 
                    cursor: 'pointer',
                    paddingLeft: pad, 
                    fontSize: isSubItem ? (depth === 2 ? '0.85rem' : '0.9rem') : '1rem' 
                }}
                title={isCollapsed ? item.name : ''}
            >
                <Icon size={isSubItem ? (depth === 2 ? 16 : 18) : 20} />
                {!isCollapsed && <span>{item.name}</span>}
            </div>
        );
    };

    const renderNavSections = (variant) => {
        const navClassName = variant === 'drawer' ? 'drawer-nav' : 'sidebar-nav';
        const collapsedRail = variant === 'sidebar' && isCollapsed;

        if (collapsedRail) {
            const dashboardItem = {
                name: 'Dashboard',
                path: '/dashboard',
                icon: (p) => <ColorIcon icon="fluent-color:home-24" size={p.size || 20} />
            };
            const TutorialesIcon = tutorialesNavItem.icon || BookOpen;
            const ExploradorIcon = exploradorWebNavItem.icon || Globe;
            const CorreoIcon = miCorreoNavItem.icon || Mail;
            const isDashboardActive = activeTabPath === '/dashboard';
            const isCorreoActive = activeTabPath === miCorreoNavItem.path;
            const isTutorialesActive = activeTabPath === tutorialesNavItem.path;
            const isExploradorActive = activeTabPath === exploradorWebNavItem.path;

            return (
                <nav
                    className={navClassName}
                    style={{ flex: 1, overflowY: 'auto' }}
                    onScroll={closeFlyoutNow}
                >
                    <button
                        type="button"
                        onClick={() => { closeFlyoutNow(); openTab(dashboardItem); }}
                        className={`sidebar-rail-item ${isDashboardActive ? 'active' : ''}`}
                        title="Dashboard"
                    >
                        <ColorIcon icon="fluent-color:home-24" size={20} />
                        <span className="sidebar-rail-label">Inicio</span>
                    </button>
                    {hasPermission(miCorreoNavItem.path) && (
                        <button
                            type="button"
                            onClick={() => { closeFlyoutNow(); openTab(miCorreoNavItem); }}
                            className={`sidebar-rail-item ${isCorreoActive ? 'active' : ''}`}
                            title={miCorreoNavItem.name}
                        >
                            <CorreoIcon size={20} />
                            <span className="sidebar-rail-label">Correo</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => { closeFlyoutNow(); openTab(tutorialesNavItem); }}
                        className={`sidebar-rail-item ${isTutorialesActive ? 'active' : ''}`}
                        title={tutorialesNavItem.name}
                    >
                        <TutorialesIcon size={20} />
                        <span className="sidebar-rail-label">Guías</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => { closeFlyoutNow(); openTab(exploradorWebNavItem); }}
                        className={`sidebar-rail-item ${isExploradorActive ? 'active' : ''}`}
                        title={exploradorWebNavItem.name}
                    >
                        <ExploradorIcon size={20} />
                        <span className="sidebar-rail-label">Web</span>
                    </button>

                    <div className="sidebar-rail-divider" />

                    {sidebarGroups.map((group) => {
                        const isGroupActive = group.pathsSet.has(activeTabPath);
                        const isFlyoutOpen = hoveredFlyout?.group?.key === group.key;
                        return (
                            <button
                                key={group.key}
                                type="button"
                                className={`sidebar-rail-item ${isGroupActive ? 'active' : ''} ${isFlyoutOpen ? 'flyout-open' : ''}`}
                                aria-haspopup="menu"
                                aria-expanded={isFlyoutOpen}
                                title={group.label}
                                onMouseEnter={(e) => openFlyoutForGroup(group, e.currentTarget)}
                                onMouseLeave={scheduleCloseFlyout}
                                onClick={(e) => {
                                    if (isFlyoutOpen) {
                                        closeFlyoutNow();
                                    } else {
                                        openFlyoutForGroup(group, e.currentTarget);
                                    }
                                }}
                            >
                                {group.icon}
                                <span className="sidebar-rail-label">{group.shortLabel}</span>
                            </button>
                        );
                    })}
                </nav>
            );
        }

        return (
            <nav className={navClassName} style={variant === 'drawer' ? undefined : { flex: 1, overflowY: 'auto' }}>
                {renderNavItem({ name: 'Dashboard', path: '/dashboard', icon: (p) => <ColorIcon icon="fluent-color:home-24" size={p.size || 20} /> })}
                {hasPermission(miCorreoNavItem.path) && renderNavItem(miCorreoNavItem)}
                {renderNavItem(tutorialesNavItem)}
                {renderNavItem(exploradorWebNavItem)}

                {filteredEstrategia.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('estrategia')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="fluent-emoji-flat:compass" size={20} />
                                {!isCollapsed && <span style={{ fontWeight: 600 }}>Dirección Estratégica</span>}
                            </div>
                            {!isCollapsed && (openMenus.estrategia ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.estrategia && !isCollapsed && filteredEstrategia.map(item => renderNavItem(item, true))}
                    </div>
                )}

                {filteredCatalogs.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('catalogs')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="flat-color-icons:opened-folder" size={20} />
                                {!isCollapsed && <span>Catálogos</span>}
                            </div>
                            {!isCollapsed && (openMenus.catalogs ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.catalogs && !isCollapsed && filteredCatalogs.map(item => renderNavItem(item, true))}
                    </div>
                )}

                {filteredOperaciones.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('operaciones')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="fluent-color:briefcase-24" size={20} />
                                {!isCollapsed && <span>Operaciones</span>}
                            </div>
                            {!isCollapsed && (openMenus.operaciones ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.operaciones && !isCollapsed && filteredOperaciones.map(item => renderNavItem(item, true))}
                    </div>
                )}

                {(filteredBancosMenu.length > 0 || filteredBancosReportes.length > 0) && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('bancos')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="fluent-emoji-flat:bank" size={20} />
                                {!isCollapsed && <span>Bancos</span>}
                            </div>
                            {!isCollapsed && (openMenus.bancos ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.bancos && !isCollapsed && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                {filteredBancosMenu.map(item => renderNavItem(item, true))}
                                {filteredBancosReportes.length > 0 && (
                                    <div>
                                        <button 
                                            className="nav-item" 
                                            onClick={() => toggleMenu('bancosReportes')} 
                                            style={{ 
                                                background: 'none', 
                                                border: 'none', 
                                                width: '100%', 
                                                textAlign: 'left', 
                                                paddingLeft: '2.5rem', 
                                                fontSize: '0.9rem', 
                                                color: 'var(--text-muted)',
                                                justifyContent: 'space-between'
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                <ColorIcon icon="fluent-color:data-pie-24" size={16} />
                                                <span>Reportes</span>
                                            </div>
                                            {openMenus.bancosReportes ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                        </button>
                                        {openMenus.bancosReportes && filteredBancosReportes.map(item => renderNavItem(item, true, 2))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {filteredFinanzasMenu.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('finanzas')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="flat-color-icons:money-transfer" size={20} />
                                {!isCollapsed && <span>Finanzas</span>}
                            </div>
                            {!isCollapsed && (openMenus.finanzas ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.finanzas && !isCollapsed && filteredFinanzasMenu.map(item => renderNavItem(item, true))}
                    </div>
                )}

                {filteredRrhhMenu.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('rrhh')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="fluent-color:people-community-24" size={20} />
                                {!isCollapsed && <span>Recursos Humanos</span>}
                            </div>
                            {!isCollapsed && (openMenus.rrhh ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.rrhh && !isCollapsed && filteredRrhhMenu.map(item => renderNavItem(item, true))}
                    </div>
                )}

                {/* Consultas Section */}
                {(filteredConsultasRoot.length > 0 || filteredEstaciones.length > 0 || filteredOtras.length > 0) && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('consultas')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="flat-color-icons:search" size={20} />
                                {!isCollapsed && <span>Consultas</span>}
                            </div>
                            {!isCollapsed && (openMenus.consultas ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.consultas && !isCollapsed && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                {filteredConsultasRoot.map(item => renderNavItem(item, true))}
                                {/* Estaciones Submenu */}
                                {filteredEstaciones.length > 0 && (
                                    <div>
                                        <button className="nav-item" onClick={() => toggleMenu('consultasEstaciones')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', paddingLeft: '2.5rem', fontSize: '0.9rem', color: 'var(--text-muted)', justifyContent: 'space-between' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                <ColorIcon icon="flat-color-icons:document" size={16} />
                                                <span>Estaciones</span>
                                            </div>
                                            {openMenus.consultasEstaciones ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                        </button>
                                        {openMenus.consultasEstaciones && filteredEstaciones.map(item => renderNavItem(item, true, 2))}
                                    </div>
                                )}
                                {/* Otras Submenu */}
                                {filteredOtras.length > 0 && (
                                    <div>
                                        <button className="nav-item" onClick={() => toggleMenu('consultasOtras')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', paddingLeft: '2.5rem', fontSize: '0.9rem', color: 'var(--text-muted)', justifyContent: 'space-between' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                <ColorIcon icon="flat-color-icons:folder" size={16} />
                                                <span>Otras</span>
                                            </div>
                                            {openMenus.consultasOtras ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                        </button>
                                        {openMenus.consultasOtras && filteredOtras.map(item => renderNavItem(item, true, 2))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {filteredSecurity.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('security')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="fluent-color:shield-24" size={20} />
                                {!isCollapsed && <span>Seguridad</span>}
                            </div>
                            {!isCollapsed && (openMenus.security ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.security && !isCollapsed && filteredSecurity.map(item => renderNavItem(item, true))}
                    </div>
                )}

                {filteredConfiguracionMenu.length > 0 && (
                    <div>
                        <button className="nav-item" onClick={() => toggleMenu('configuracion')} style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', justifyContent: isCollapsed ? 'center' : 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: isCollapsed ? '0' : '0.75rem' }}>
                                <ColorIcon icon="fluent-color:settings-24" size={20} />
                                {!isCollapsed && <span>Configuración</span>}
                            </div>
                            {!isCollapsed && (openMenus.configuracion ? <ChevronDown size={16} /> : <ChevronRight size={16} />)}
                        </button>
                        {openMenus.configuracion && !isCollapsed && filteredConfiguracionMenu.map(item => renderNavItem(item, true))}
                    </div>
                )}
            </nav>
        );
    };

    const renderTabsBar = (mobileMode = false) => (
        <WorkspaceTabsBar
            tabs={tabs}
            activeTabPath={activeTabPath}
            focusedTabPath={focusedTabPath}
            split={split}
            showAltHints={showAltHints}
            maxOpenTabs={MAX_OPEN_TABS}
            isMobile={mobileMode}
            onActivateTab={activateTab}
            onCloseTab={closeTab}
            onCloseOtherTabs={closeOtherTabs}
            onCloseAllTabs={closeAllTabs}
            onTogglePin={togglePinTab}
            onReloadTab={reloadTab}
            onToggleSplitScreen={toggleSplitScreen}
            onOpenInSplit={openTabInSplit}
            onToggleFocusedPane={toggleFocusedPane}
            onSwapPanes={swapSplitPanes}
            onOpenShortcutsModal={() => setIsShortcutsModalOpen(true)}
        />
    );

    const renderContent = () => (
        <WorkspaceTabViewport
            tabs={tabs}
            mountedTabPaths={mountedTabPaths}
            activeTabPath={activeTabPath}
            focusedTabPath={focusedTabPath}
            split={split}
            navItems={commandPaletteItems}
            isMobile={isMobile}
            hasPermission={hasPermission}
            onFocusPane={focusSplitPane}
            onOpenInSplit={openTabInSplit}
            onClearSplitPane={clearSplitPane}
            onCloseSplitPane={closeSplitPane}
            onSwapPanes={swapSplitPanes}
            onReloadTab={reloadTab}
            onSetSplitRatio={setSplitRatio}
        />
    );

    // ─────────────── Desktop Shell (sidebar + tabs) ───────────────
    const desktopShell = (
        <div className={`dashboard-layout ${isCollapsed ? 'collapsed' : ''}`}>
            <aside className="sidebar">
                {isCollapsed ? (
                    <div className="sidebar-collapsed-header">
                        <SipeBrandLogo size={28} showText={false} style={{ marginBottom: '0.15rem' }} />
                        <div className="sidebar-collapsed-btn-row">
                            <button
                                type="button"
                                onClick={() => setIsCollapsed(false)}
                                className="sidebar-collapsed-icon-btn"
                                title="Expandir menú lateral"
                                aria-label="Expandir menú lateral"
                            >
                                <PanelLeftOpen size={17} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsCommandPaletteOpen(true)}
                                className="sidebar-collapsed-icon-btn"
                                title="Buscador rápido (Ctrl + K)"
                                aria-label="Buscar en el sistema"
                            >
                                <Search size={17} />
                            </button>
                        </div>
                        <div className="sidebar-collapsed-btn-row">
                            <button
                                type="button"
                                onClick={openThemeModal}
                                className="sidebar-collapsed-icon-btn"
                                title="Personalizar Tema y Apariencia"
                                aria-label="Personalizar Tema y Apariencia"
                            >
                                <Palette size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={toggleTheme}
                                className="sidebar-collapsed-icon-btn"
                                title={theme === 'dark' ? 'Modo claro rápido' : 'Modo oscuro rápido'}
                                aria-label={theme === 'dark' ? 'Modo claro rápido' : 'Modo oscuro rápido'}
                            >
                                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0', marginBottom: '1.5rem', borderBottom: '1px solid var(--border)', gap: '0.5rem' }}>
                        <SipeBrandLogo size={30} title="SIPE" subtitle="ADMIN" compact />
                        <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                            <button
                                onClick={openThemeModal}
                                style={{ background: 'var(--hover-bg)', border: 'none', color: 'var(--text-muted)', borderRadius: '8px', cursor: 'pointer', padding: '0.4rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                title="Personalizar Tema y Apariencia"
                            >
                                <Palette size={20} />
                            </button>
                            <button
                                onClick={toggleTheme}
                                style={{ background: 'var(--hover-bg)', border: 'none', color: 'var(--text-muted)', borderRadius: '8px', cursor: 'pointer', padding: '0.4rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                title={theme === 'dark' ? 'Modo claro rápido' : 'Modo oscuro rápido'}
                            >
                                {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
                            </button>
                            <button
                                onClick={() => setIsCollapsed(true)}
                                style={{ background: 'var(--hover-bg)', border: 'none', color: 'var(--text-muted)', borderRadius: '8px', cursor: 'pointer', padding: '0.4rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                title="Colapsar menú lateral"
                                aria-label="Colapsar menú lateral"
                            >
                                <ChevronLeft size={20} />
                            </button>
                        </div>
                    </div>
                )}

                {renderNavSections('sidebar')}

                <div style={{ marginTop: 'auto', borderTop: '1px solid var(--border)', paddingTop: isCollapsed ? '0.65rem' : '1rem' }}>
                    <div
                        style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: isCollapsed ? '0.25rem 0' : '0.5rem', justifyContent: isCollapsed ? 'center' : 'flex-start' }}
                        title={isCollapsed ? `${user.nombre || user.username} (${user.role_id === 1 ? 'Administrador' : 'Usuario'})` : ''}
                    >
                        <UserCircle size={isCollapsed ? 24 : 32} color="var(--primary)" />
                        {!isCollapsed && (
                            <div>
                                <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>{user.nombre || user.username}</div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{user.role_id === 1 ? 'Administrador' : 'Usuario'}</div>
                            </div>
                        )}
                    </div>
                    {isCollapsed ? (
                        <>
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="sidebar-rail-item"
                                style={{ color: '#ef4444', marginTop: '0.2rem' }}
                                title="Cerrar Sesión"
                            >
                                <LogOut size={18} />
                                <span className="sidebar-rail-label">Salir</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => openTab({ name: 'Consulta de Cambios', path: '/dashboard/seguridad/cambios', icon: GitCommit })}
                                title={`Versión ${pkg.version} - Ver historial de cambios`}
                                className="sidebar-version-pill"
                            >
                                v{pkg.version}
                            </button>
                        </>
                    ) : (
                        <>
                            <button onClick={handleLogout} className="nav-item" style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', color: '#ef4444' }}>
                                <LogOut size={20} />
                                <span>Cerrar Sesión</span>
                            </button>
                            <button
                                onClick={() => openTab({ name: 'Consulta de Cambios', path: '/dashboard/seguridad/cambios', icon: GitCommit })}
                                title="Ver historial de cambios y actualizaciones (GitHub)"
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    padding: '0.3rem 0.5rem',
                                    textAlign: 'center',
                                    fontSize: '0.875rem',
                                    fontWeight: 600,
                                    color: 'var(--primary)',
                                    opacity: 0.95,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '0.4rem',
                                    width: '100%',
                                    borderRadius: '6px',
                                    transition: 'all 0.15s ease'
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.backgroundColor = 'rgba(16, 185, 129, 0.12)';
                                    e.currentTarget.style.textDecoration = 'underline';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.backgroundColor = 'transparent';
                                    e.currentTarget.style.textDecoration = 'none';
                                }}
                            >
                                <GitCommit size={15} style={{ opacity: 0.85 }} />
                                <span>version: {pkg.version}</span>
                            </button>
                        </>
                    )}
                </div>
            </aside>
            {isCollapsed && !isMobile && hoveredFlyout && (
                <SidebarCollapsedFlyout
                    group={hoveredFlyout.group}
                    anchorRect={hoveredFlyout.anchorRect}
                    activeTabPath={activeTabPath}
                    onSelectItem={openTab}
                    onMouseEnter={cancelCloseFlyout}
                    onMouseLeave={scheduleCloseFlyout}
                    onClose={closeFlyoutNow}
                />
            )}

            <main className="main-content">
                <div style={{ display: 'flex', alignItems: 'flex-end', background: 'var(--bg)', borderBottom: '1px solid var(--border)', paddingRight: '0.75rem' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        {renderTabsBar(false)}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', paddingLeft: '0.5rem', paddingBottom: '0.35rem', flexShrink: 0 }}>
                        <button
                            type="button"
                            onClick={() => setIsCommandPaletteOpen(true)}
                            title="Buscador rápido, calculadora y soporte (Ctrl + K)"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.45rem',
                                height: '32px',
                                padding: '0 0.65rem',
                                borderRadius: '8px',
                                border: '1px solid var(--border)',
                                background: 'var(--card-bg)',
                                color: 'var(--text-muted)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            <Search size={14} color="var(--primary)" />
                            <span>Buscar o calcular...</span>
                            <kbd
                                style={{
                                    padding: '0.1rem 0.35rem',
                                    borderRadius: '4px',
                                    background: 'var(--bg)',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.66rem',
                                    fontWeight: 700,
                                    color: 'var(--text)'
                                }}
                            >
                                Ctrl+K
                            </kbd>
                        </button>
                        <button
                            type="button"
                            onClick={() => openTab(tutorialesNavItem)}
                            title="Abrir Centro de Tutoriales paso a paso (Operaciones y Bancos)"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                height: '32px',
                                padding: '0 0.6rem',
                                borderRadius: '8px',
                                border: '1px solid rgba(16, 185, 129, 0.35)',
                                background: 'rgba(16, 185, 129, 0.1)',
                                color: '#10b981',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            <BookOpen size={14} />
                            <span>Tutoriales</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => openQuickTicket({ autoCapture: true })}
                            title="Reportar Ticket Rápido con Captura (Ctrl + Shift + K)"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                height: '32px',
                                padding: '0 0.6rem',
                                borderRadius: '8px',
                                border: '1px solid rgba(79, 70, 229, 0.35)',
                                background: 'rgba(79, 70, 229, 0.1)',
                                color: 'var(--primary)',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            <Ticket size={14} />
                            <span>Ticket</span>
                        </button>
                        <NotificationBell />
                    </div>
                </div>
                
                {renderContent()}
            </main>
        </div>
    );

    // ─────────────── Mobile Shell (single active view) ───────────────
    const currentTab = tabs.find(t => t.path === activeTabPath);
    const headerTitle = activeTabPath === '/dashboard' ? 'SIPE Admin' : (currentTab?.name || 'SIPE Admin');

    const mobileShell = (
        <div className="mobile-shell">
            <header className="mobile-header">
                <button className="header-btn" onClick={openDrawer} aria-label="Abrir menú">
                    <MenuIcon size={22} />
                </button>
                <div style={{ flex: 1, textAlign: 'center', overflow: 'hidden' }}>
                    <div className="header-title">{headerTitle}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                    <button
                        className="header-btn"
                        onClick={() => setIsCommandPaletteOpen(true)}
                        aria-label="Buscar (Ctrl+K)"
                        title="Buscar o crear ticket"
                    >
                        <Search size={20} />
                    </button>
                    <NotificationBell isMobile={true} />
                    <button className="header-btn" onClick={openMore} aria-label="Más opciones">
                        <MoreHorizontal size={22} />
                    </button>
                </div>
            </header>

            {renderTabsBar(true)}

            <main className="main-content">
                {renderContent()}
            </main>

            <nav className="bottom-nav">
                <button className={activeTabPath === '/dashboard' ? 'active' : ''} onClick={() => openTab({ name: 'Dashboard', path: '/dashboard', icon: (p) => <ColorIcon icon="fluent-color:home-24" size={p.size || 20} /> })}>
                    <Home size={20} />
                    <span>Inicio</span>
                </button>
                <button onClick={openDrawer}>
                    <MenuIcon size={20} />
                    <span>Menú</span>
                </button>
                <button onClick={openMore}>
                    <MoreHorizontal size={20} />
                    <span>Más</span>
                </button>
            </nav>

            {drawerOpen && (
                <div className="drawer-overlay" onClick={closeDrawer}>
                    <div className="drawer" onClick={e => e.stopPropagation()}>
                        <div className="drawer-header">
                            <SipeBrandLogo size={28} title="SIPE" subtitle="ADMIN" compact />
                            <button className="header-btn" onClick={closeDrawer} aria-label="Cerrar menú">
                                <X size={20} />
                            </button>
                        </div>
                        {renderNavSections('drawer')}
                        <div className="drawer-footer">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0.75rem', marginBottom: '0.25rem' }}>
                                <UserCircle size={32} color="var(--primary)" />
                                <div>
                                    <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>{user.nombre || user.username}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{user.role_id === 1 ? 'Administrador' : 'Usuario'}</div>
                                </div>
                            </div>
                            <button onClick={handleLogout} className="nav-item" style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left', color: '#ef4444' }}>
                                <LogOut size={20} />
                                <span>Cerrar Sesión</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {moreOpen && (
                <div className="more-sheet-overlay" onClick={closeMore}>
                    <div className="more-sheet" onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                            <UserCircle size={40} color="var(--primary)" />
                            <div>
                                <div style={{ fontWeight: 'bold' }}>{user.nombre || user.username}</div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{user.role_id === 1 ? 'Administrador' : 'Usuario'}</div>
                            </div>
                        </div>
                        {hasPermission(miCorreoNavItem.path) && (
                            <button className="sheet-item" onClick={() => { closeMore(); openTab(miCorreoNavItem); }}>
                                <Mail size={18} />
                                Mi Correo Corporativo
                            </button>
                        )}
                        <button className="sheet-item" onClick={() => { closeMore(); openTab(tutorialesNavItem); }}>
                            <BookOpen size={18} />
                            Centro de Tutoriales
                        </button>
                        <button className="sheet-item" onClick={() => { closeMore(); openTab(exploradorWebNavItem); }}>
                            <Globe size={18} />
                            Explorador Web Externo
                        </button>
                        <button className="sheet-item" onClick={() => { closeMore(); openQuickTicket({ autoCapture: true }); }}>
                            <Ticket size={18} />
                            Nuevo Ticket de Soporte
                        </button>
                        <button className="sheet-item" onClick={() => { closeMore(); openThemeModal(); }}>
                            <Palette size={18} />
                            Tema y Apariencia
                        </button>
                        <button className="sheet-item" onClick={toggleTheme}>
                            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                            {theme === 'dark' ? 'Modo claro rápido' : 'Modo oscuro rápido'}
                        </button>
                        <button className="sheet-item danger" onClick={handleLogout}>
                            <LogOut size={18} />
                            Cerrar Sesión
                        </button>
                        <button
                            onClick={() => {
                                openTab({ name: 'Consulta de Cambios', path: '/dashboard/seguridad/cambios', icon: GitCommit });
                                closeMore();
                            }}
                            title="Ver historial de cambios y actualizaciones (GitHub)"
                            style={{
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                textAlign: 'center',
                                fontSize: '0.825rem',
                                color: 'var(--primary)',
                                opacity: 0.95,
                                marginTop: '0.75rem',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.4rem',
                                width: '100%',
                                padding: '0.4rem 0.5rem',
                                borderRadius: '6px'
                            }}
                        >
                            <GitCommit size={15} style={{ opacity: 0.85 }} />
                            <span>version: {pkg.version}</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );

    return (
        <>
            {isMobile ? mobileShell : desktopShell}
            <EmailPushWatcher
                user={user}
                enabled={hasPermission('/dashboard/correo')}
                onOpenEmail={() => openTab(miCorreoNavItem)}
            />
            <CommandPalette
                isOpen={isCommandPaletteOpen}
                onClose={() => setIsCommandPaletteOpen(false)}
                navItems={commandPaletteItems}
                onSelectItem={openTab}
            />
            <Modal
                isOpen={isShortcutsModalOpen}
                onClose={() => setIsShortcutsModalOpen(false)}
                title="Atajos de Teclado · Pestañas y Pantalla Dividida"
                size="sm"
            >
                <div className="ws-shortcuts-list">
                    <div className="ws-shortcut-row">
                        <span>Ir a pestaña N (1 a 8) / Última pestaña</span>
                        <kbd>Alt + 1..9</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Alternar última pestaña usada (MRU)</span>
                        <kbd>Alt + Q</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Pestaña anterior / siguiente</span>
                        <kbd>Alt + RePág / AvPág</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Activar o salir de Pantalla Dividida</span>
                        <kbd>Alt + S</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Cambiar foco entre panel izquierdo y derecho</span>
                        <kbd>Alt + X</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Recargar pestaña activa</span>
                        <kbd>Alt + R</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Cerrar pestaña activa</span>
                        <kbd>Alt + W</kbd>
                    </div>
                    <div className="ws-shortcut-row">
                        <span>Ver números rápidos en pestañas</span>
                        <kbd>Mantener Alt</kbd>
                    </div>
                </div>
            </Modal>
        </>
    );
}
