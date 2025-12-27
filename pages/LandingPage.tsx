
import React from 'react';
import { Activity, Shield, FileText, CheckCircle, BarChart3, Sheet, ArrowRight } from 'lucide-react';

export const LandingPage: React.FC = () => {
    const handleLoginClick = () => {
        window.location.hash = '#login';
    };

    return (
        <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-blue-100">
            {/* Navigation */}
            <nav className="border-b border-slate-100 bg-white/80 backdrop-blur-md sticky top-0 z-50">
                <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
                            <Activity size={22} className="text-white" />
                        </div>
                        <span className="text-2xl font-bold tracking-tight">CemLab<span className="text-blue-600">QC</span></span>
                    </div>
                    <div className="flex items-center gap-8">
                        <a href="/privacy.html" className="text-sm font-semibold text-slate-500 hover:text-slate-900 transition-colors">Privacy Policy</a>
                        <a href="/terms.html" className="text-sm font-semibold text-slate-500 hover:text-slate-900 transition-colors">Terms of Service</a>
                        <button
                            onClick={handleLoginClick}
                            className="bg-slate-900 text-white px-6 py-2.5 rounded-xl font-bold hover:bg-slate-800 transition-all shadow-lg shadow-slate-900/10 active:scale-95"
                        >
                            Sign In
                        </button>
                    </div>
                </div>
            </nav>

            {/* Hero Section */}
            <header className="py-24 px-6 relative overflow-hidden">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-blue-50/50 rounded-full blur-3xl -z-10" />
                <div className="max-w-4xl mx-auto text-center">
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 text-blue-700 text-xs font-bold uppercase tracking-widest mb-8 animate-fade-in">
                        <CheckCircle size={14} /> Industrial Quality Control Monitoring
                    </div>
                    <h1 className="text-6xl font-black text-slate-900 leading-[1.1] mb-8 tracking-tight">
                        Precision Analytics for <br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">Laboratory Operations</span>
                    </h1>
                    <p className="text-xl text-slate-600 mb-12 leading-relaxed">
                        CemLab QC is a professional laboratory information system designed to monitor and manage cement quality control processes with real-time analytics and automated reporting.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        <button
                            onClick={handleLoginClick}
                            className="w-full sm:w-auto bg-blue-600 text-white px-10 py-4 rounded-2xl font-bold text-lg hover:bg-blue-700 transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-2 group"
                        >
                            Get Started <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                        </button>
                    </div>
                </div>
            </header>

            {/* Features Section */}
            <section className="py-24 bg-slate-50 border-y border-slate-100 px-6">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm hover:shadow-xl transition-all group">
                            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                                <Activity size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-4">Real-time Entry</h3>
                            <p className="text-slate-500 leading-relaxed">Record analysis results instantly across different production units and subunits with simplified data entry forms.</p>
                        </div>
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm hover:shadow-xl transition-all group">
                            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                                <BarChart3 size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-4">Advanced Trends</h3>
                            <p className="text-slate-500 leading-relaxed">Visualize quality parameters over time with interactive charts to detect deviations and maintain production standards.</p>
                        </div>
                        <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm hover:shadow-xl transition-all group">
                            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                                <Sheet size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-4">Google Export</h3>
                            <p className="text-slate-500 leading-relaxed">Automatically synchronize your laboratory data with Google Sheets for easy collaboration and external reporting.</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Legal Links Footer */}
            <footer className="py-20 px-6 border-t border-slate-100 text-center">
                <div className="max-w-7xl mx-auto">
                    <div className="flex items-center justify-center gap-2 mb-8 opacity-60 grayscale hover:opacity-100 hover:grayscale-0 transition-all cursor-default">
                        <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center">
                            <Activity size={16} className="text-white" />
                        </div>
                        <span className="font-bold tracking-tight text-slate-800">CemLab QC Laboratory System</span>
                    </div>

                    <div className="flex flex-wrap justify-center gap-x-12 gap-y-4 mb-12">
                        <a href="/privacy.html" className="text-sm font-bold text-slate-400 hover:text-blue-600 transition-colors flex items-center gap-2">
                            <Shield size={16} /> Privacy Policy
                        </a>
                        <a href="/terms.html" className="text-sm font-bold text-slate-400 hover:text-blue-600 transition-colors flex items-center gap-2">
                            <FileText size={16} /> Terms of Service
                        </a>
                    </div>

                    <p className="text-sm text-slate-400 max-w-2xl mx-auto mb-4">
                        CemLab QC is committed to ensuring the security and integrity of your manufacturing data. Use of this application is restricted to authorized laboratory personnel only.
                    </p>

                    <div className="text-[10px] text-slate-300 font-bold uppercase tracking-widest">
                        &copy; {new Date().getFullYear()} CemLab Quality Control. All rights reserved.
                    </div>
                </div>
            </footer>
        </div>
    );
};
