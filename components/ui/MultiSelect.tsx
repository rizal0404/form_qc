
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, X } from 'lucide-react';

export interface Option {
    value: string;
    label: string;
}

interface MultiSelectProps {
    options: Option[];
    value: string[];
    onChange: (selected: string[]) => void;
    placeholder?: string;
    className?: string;
}

export const MultiSelect: React.FC<MultiSelectProps> = ({
    options,
    value,
    onChange,
    placeholder = 'Select...',
    className = ''
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});

    // Close when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            const clickedTrigger = containerRef.current?.contains(target);
            const clickedDropdown = dropdownRef.current?.contains(target);

            if (!clickedTrigger && !clickedDropdown) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useLayoutEffect(() => {
        if (!isOpen) return;

        const updateDropdownPosition = () => {
            if (!containerRef.current) return;

            const rect = containerRef.current.getBoundingClientRect();
            const viewportPadding = 8;
            const desiredMaxHeight = 240;
            const availableBelow = window.innerHeight - rect.bottom - viewportPadding;
            const availableAbove = rect.top - viewportPadding;
            const shouldOpenUpward = availableBelow < 180 && availableAbove > availableBelow;
            const maxHeight = Math.max(
                Math.min(desiredMaxHeight, shouldOpenUpward ? availableAbove : availableBelow),
                120
            );

            setDropdownStyle({
                position: 'fixed',
                left: rect.left,
                width: rect.width,
                maxHeight,
                zIndex: 1000,
                top: shouldOpenUpward ? undefined : rect.bottom + 4,
                bottom: shouldOpenUpward ? window.innerHeight - rect.top + 4 : undefined
            });
        };

        updateDropdownPosition();
        window.addEventListener('resize', updateDropdownPosition);
        window.addEventListener('scroll', updateDropdownPosition, true);

        return () => {
            window.removeEventListener('resize', updateDropdownPosition);
            window.removeEventListener('scroll', updateDropdownPosition, true);
        };
    }, [isOpen]);

    const handleToggle = (optionValue: string) => {
        if (value.includes(optionValue)) {
            onChange(value.filter(v => v !== optionValue));
        } else {
            onChange([...value, optionValue]);
        }
    };

    const removeItem = (e: React.MouseEvent, optionValue: string) => {
        e.stopPropagation();
        onChange(value.filter(v => v !== optionValue));
    }

    const selectedOptions = options.filter(o => value.includes(o.value));

    return (
        <div className={`relative ${className}`} ref={containerRef}>
            <div
                className="flex items-center justify-between min-h-[34px] px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                onClick={() => setIsOpen(!isOpen)}
            >
                <div className="flex flex-wrap gap-1 max-w-[calc(100%-20px)]">
                    {selectedOptions.length === 0 ? (
                        <span className="text-xs text-slate-400 dark:text-slate-500 select-none transition-colors">{placeholder}</span>
                    ) : (
                        selectedOptions.map((option, idx) => (
                            // Only show first 2 items to prevent huge expansion, or show count
                            value.length > 2 && idx === 1 ? (
                                <span key="more" className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] px-1.5 py-0.5 rounded flex items-center transition-colors">
                                    +{value.length - 1} more
                                </span>
                            ) : value.length <= 2 || idx === 0 ? (
                                <span key={option.value} className="bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1 border border-blue-100 dark:border-blue-900/50 transition-colors">
                                    {option.label}
                                    <div role="button" onClick={(e) => removeItem(e, option.value)} className="hover:text-blue-900 dark:hover:text-blue-200 transition-colors">
                                        <X size={10} />
                                    </div>
                                </span>
                            ) : null
                        ))
                    )}
                </div>
                <ChevronDown size={14} className={`text-slate-400 dark:text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </div>

            {isOpen && createPortal(
                <div
                    ref={dropdownRef}
                    style={dropdownStyle}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-auto animate-in fade-in zoom-in-95 duration-100 transition-colors"
                >
                    <div className="p-1">
                        {options.length === 0 ? (
                            <div className="px-3 py-2 text-xs text-slate-400 dark:text-slate-500 text-center transition-colors">No options</div>
                        ) : (
                            options.map(option => {
                                const isSelected = value.includes(option.value);
                                return (
                                    <div
                                        key={option.value}
                                        onClick={() => handleToggle(option.value)}
                                        className={`flex items-center gap-2 px-3 py-2 text-xs rounded-lg cursor-pointer transition-colors ${isSelected
                                            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium'
                                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                    >
                                        <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${isSelected ? 'bg-blue-500 border-blue-500' : 'border-slate-300 dark:border-slate-700'
                                            }`}>
                                            {isSelected && <Check size={10} className="text-white" />}
                                        </div>
                                        {option.label}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};
