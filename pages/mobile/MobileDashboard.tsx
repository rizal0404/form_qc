import React, { useState } from 'react';
import { MobileLayout } from './MobileLayout';
import { MobileDataEntry } from './MobileDataEntry';
import { MobileReportView } from './MobileReportView';
import { UserProfile } from '../../types';
import { api } from '../../services/apiProvider';
import { ChevronRight, LogOut, User, Activity, Bell } from 'lucide-react';

interface MobileDashboardProps {
    userProfile: UserProfile | null;
}

export const MobileDashboard: React.FC<MobileDashboardProps> = ({ userProfile }) => {
    const [activeTab, setActiveTab] = useState('dashboard');

    // --- Views ---

    // 1. Dashboard View
    const DashboardView = () => (
        <div className="animate-fade-in">
            <div className="mobile-header">
                <h1 className="mobile-h1">Summary</h1>
                <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: '#F2F2F7',
                    border: '1px solid #E5E5EA',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '16px',
                    fontWeight: '600',
                    color: 'var(--ios-blue)',
                    boxShadow: 'var(--ios-shadow-sm)'
                }}>
                    {userProfile?.full_name?.charAt(0) || 'U'}
                </div>
            </div>

            <div className="mobile-h2">Quick Status</div>
            <div className="mobile-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '0.5px solid var(--ios-separator)' }}>
                    <span className="mobile-body" style={{ color: 'var(--ios-text-secondary)' }}>Date</span>
                    <span className="mobile-body" style={{ fontWeight: 600 }}>{new Date().toLocaleDateString()}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="mobile-body" style={{ color: 'var(--ios-text-secondary)' }}>User Role</span>
                    <span className="status-badge success" style={{ textTransform: 'capitalize' }}>
                        {userProfile?.role || 'Guest'}
                    </span>
                </div>
            </div>

            <div className="mobile-h2">Recent Activity</div>
            <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center', justifyContent: 'center', padding: '32px' }}>
                <Activity size={48} color="var(--ios-text-secondary)" opacity={0.3} />
                <span className="mobile-caption">No recent activity to show</span>
            </div>
        </div>
    );

    // 1.5 Data Entry View
    const DataEntryView = () => (
        <MobileDataEntry userProfile={userProfile} />
    );

    // 2. Report View
    const ReportView = () => (
        <MobileReportView userProfile={userProfile} />
    );

    // 3. Settings View (Config)
    const SettingsView = () => {
        const handleSignOut = async () => {
            if (confirm('Are you sure you want to sign out?')) {
                await api.auth.signOut();
            }
        };

        return (
            <div className="animate-fade-in">
                <div className="mobile-header">
                    <h1 className="mobile-h1">Settings</h1>
                </div>

                <div className="mobile-h2">Account</div>
                <div className="mobile-list-group">
                    <div className="mobile-list-item">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <User size={20} color="var(--ios-text-secondary)" />
                            <span className="mobile-body">{userProfile?.full_name || 'User'}</span>
                        </div>
                    </div>
                    <div className="mobile-list-item">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <Bell size={20} color="var(--ios-text-secondary)" />
                            <span className="mobile-body">Notifications</span>
                        </div>
                        <div style={{ width: '51px', height: '31px', background: '#34C759', borderRadius: '30px', position: 'relative' }}>
                            <div style={{ width: '27px', height: '27px', background: 'white', borderRadius: '50%', position: 'absolute', right: '2px', top: '2px', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }}></div>
                        </div>
                    </div>
                </div>

                <div className="mobile-h2">System</div>
                <div className="mobile-list-group">
                    <div className="mobile-list-item" onClick={() => window.location.hash = ''}>
                        <span className="mobile-body" style={{ color: 'var(--ios-blue)' }}>Switch to Desktop View</span>
                        <ChevronRight size={20} color="var(--ios-text-secondary)" />
                    </div>
                </div>

                <div className="mobile-list-group">
                    <div className="mobile-list-item" onClick={handleSignOut}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <LogOut size={20} color="var(--ios-red)" />
                            <span className="mobile-body" style={{ color: 'var(--ios-red)' }}>Sign Out</span>
                        </div>
                    </div>
                </div>

                <p className="mobile-caption" style={{ textAlign: 'center', marginTop: '20px' }}>
                    CemLab QC v1.0.0 (Mobile)
                </p>
            </div>
        );
    };

    return (
        <MobileLayout activeTab={activeTab as any} onTabChange={setActiveTab}>
            {activeTab === 'dashboard' && <DashboardView />}
            {activeTab === 'entry' && <DataEntryView />}
            {activeTab === 'report' && <ReportView />}
            {activeTab === 'settings' && <SettingsView />}
        </MobileLayout>
    );
};
