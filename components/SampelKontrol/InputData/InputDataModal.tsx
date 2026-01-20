import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import DailyEntryForm from './DailyEntryForm';
import { ControlSampleType } from '../../../types';

interface InputDataModalProps {
    isOpen: boolean;
    onClose: () => void;
    selectedType: ControlSampleType | null;
}

const InputDataModal: React.FC<InputDataModalProps> = ({ isOpen, onClose, selectedType }) => {
    const [animate, setAnimate] = useState(false);

    useEffect(() => {
        if (isOpen) {
            // Small delay to trigger animation
            const timer = setTimeout(() => setAnimate(true), 10);
            document.body.style.overflow = 'hidden';
            return () => {
                clearTimeout(timer);
                document.body.style.overflow = 'auto';
            };
        } else {
            setAnimate(false);
            document.body.style.overflow = 'auto';
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const content = (
        <div className={`fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 transition-all duration-300 ${animate ? 'opacity-100' : 'opacity-0'}`}>
            <div
                className={`absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity duration-300 ${animate ? 'opacity-100' : 'opacity-0'}`}
                onClick={onClose}
            />

            <div className={`relative bg-white dark:bg-slate-900 w-full max-w-7xl h-full max-h-[90vh] rounded-[2rem] shadow-2xl flex flex-col overflow-hidden transform transition-all duration-300 ${animate ? 'scale-100 translate-y-0' : 'scale-95 translate-y-4'}`}>
                {/* Header */}
                <div className="flex items-center justify-between p-6 md:p-8 border-b border-slate-100 dark:border-slate-800 flex-shrink-0">
                    <div>
                        <h2 className="text-2xl font-black text-slate-800 dark:text-white tracking-tight">
                            Input Data {selectedType?.name}
                        </h2>
                        <p className="text-sm text-slate-500 font-medium">Lengkapi detail parameter sampel</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="w-10 h-10 rounded-full bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/40 transition-all"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 md:p-8 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700">
                    <DailyEntryForm selectedType={selectedType} />
                </div>
            </div>
        </div>
    );

    return createPortal(content, document.body);
};

export default InputDataModal;
