import React from 'react';
import { LayoutGrid, Table, X } from 'lucide-react';

interface ViewSelectorModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSelect: (mode: 'entry' | 'spreadsheet') => void;
    currentMode: 'entry' | 'spreadsheet';
}

export const ViewSelectorModal: React.FC<ViewSelectorModalProps> = ({ isOpen, onClose, onSelect, currentMode }) => {
    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl p-8 transform transition-all scale-100 animate-in zoom-in-95 duration-200 relative">
                <button
                    onClick={onClose}
                    className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
                >
                    <X size={24} />
                </button>

                <div className="text-center mb-10">
                    <h2 className="text-2xl font-bold text-slate-800 mb-2">Select Data Entry View</h2>
                    <p className="text-slate-500">Choose how you want to input analysis data.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <button
                        onClick={() => onSelect('entry')}
                        className={`group relative p-6 rounded-2xl border-2 transition-all duration-300 hover:shadow-xl text-left
                    ${currentMode === 'entry'
                                ? 'border-blue-500 bg-blue-50/50 ring-4 ring-blue-500/10'
                                : 'border-slate-200 hover:border-blue-300 hover:bg-white'
                            }
                `}
                    >
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 transition-colors
                    ${currentMode === 'entry' ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-500 group-hover:bg-blue-100 group-hover:text-blue-600'}
                `}>
                            <LayoutGrid size={28} />
                        </div>
                        <h3 className={`text-lg font-bold mb-2 ${currentMode === 'entry' ? 'text-blue-700' : 'text-slate-700'}`}>Card View</h3>
                        <p className="text-sm text-slate-500 leading-relaxed">
                            Visual interface showing individual time slots as cards. Best for viewing status and entering data for specific times.
                        </p>
                    </button>

                    <button
                        onClick={() => onSelect('spreadsheet')}
                        className={`group relative p-6 rounded-2xl border-2 transition-all duration-300 hover:shadow-xl text-left
                    ${currentMode === 'spreadsheet'
                                ? 'border-emerald-500 bg-emerald-50/50 ring-4 ring-emerald-500/10'
                                : 'border-slate-200 hover:border-emerald-300 hover:bg-white'
                            }
                `}
                    >
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 transition-colors
                    ${currentMode === 'spreadsheet' ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500 group-hover:bg-emerald-100 group-hover:text-emerald-600'}
                `}>
                            <Table size={28} />
                        </div>
                        <h3 className={`text-lg font-bold mb-2 ${currentMode === 'spreadsheet' ? 'text-emerald-700' : 'text-slate-700'}`}>Spreadsheet View</h3>
                        <p className="text-sm text-slate-500 leading-relaxed">
                            Excel-like table interface. Best for rapid bulk verification, copy-pasting data, and viewing trends in a grid.
                        </p>
                    </button>
                </div>
            </div>
        </div>
    );
};
