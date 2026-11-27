import React from 'react';

interface ConfigStatsProps {
    plantsCount: number;
    unitsCount: number;
    activeDefinitions: number;
}

export function ConfigStats({ plantsCount, unitsCount, activeDefinitions }: ConfigStatsProps) {
    return (
        <dl className="qc-config-stats">
            <div><dt>Plants</dt><dd>{plantsCount}</dd></div>
            <div><dt>Units</dt><dd>{unitsCount}</dd></div>
            <div><dt>Active samples</dt><dd>{activeDefinitions}</dd></div>
        </dl>
    );
}
