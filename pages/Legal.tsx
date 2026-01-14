
import React from 'react';
import { ArrowLeft, Shield, FileText, ExternalLink } from 'lucide-react';
import { t } from '../utils/i18n';

interface LegalProps {
    type: 'privacy' | 'terms';
    onBack: () => void;
}

export const Legal: React.FC<LegalProps> = ({ type, onBack }) => {
    const content = type === 'privacy' ? {
        title: 'Privacy Policy',
        icon: <Shield className="text-emerald-500" size={32} />,
        description: 'This Privacy Policy describes how CemLab QC collects, uses, and shares your information when you use our application.',
        sections: [
            {
                heading: '1. Information We Collect',
                body: 'CemLab QC collects data necessary for laboratory quality control monitoring. This includes user profile information (name, email, role) and laboratory analysis records entered by authorized users.'
            },
            {
                heading: '2. Use of Google Data',
                body: 'Our application requests access to your Google Drive and Google Sheets to facilitate automatic data exports. Specifically, we use these permissions to create and update spreadsheets containing your laboratory analysis data in a folder of your choosing. We do not use this access for any other purpose.'
            },
            {
                heading: '3. Data Storage and Security',
                body: 'Your laboratory data is stored securely in our database (facilitated by Supabase). We implement industry-standard security measures to protect your data from unauthorized access or disclosure.'
            },
            {
                heading: '4. Third-Party Sharing',
                body: 'We do not share your personal information or laboratory data with third parties, except as required to provide the core services of the application (e.g., using Google APIs for data export) or as required by law.'
            },
            {
                heading: '5. Your Rights',
                body: 'Users can access, update, or request deletion of their account information by contacting their system administrator.'
            }
        ]
    } : {
        title: 'Terms of Service',
        icon: <FileText className="text-blue-500" size={32} />,
        description: 'By using CemLab QC, you agree to the following terms and conditions.',
        sections: [
            {
                heading: '1. Acceptance of Terms',
                body: 'CemLab QC provides a laboratory information system for industrial use. By accessing or using this application, you agree to be bound by these terms.'
            },
            {
                heading: '2. User Accounts',
                body: 'Users are responsible for maintaining the confidentiality of their account credentials and for all activities that occur under their account.'
            },
            {
                heading: '3. Usage Restrictions',
                body: 'CemLab QC may only be used for authorized laboratory quality control purposes. Unauthorized access or use of the application is strictly prohibited.'
            },
            {
                heading: '4. Data Ownership',
                body: 'The data entered into the application belongs to the organization that maintains the user accounts. CemLab QC acts as a processor for this data.'
            },
            {
                heading: '5. Limitation of Liability',
                body: 'CemLab QC is provided "as is". We are not liable for any direct, indirect, or incidental damages resulting from the use or inability to use the application.'
            }
        ]
    };

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 font-sans selection:bg-blue-100 dark:selection:bg-blue-900/50 p-4 md:p-8 transition-colors">
            <div className="max-w-3xl mx-auto">
                <button
                    onClick={onBack}
                    className="flex items-center gap-2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 transition-colors mb-8 group"
                >
                    <ArrowLeft size={20} className="group-hover:-translate-x-1 transition-transform" />
                    <span className="font-medium">Back to Application</span>
                </button>

                <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
                    <div className="p-8 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 transition-colors">
                        <div className="flex items-center gap-4 mb-4">
                            {content.icon}
                            <h1 className="text-3xl font-bold tracking-tight dark:text-slate-100 transition-colors">{content.title}</h1>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 leading-relaxed font-medium transition-colors">
                            {content.description}
                        </p>
                    </div>

                    <div className="p-8 space-y-8">
                        {content.sections.map((section, idx) => (
                            <section key={idx}>
                                <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-3 transition-colors">{section.heading}</h2>
                                <p className="text-slate-600 dark:text-slate-400 leading-relaxed transition-colors">
                                    {section.body}
                                </p>
                            </section>
                        ))}
                    </div>

                    <div className="p-8 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-100 dark:border-slate-800 transition-colors">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="text-sm text-slate-400 dark:text-slate-500 uppercase font-bold tracking-widest transition-colors">
                                Last Updated: {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                            </div>
                            <div className="flex items-center gap-6">
                                <a
                                    href={type === 'privacy' ? '#terms' : '#privacy'}
                                    className="text-sm font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 transition-colors"
                                >
                                    View {type === 'privacy' ? 'Terms of Service' : 'Privacy Policy'}
                                </a>
                                <div className="text-sm text-slate-300 dark:text-slate-700 font-bold transition-colors">CemLab QC v1.1</div>
                            </div>
                        </div>
                    </div>
                </div>

                <footer className="mt-8 text-center text-slate-400 dark:text-slate-600 text-[10px] font-bold uppercase tracking-widest transition-colors">
                    &copy; {new Date().getFullYear()} CemLab Quality Control System. {t('footer.rights')}
                </footer>
            </div>
        </div>
    );
};
