import React from 'react';
import Modal from '../Modal';
import EmailSettingsPanel from './EmailSettingsPanel';

export default function EmailConfigModal({ open, onClose, config, user, onSaved, onDeleted }) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title="Configuración de Correo Corporativo (IMAP/SMTP)"
        >
            <EmailSettingsPanel
                config={config}
                user={user}
                onSaved={onSaved}
                onDeleted={() => {
                    onDeleted?.();
                    onClose?.();
                }}
            />
        </Modal>
    );
}
