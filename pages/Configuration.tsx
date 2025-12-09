import React, { useState, useEffect, useCallback } from 'react';
import { 
  Database, ArrowLeft, Factory, 
  Settings2, AlertCircle, CheckCircle, FlaskConical, Users, Archive, Library
} from 'lucide-react';
import { supabase } from '../services/supabaseClient';
import { 
  Plant, ProductionUnit, SampleDefinition, AnalysisParameter, ParameterTemplate, 
  Shift, Operator, SubUnit, SampleCategoryDefinition, ProductType, GoogleSettings 
} from '../types';
import { Organization } from '../components/configuration/Organization';
import { System } from '../components/configuration/System';
import { StructureAndSamples } from '../components/configuration/StructureAndSamples';
import { Parameters } from '../components/configuration/Parameters';
import { ParameterLibrary } from '../components/configuration/Parameter_Library';
import { api } from '../services/api';

export const Configuration: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<'structure' | 'samples' | 'parameters' | 'library' | 'organization' | 'archiving'>('structure');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{type: 'success' | 'error', text: string} | null>(null);

  // Data State
  const [plants, setPlants] = useState<Plant[]>([]);
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  const [templates, setTemplates] = useState<ParameterTemplate[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [sampleCategories, setSampleCategories] = useState<SampleCategoryDefinition[]>([]);
  const [productTypes, setProductTypes] = useState<ProductType[]>([]);
  const [googleSettings, setGoogleSettings] = useState<GoogleSettings | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string>('');
  
  // FIX: Moved showMessage and fetchData before useEffect hooks that use them.
  // Wrapped in useCallback to stabilize the functions for dependency arrays.
  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3000);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
        const [
            p, u, su, s, pm, t, sh, op, sc, pt, gs
        ] = await Promise.all([
            api.plants.getAll(),
            api.units.getAll(),
            api.subUnits.getAll(),
            api.samples.getAll(),
            api.parameters.getAll(),
            api.templates.getAll(),
            api.org.getShifts(),
            api.org.getOperators(),
            api.org.getSampleCategories(),
            api.org.getProductTypes(),
            api.system.getGoogleSettings()
        ]);

        setPlants(p || []);
        setUnits(u || []);
        setSubUnits(su || []);
        setSamples(s || []);
        setParameters(pm || []);
        setTemplates(t || []);
        setShifts(sh || []);
        setOperators(op || []);
        setSampleCategories(sc || []);
        setProductTypes(pt || []);
        setGoogleSettings(gs);
    } catch (error) {
        console.error("Failed to fetch configuration data:", error);
        showMessage('error', 'Could not load all configuration data.');
    } finally {
        setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);
  
  // FIX 2: Enhanced OAuth callback listener with fallback mechanisms
  useEffect(() => {
    let isSubscribed = true;
    
    // Helper to validate Google connection was successful
    const validateGoogleConnection = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return false;
        
        // Check if we have a stored refresh token
        const settings = await api.system.getGoogleSettings();
        return settings.connected;
      } catch (error) {
        console.error('Google connection validation failed:', error);
        return false;
      }
    };

    // Get initial session
    supabase.auth.getSession().then(({ data }) => {
      if (isSubscribed) {
        const email = data.session?.user?.email;
        if (email) setSessionEmail(email);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isSubscribed) return;
      
      // Case 1: Standard OAuth flow (user just signed in with Google)
      if (event === 'SIGNED_IN' && session?.provider_refresh_token) {
        try {
          await api.system.saveGoogleToken(session.provider_refresh_token);
          showMessage('success', 'Google Account connected successfully!');
          window.history.replaceState(null, '', window.location.pathname + '#config');
          setTimeout(() => fetchData(), 500);
        } catch (error: any) {
          showMessage('error', `Failed to save Google connection: ${error.message}`);
        }
      } 
      // Case 2: User was already signed in, check if token was saved
      else if (event === 'SIGNED_IN' && window.location.hash === '#config') {
        // FIX 2: Verify if Google connection was successful
        const isConnected = await validateGoogleConnection();
        if (!isConnected && session?.user?.email) {
          const settings = await api.system.getGoogleSettings();
          if (!settings.connected) {
            console.warn('OAuth completed but token not saved. This may be a system issue.');
            showMessage('error', 'Google connection may not be fully set up. Please try again.');
          }
        }
      }
      
      // Track session
      if (session?.user?.email) {
        setSessionEmail(session.user.email);
      } else {
        setSessionEmail('');
      }
    });

    return () => {
      isSubscribed = false;
      subscription?.unsubscribe();
    };
  }, [fetchData, showMessage]);

  const TabButton = ({ isActive, onClick, icon: Icon, label }: any) => (
    <button 
        onClick={onClick}
        className={`w-full text-left px-4 py-3 rounded-md text-sm font-medium flex items-center gap-3 transition-colors ${isActive ? 'bg-white shadow-sm text-blue-600 ring-1 ring-gray-200' : 'text-gray-600 hover:bg-gray-100'}`}
    >
        <Icon size={18} /> {label}
    </button>
  );

  return (
    <div className="h-screen bg-slate-50 p-6 relative flex flex-col overflow-hidden">
        <div className="max-w-7xl mx-auto w-full bg-white rounded-lg shadow-lg border border-gray-200 h-full flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex-shrink-0 px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-lg">
                <div className="flex items-center gap-3">
                    <button onClick={onBack} className="p-2 hover:bg-gray-200 rounded-full text-gray-600">
                        <ArrowLeft size={20} />
                    </button>
                    <div>
                        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            <Settings2 className="text-cement-600" />
                            System Configuration
                        </h1>
                        <p className="text-xs text-gray-500">Manage Factory Structure and Quality Standards</p>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    {sessionEmail ? (
                        <div className="px-3 py-2 bg-white border border-gray-200 rounded-md text-xs text-gray-600 flex items-center gap-2 shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-green-500"></span>
                            Signed in as <span className="font-semibold text-gray-800">{sessionEmail}</span>
                        </div>
                    ) : (
                        <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-700 flex items-center gap-2 shadow-sm">
                            <AlertCircle size={14} /> Not signed in
                        </div>
                    )}
                    {message && (
                        <div className={`px-4 py-2 rounded text-sm flex items-center gap-2 animate-fade-in-up ${message.type === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                            {message.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
                            {message.text}
                        </div>
                    )}
                </div>
            </div>

            <div className="flex flex-1 overflow-hidden">
                {/* Sidebar Tabs */}
                <div className="w-64 bg-gray-50 border-r border-gray-200 p-4 space-y-2 overflow-y-auto flex-shrink-0">
                    <div className="px-2 text-xs font-bold text-gray-400 uppercase mb-1 mt-2">Factory Setup</div>
                    <TabButton isActive={activeTab === 'structure'} onClick={() => setActiveTab('structure')} icon={Factory} label="Structure" />
                    <TabButton isActive={activeTab === 'samples'} onClick={() => setActiveTab('samples')} icon={FlaskConical} label="Samples" />
                    
                    <div className="border-t border-gray-200 my-2 pt-2"></div>
                    <div className="px-2 text-xs font-bold text-gray-400 uppercase mb-1">Quality Control</div>
                    <TabButton isActive={activeTab === 'library'} onClick={() => setActiveTab('library')} icon={Library} label="Parameter Library" />
                    <TabButton isActive={activeTab === 'parameters'} onClick={() => setActiveTab('parameters')} icon={Settings2} label="Sample Parameters" />
                    
                    <div className="border-t border-gray-200 my-2 pt-2"></div>
                    <div className="px-2 text-xs font-bold text-gray-400 uppercase mb-1">General</div>
                    <TabButton isActive={activeTab === 'organization'} onClick={() => setActiveTab('organization')} icon={Users} label="Organization" />
                    <TabButton isActive={activeTab === 'archiving'} onClick={() => setActiveTab('archiving')} icon={Archive} label="System & Data" />
                </div>

                {/* Content Area */}
                <div className="flex-1 p-8 overflow-y-auto relative">
                    {loading && <div className="text-gray-400 flex items-center gap-2"><div className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full"></div> Loading...</div>}
                    
                    {!loading && (activeTab === 'structure' || activeTab === 'samples') && (
                        <StructureAndSamples 
                          plants={plants} 
                          units={units} 
                          subUnits={subUnits}
                          samples={samples} 
                          setSamples={setSamples}
                          sampleCategories={sampleCategories}
                          productTypes={productTypes}
                          onRefresh={fetchData} 
                          showMessage={showMessage}
                          activeTab={activeTab === 'structure' ? 'structure' : 'samples'} 
                        />
                    )}

                    {!loading && activeTab === 'library' && (
                      <ParameterLibrary
                        templates={templates}
                        onRefresh={fetchData}
                        showMessage={showMessage}
                      />
                    )}

                    {!loading && activeTab === 'parameters' && (
                      <Parameters 
                        plants={plants} 
                        units={units}
                        subUnits={subUnits}
                        samples={samples} 
                        parameters={parameters} 
                        setParameters={setParameters}
                        templates={templates} 
                        onRefresh={fetchData} 
                        showMessage={showMessage} 
                      />
                    )}

                    {!loading && activeTab === 'organization' && (
                      <Organization 
                        shifts={shifts} 
                        operators={operators} 
                        sampleCategories={sampleCategories}
                        setSampleCategories={setSampleCategories}
                        productTypes={productTypes}
                        setProductTypes={setProductTypes}
                        onRefresh={fetchData} 
                        showMessage={showMessage} 
                      />
                    )}
                    
                    {!loading && activeTab === 'archiving' && (
                      <System 
                        googleSettings={googleSettings}
                        onRefresh={fetchData} 
                        showMessage={showMessage}
                        sessionEmail={sessionEmail}
                      />
                    )}
                </div>
            </div>
        </div>
    </div>
  );
};
