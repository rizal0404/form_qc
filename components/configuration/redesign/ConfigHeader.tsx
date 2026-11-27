import React from 'react';
import { Breadcrumb } from '../../layout/Breadcrumb';

export function ConfigHeader({ title }: { title: string }) {
    return (
        <header className="qc-config-header">
            <Breadcrumb variant="refero" items={[{ label: 'Configuration' }, { label: title }]} />
        </header>
    );
}
