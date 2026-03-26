
import React from 'react';
import { Activity, Shield, FileText, CheckCircle, BarChart3, Sheet, ArrowRight } from 'lucide-react';
import { t } from '../utils/i18n';
import { useNavigate } from '@tanstack/react-router';

export const LandingPage: React.FC = () => {
    const navigate = useNavigate();
    const handleLoginClick = () => {
        navigate({ to: '/login' });
    };

    return (
        <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-100 dark:selection:bg-blue-900/50 transition-colors">
            {/* Navigation */}
            <nav className="border-b border-slate-100 dark:border-slate-800 bg-white/80 dark:bg-slate-950/80 backdrop-blur-md sticky top-0 z-50 transition-colors">
                <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
                            <Activity size={22} className="text-white" />
                        </div>
                        <span className="text-2xl font-bold tracking-tight">CemLab<span className="text-blue-600">QC</span></span>
                    </div>
                    <div className="flex items-center gap-8">
                        <a href="/privacy" className="text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">{t('nav.privacy')}</a>
                        <a href="/terms" className="text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors">{t('nav.terms')}</a>
                        <button
                            onClick={handleLoginClick}
                            className="bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-6 py-2.5 rounded-xl font-bold hover:bg-slate-800 dark:hover:bg-white transition-all shadow-lg shadow-slate-900/10 active:scale-95"
                        >
                            {t('nav.signin')}
                        </button>
                    </div>
                </div>
            </nav>

            {/* Hero Section */}
            <header className="py-24 px-6 relative overflow-hidden transition-colors">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[600px] bg-blue-50/50 dark:bg-blue-900/10 rounded-full blur-3xl -z-10" />
                <div className="max-w-4xl mx-auto text-center">
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-xs font-bold uppercase tracking-widest mb-8 animate-fade-in transition-colors">
                        <CheckCircle size={14} /> {t('hero.badge')}
                    </div>
                    <h1 className="text-6xl font-black text-slate-900 dark:text-slate-100 leading-[1.1] mb-8 tracking-tight transition-colors">
                        {t('hero.title.prefix')} <br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">{t('hero.title.highlight')}</span>
                    </h1>
                    <p className="text-xl text-slate-600 dark:text-slate-400 mb-12 leading-relaxed transition-colors">
                        {t('hero.description')}
                    </p>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        <button
                            onClick={handleLoginClick}
                            className="w-full sm:w-auto bg-blue-600 text-white px-10 py-4 rounded-2xl font-bold text-lg hover:bg-blue-700 transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-2 group"
                        >
                            {t('nav.getStarted')} <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                        </button>
                    </div>
                </div>
            </header>

            {/* Features Section */}
            <section className="py-24 bg-slate-50 dark:bg-slate-900/50 border-y border-slate-100 dark:border-slate-800 px-6 transition-colors">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                        <div className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-xl dark:hover:shadow-blue-900/10 transition-all group">
                            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-6 group-hover:scale-110 transition-all">
                                <Activity size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-4 dark:text-slate-100 transition-colors">{t('feature.entry.title')}</h3>
                            <p className="text-slate-500 dark:text-slate-400 leading-relaxed transition-colors">{t('feature.entry.desc')}</p>
                        </div>
                        <div className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-xl dark:hover:shadow-indigo-900/10 transition-all group">
                            <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-6 group-hover:scale-110 transition-all">
                                <BarChart3 size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-4 dark:text-slate-100 transition-colors">{t('feature.trends.title')}</h3>
                            <p className="text-slate-500 dark:text-slate-400 leading-relaxed transition-colors">{t('feature.trends.desc')}</p>
                        </div>
                        <div className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm hover:shadow-xl dark:hover:shadow-emerald-900/10 transition-all group">
                            <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-6 group-hover:scale-110 transition-all">
                                <Sheet size={28} />
                            </div>
                            <h3 className="text-xl font-bold mb-4 dark:text-slate-100 transition-colors">{t('feature.export.title')}</h3>
                            <p className="text-slate-500 dark:text-slate-400 leading-relaxed transition-colors">{t('feature.export.desc')}</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Legal Links Footer */}
            <footer className="py-20 px-6 border-t border-slate-100 dark:border-slate-900 text-center transition-colors">
                <div className="max-w-7xl mx-auto">
                    <div className="flex items-center justify-center gap-2 mb-8 opacity-60 grayscale hover:opacity-100 hover:grayscale-0 transition-all cursor-default">
                        <div className="w-8 h-8 rounded-lg bg-slate-800 dark:bg-slate-200 flex items-center justify-center transition-colors">
                            <Activity size={16} className="text-white dark:text-slate-900" />
                        </div>
                        <span className="font-bold tracking-tight text-slate-800 dark:text-slate-200 transition-colors">{t('footer.sysName')}</span>
                    </div>

                    <div className="flex flex-wrap justify-center gap-x-12 gap-y-4 mb-12">
                        <a href="/privacy" className="text-sm font-bold text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-2">
                            <Shield size={16} /> {t('nav.privacy')}
                        </a>
                        <a href="/terms" className="text-sm font-bold text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-2">
                            <FileText size={16} /> {t('nav.terms')}
                        </a>
                    </div>

                    <p className="text-sm text-slate-400 dark:text-slate-500 max-w-2xl mx-auto mb-4 transition-colors">
                        {t('footer.disclaimer')}
                    </p>

                    <div className="text-[10px] text-slate-300 dark:text-slate-600 font-bold uppercase tracking-widest transition-colors">
                        &copy; {new Date().getFullYear()} CemLab Quality Control. {t('footer.rights')}
                    </div>
                </div>
            </footer>
        </div>
    );
};
