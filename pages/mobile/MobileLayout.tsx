import React from 'react';
import './mobile.css';
import { LayoutDashboard, FileText, Settings, LogOut } from 'lucide-react';

interface MobileLayoutProps {
    children: React.ReactNode;
    activeTab?: 'dashboard' | 'entry' | 'report' | 'settings';
    onTabChange?: (tab: string) => void;
    showTabs?: boolean;
}

export const MobileLayout: React.FC<MobileLayoutProps> = ({
    children,
    activeTab = 'dashboard',
    onTabChange,
    showTabs = true
}) => {
    return (
        <div className="mobile-app">
            <main style={{
                flex: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
                WebkitOverflowScrolling: 'touch',
                minHeight: 0
            }}>
                {children}
            </main>

            {showTabs && (
                <nav className="mobile-tab-bar">
                    <div
                        className={`mobile-tab-item ${activeTab === 'dashboard' ? 'active' : ''}`}
                        onClick={() => onTabChange?.('dashboard')}
                    >
                        <LayoutDashboard size={24} className="mobile-tab-icon" />
                        <span>Dash</span>
                    </div>

                    <div
                        className={`mobile-tab-item ${activeTab === 'entry' ? 'active' : ''}`}
                        onClick={() => onTabChange?.('entry')}
                    >
                        <div style={{
                            width: '40px',
                            height: '40px',
                            background: 'var(--ios-blue)',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'white',
                            marginBottom: '4px',
                            marginTop: '-24px',
                            boxShadow: '0 4px 10px rgba(0,122,255,0.4)',
                            border: '2px solid var(--ios-background)'
                        }}>
                            <span style={{ fontSize: '24px', fontWeight: 300 }}>+</span>
                        </div>
                        <span>Entry</span>
                    </div>

                    <div
                        className={`mobile-tab-item ${activeTab === 'report' ? 'active' : ''}`}
                        onClick={() => onTabChange?.('report')}
                    >
                        <FileText size={24} className="mobile-tab-icon" />
                        <span>Report</span>
                    </div>
                    <div
                        className={`mobile-tab-item ${activeTab === 'settings' ? 'active' : ''}`}
                        onClick={() => onTabChange?.('settings')}
                    >
                        <Settings size={24} className="mobile-tab-icon" />
                        <span>Config</span>
                    </div>
                </nav>
            )}
        </div>
    );
};
