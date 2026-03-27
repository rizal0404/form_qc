import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search } from 'lucide-react';

export interface SearchableSelectOption {
    value: string;
    label: string;
    description?: string;
    searchText?: string;
}

interface SearchableSelectProps {
    options: SearchableSelectOption[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyLabel?: string;
    className?: string;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
    options,
    value,
    onChange,
    placeholder = 'Select...',
    searchPlaceholder = 'Search...',
    emptyLabel = 'No options',
    className = ''
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
    const containerRef = useRef<HTMLDivElement>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const selectedOption = options.find(option => option.value === value);

    const filteredOptions = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();
        if (!normalizedQuery) return options;

        return options.filter(option => {
            const haystacks = [
                option.label,
                option.description,
                option.searchText
            ].filter(Boolean).join(' ').toLowerCase();

            return haystacks.includes(normalizedQuery);
        });
    }, [options, query]);

    useEffect(() => {
        if (!isOpen) return;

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
    }, [isOpen]);

    useLayoutEffect(() => {
        if (!isOpen) return;

        const updateDropdownPosition = () => {
            if (!containerRef.current) return;

            const rect = containerRef.current.getBoundingClientRect();
            const viewportPadding = 8;
            const desiredMaxHeight = 320;
            const availableBelow = window.innerHeight - rect.bottom - viewportPadding;
            const availableAbove = rect.top - viewportPadding;
            const shouldOpenUpward = availableBelow < 220 && availableAbove > availableBelow;
            const maxHeight = Math.max(
                Math.min(desiredMaxHeight, shouldOpenUpward ? availableAbove : availableBelow),
                160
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
        requestAnimationFrame(() => inputRef.current?.focus());

        return () => {
            window.removeEventListener('resize', updateDropdownPosition);
            window.removeEventListener('scroll', updateDropdownPosition, true);
        };
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) {
            setQuery('');
        }
    }, [isOpen]);

    return (
        <div className={`relative ${className}`} ref={containerRef}>
            <button
                type="button"
                onClick={() => setIsOpen(prev => !prev)}
                className="w-full flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 shadow-sm text-left hover:border-slate-300 dark:hover:border-slate-600 transition-colors"
            >
                <div className="min-w-0">
                    {selectedOption ? (
                        <>
                            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">{selectedOption.label}</div>
                            {selectedOption.description && (
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">{selectedOption.description}</div>
                            )}
                        </>
                    ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">{placeholder}</span>
                    )}
                </div>
                <ChevronDown size={14} className={`shrink-0 text-slate-400 dark:text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && createPortal(
                <div
                    ref={dropdownRef}
                    style={dropdownStyle}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden transition-colors"
                >
                    <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <Search size={14} className="text-slate-400 dark:text-slate-500 shrink-0" />
                            <input
                                ref={inputRef}
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder={searchPlaceholder}
                                className="w-full bg-transparent outline-none text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                            />
                        </div>
                    </div>

                    <div className="overflow-auto" style={{ maxHeight: (dropdownStyle.maxHeight as number | undefined) ? (dropdownStyle.maxHeight as number) - 62 : 240 }}>
                        {filteredOptions.length === 0 ? (
                            <div className="px-4 py-6 text-center text-xs text-slate-400 dark:text-slate-500">{emptyLabel}</div>
                        ) : (
                            filteredOptions.map(option => {
                                const isSelected = option.value === value;
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        onClick={() => {
                                            onChange(option.value);
                                            setIsOpen(false);
                                        }}
                                        className={`w-full text-left px-4 py-3 transition-colors ${isSelected
                                            ? 'bg-blue-50 dark:bg-blue-900/20'
                                            : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                    >
                                        <div className={`text-xs font-semibold truncate ${isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-200'}`}>
                                            {option.label}
                                        </div>
                                        {option.description && (
                                            <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                                {option.description}
                                            </div>
                                        )}
                                    </button>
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
