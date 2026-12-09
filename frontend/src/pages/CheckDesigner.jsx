import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import useDesigner from '../modules/check-designer/hooks/useDesigner';
import FormatManager from '../modules/check-designer/components/layout/FormatManager';
import DesignerView from '../modules/check-designer/components/layout/DesignerView';

/**
 * Página principal del Diseñador de Impresión de Cheques.
 *
 * Mantiene el formatId activo en memoria mientras se navega a otras pestañas keep-alive
 * para no perder trabajo sin guardar dentro del editor visual.
 */
export default function CheckDesigner() {
    const { formatId: routeFormatId } = useParams();
    const location = useLocation();
    const [activeFormatId, setActiveFormatId] = useState(routeFormatId || null);
    const designerState = useDesigner();
    const { cargarFormato, isLoading } = designerState;

    useEffect(() => {
        if (location.pathname.startsWith('/dashboard/bancos/check-designer')) {
            setActiveFormatId(routeFormatId || null);
        }
    }, [location.pathname, routeFormatId]);

    // Si hay un formatId activo, cargamos los datos de ese formato.
    useEffect(() => {
        if (activeFormatId) {
            cargarFormato(activeFormatId);
        }
    }, [activeFormatId, cargarFormato]);

    // Si estamos en modo edición y aún estamos cargando, mostramos un estado de carga.
    if (activeFormatId && isLoading) {
        return <div className="p-8 text-center text-muted">Cargando diseñador...</div>;
    }

    // Si hay un formatId activo, mostramos el diseñador visual.
    if (activeFormatId) {
        // Pasamos todo el estado y las funciones del hook al DesignerView
        return <DesignerView {...designerState} />;
    }

    // Si no hay formatId, mostramos la lista de formatos.
    return <FormatManager />;
}
