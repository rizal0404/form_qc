import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DataEditor, {
  GridCellKind,
  getDefaultTheme,
  type GridCell,
  type GridColumn,
  type Item,
  type Theme
} from '@glideapps/glide-data-grid';
import {
  FileDown, RefreshCw, ArrowDownUp, ChevronRight, Briefcase, Activity, Layers, LogOut, User
} from 'lucide-react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { api } from '../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, TimeSettings, Shift, UserProfile, QualityTarget, CorrectionFactor } from '../types';
import { getAggregationKey } from '../services/timeUtils';
import { applyCorrectionFactors, buildCorrectionMap } from '../utils/applyCorrectionFactors';
import { MoistureReportTab } from '../components/reports/MoistureReportTab';
import { QAFClinkerReportTab } from '../components/reports/QAFClinkerReportTab';
import { HistogramReportTab } from '../components/reports/HistogramReportTab';

import { CementQualityReportTab } from '../components/reports/CementQualityReportTab';
import { QISIDashboard } from '../components/reports/QISIDashboard';
import { LabComparisonReportTab } from '../components/reports/LabComparisonReportTab';
import { ExecutiveSummaryReportTab } from '../components/reports/ExecutiveSummaryReportTab';
import { QAFReportTab } from '../components/reports/QAFReportTab';
import '@glideapps/glide-data-grid/dist/index.css';
import './Report.css';

// Clinker Export only tracks these parameters (uppercase for matching)
const CLINKER_EXPORT_PARAMS = ['C3S', 'FCAO'];

/**
 * Check if a sample is a clinker sample based on:
 * - Category containing "Clinker"
 * - Name containing "clinker" or "CL"
 * - Unit/SubUnit containing "Kiln"
 */
const isClinkerSample = (
  sample: SampleDefinition | undefined,
  unit: ProductionUnit | undefined,
  subUnit: SubUnit | undefined
): boolean => {
  if (!sample) return false;

  const categoryMatch = sample.category?.toLowerCase().includes('clinker');
  const nameMatch = sample.name?.toLowerCase().includes('clinker') ||
    sample.name?.toUpperCase().includes('CL');
  const unitMatch = unit?.name?.toLowerCase().includes('kiln');
  const subUnitMatch = subUnit?.name?.toLowerCase().includes('kiln');

  return Boolean(categoryMatch || nameMatch || unitMatch || subUnitMatch);
};

type AggregationMode = 'none' | 'hourly' | 'daily' | 'monthly';
type AggregationType = 'average' | 'std_dev';
type DateRangeOption = 'today' | 'yesterday' | 'week' | 'month' | 'custom';
type ReportTab = 'tabular' | 'moisture' | 'qafClinker' | 'histogram' | 'cementQuality' | 'qisi' | 'labComparison' | 'executive' | 'qafReport';
const REPORT_LABELS: Record<ReportTab, string> = {
  tabular: 'Data tabular',
  moisture: 'Laporan Moisture Bahan',
  cementQuality: 'Laporan Mutu Semen',
  qafClinker: 'Laporan QAF Clinker',
  qisi: 'QISI Dashboard',
  qafReport: 'QAF Report',
  labComparison: 'Komparasi QA vs QC',
  histogram: 'Laporan Histogram Quality',
  executive: 'Daily Executive Summary',
};

type ReportGridRow =
  | { kind: 'data'; record: any }
  | { kind: 'summary-title' }
  | { kind: 'summary-stat'; label: string; key: string; color: string; isClinkerExport?: boolean };

interface ReportProps {
  userProfile: UserProfile | null;
  /** Active tab is driven by the router (nested routes). Defaults to 'tabular'. */
  activeTab?: ReportTab;
}

export const Report: React.FC<ReportProps> = ({ userProfile, activeTab = 'tabular' }) => {
  const [loading, setLoading] = useState(false);
  const [metadataLoading, setMetadataLoading] = useState(activeTab === 'tabular');
  const [metadataError, setMetadataError] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const requestId = React.useRef(0);

  // Metadata & Settings
  const [allPlants, setAllPlants] = useState<Plant[]>([]); // Store ALL
  const [units, setUnits] = useState<ProductionUnit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  const [samples, setSamples] = useState<SampleDefinition[]>([]);
  const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [timeSettings, setTimeSettings] = useState<TimeSettings>({ timezone: 'UTC', day_changeover_time: '00:00' });

  // Selections
  const [selectedPlantId, setSelectedPlantId] = useState<string>('');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
  const [preferredSampleId, setSelectedSampleId] = useState<string>('');

  // Filter Options
  const [dateRange, setDateRange] = useState<DateRangeOption>('today');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [selectedShift, setSelectedShift] = useState<string>('all');
  const [aggregation, setAggregation] = useState<AggregationMode>('none');
  const [aggregationType, setAggregationType] = useState<AggregationType>('average');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  // Column Filters
  const [columnFilters, setColumnFilters] = useState({
    quality: true,
    production: true,
    calculated: true
  });
  const [showColumnDropdown, setShowColumnDropdown] = useState(false);
  const columnDropdownRef = React.useRef<HTMLDivElement>(null);
  const columnsButton = React.useRef<HTMLButtonElement>(null);
  const [highlightEnabled, setHighlightEnabled] = useState(true);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (columnDropdownRef.current && !columnDropdownRef.current.contains(event.target as Node)) {
        setShowColumnDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    const syncTheme = () => setIsDarkMode(root.classList.contains('dark'));

    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });

    return () => observer.disconnect();
  }, []);

  // Session State
  const [activeSession, setActiveSession] = useState<{ operator: string, shift: string }>({ operator: '', shift: '' });

  // Data
  const [processedData, setProcessedData] = useState<any[]>([]);
  const [qualityTargets, setQualityTargets] = useState<QualityTarget[]>([]);
  const [clinkerExportTargets, setClinkerExportTargets] = useState<QualityTarget[]>([]);

  useEffect(() => {

    // Load session info
    const savedOp = localStorage.getItem('cemlab_operator');
    const savedShift = localStorage.getItem('cemlab_shift');
    if (savedOp || savedShift) {
      setActiveSession({ operator: savedOp || '', shift: savedShift || '' });
    }
  }, []);

  // Reactive Plant Filtering
  const plants = useMemo(() => {
    if (!userProfile || userProfile.role === 'admin') return allPlants;

    const rules = userProfile.access_rules?.plants || [];
    if (rules.includes('*')) return allPlants;

    return allPlants.filter(p => rules.includes(p.id));
  }, [allPlants, userProfile]);

  const plant = plants.find(item => item.id === selectedPlantId) ?? plants[0];
  const plantUnits = units.filter(item => item.plant_id === plant?.id);
  const unit = plantUnits.find(item => item.id === selectedUnitId) ?? plantUnits[0];
  const unitSubUnits = subUnits.filter(item => item.unit_id === unit?.id);
  const subUnit = unitSubUnits.find(item => item.id === selectedSubUnitId) ?? unitSubUnits[0];
  const subUnitSamples = samples.filter(item => item.sub_unit_id === subUnit?.id);
  const sample = subUnitSamples.find(item => item.id === preferredSampleId) ?? subUnitSamples.find(item => item.is_active !== false);
  const selectedSampleId = sample?.id ?? '';

  const fetchMetadata = useCallback(async () => {
    setMetadataLoading(true);
    setMetadataError(false);
    try {
      const [p, u, su, s, pm, ts, sh] = await Promise.all([
        api.plants.getAll(),
        api.units.getAll(),
        api.subUnits.getAll(),
        api.samples.getAll(),
        api.parameters.getAll(),
        api.system.getTimeSettings(),
        api.org.getShifts()
      ]);
      if (p) setAllPlants(p);
      if (u) setUnits(u);
      if (su) setSubUnits(su);
      if (s) setSamples(s);
      if (pm) setParameters(pm);
      if (ts) setTimeSettings(ts);
      if (sh) setShifts(sh);
    } catch (error) {
      console.error('Failed to fetch report metadata:', error);
      setMetadataError(true);
    } finally {
      setMetadataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'tabular') void fetchMetadata();
  }, [activeTab, fetchMetadata]);

  const fetchData = useCallback(async () => {
    if (!selectedSampleId) return;
    const id = ++requestId.current;
    setLoading(true);
    setLoadError(false);
    setExportError(false);

    const calculateBoundaries = () => {
      const { day_changeover_time } = timeSettings;
      const [coHours, coMinutes] = day_changeover_time.split(':').map(Number);
      const now = new Date();

      const todayAtChangeover = new Date(now);
      todayAtChangeover.setHours(coHours, coMinutes, 0, 0);

      const startOfCurrentProdDay = new Date(todayAtChangeover);
      if (now < todayAtChangeover) {
        startOfCurrentProdDay.setDate(startOfCurrentProdDay.getDate() - 1);
      }

      let startDate: Date = new Date(startOfCurrentProdDay);
      let endDate: Date = new Date(startOfCurrentProdDay);

      switch (dateRange) {
        case 'today':
          startDate = new Date(startOfCurrentProdDay);
          endDate = new Date(startDate);
          endDate.setDate(endDate.getDate() + 1);
          break;
        case 'yesterday':
          endDate = new Date(startOfCurrentProdDay);
          startDate = new Date(endDate);
          startDate.setDate(startDate.getDate() - 1);
          break;
        case 'week':
          startDate = new Date(startOfCurrentProdDay);
          startDate.setDate(startDate.getDate() - 6);
          endDate = new Date(startOfCurrentProdDay);
          endDate.setDate(endDate.getDate() + 1);
          break;
        case 'month':
          startDate = new Date(startOfCurrentProdDay);
          startDate.setMonth(startDate.getMonth() - 1);
          endDate = new Date(startOfCurrentProdDay);
          endDate.setDate(endDate.getDate() + 1);
          break;
        case 'custom':
          if (customStartDate && customEndDate) {
            // Parse custom dates and apply changeover time
            startDate = new Date(customStartDate);
            startDate.setHours(coHours, coMinutes, 0, 0);
            endDate = new Date(customEndDate);
            endDate.setDate(endDate.getDate() + 1); // Include the end date
            endDate.setHours(coHours, coMinutes, 0, 0);
          } else if (customStartDate) {
            // Single date selected - show just that day
            startDate = new Date(customStartDate);
            startDate.setHours(coHours, coMinutes, 0, 0);
            endDate = new Date(startDate);
            endDate.setDate(endDate.getDate() + 1);
          } else {
            // Fallback to today if no dates selected
            startDate = new Date(startOfCurrentProdDay);
            endDate = new Date(startDate);
            endDate.setDate(endDate.getDate() + 1);
          }
          break;
      }
      return { startDate, endDate };
    };

    const { startDate, endDate } = calculateBoundaries();

    try {
      let data: any[] = [];
      if (aggregation === 'none') {
        const raw = await api.records.getRawByDateRange(selectedSampleId, startDate, endDate);

        // Fetch abnormality notes map for these analysis records
        const recordIds = raw.map(r => r.id).filter(Boolean);
        let abnMap: Record<string, string> = {};
        if (recordIds.length > 0) {
          try {
            abnMap = await api.abnormality.getAnalysisAbnormalityDescriptionsMap(recordIds);
          } catch (err) {
            console.error('Failed to fetch abnormality descriptions for Report:', err);
          }
        }

        data = raw.map(r => {
          const abnDesc = abnMap[r.id];
          let combinedNotes = r.notes || '';
          if (abnDesc) {
            if (combinedNotes && !abnDesc.includes(combinedNotes)) {
              combinedNotes = `${abnDesc} (${combinedNotes})`;
            } else {
              combinedNotes = abnDesc;
            }
          }
          return {
            ...r,
            notes: combinedNotes,
            _timeLabel: new Date(r.scheduled_time).toLocaleString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' })
          };
        });
      } else {
        const [hours] = timeSettings.day_changeover_time.split(':');
        data = await api.records.getAggregatedReport(selectedSampleId, startDate, endDate, aggregation, hours);
        data = data.map(r => {
          // For hourly aggregation, show date and hour; for others, just the date
          if (aggregation === 'hourly') {
            const parts = r.id.split('T');
            const datePart = parts[0];
            const hourPart = parts[1] ? parts[1].substring(0, 2) + ':00' : '';
            return { ...r, _timeLabel: `${datePart} ${hourPart}`.trim() };
          }
          return { ...r, _timeLabel: r.id.split('T')[0] };
        });
      }
      if (id === requestId.current) setProcessedData(data);
    } catch (e) {
      console.error(e);
      if (id === requestId.current) {
        setProcessedData([]);
        setLoadError(true);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [selectedSampleId, dateRange, timeSettings, aggregation, customStartDate, customEndDate]);

  useEffect(() => {
    setProcessedData([]);
    setLoadError(false);
    if (activeTab === 'tabular' && selectedSampleId && !metadataLoading && !metadataError) {
      void fetchData();
    } else {
      setLoading(false);
    }
    return () => { requestId.current += 1; };
  }, [activeTab, selectedSampleId, fetchData, metadataLoading, metadataError]);

  const activeParameters = useMemo(() => {
    return parameters
      .filter(p => p.sample_definition_id === selectedSampleId)
      .sort((a, b) => a.order_index - b.order_index);
  }, [selectedSampleId, parameters]);

  const visibleParameters = useMemo(() => {
    return activeParameters.filter(p => {
      if (p.is_calculated) return columnFilters.calculated;
      if (p.parameter_type === 'production_input' || p.parameter_type === 'production_calculated') return columnFilters.production;
      
      // Treat explicitly 'quality' OR uncategorized/empty as 'quality'
      return columnFilters.quality;
    });
  }, [activeParameters, columnFilters]);

  // Detect if current sample is clinker
  const selectedSample = samples.find(s => s.id === selectedSampleId);
  const selectedUnit = units.find(u => u.id === selectedUnitId);
  const selectedSubUnit = subUnits.find(su => su.id === selectedSubUnitId);
  const isCurrentSampleClinker = isClinkerSample(selectedSample, selectedUnit, selectedSubUnit);

  // Fetch quality targets when active parameters change
  useEffect(() => {
    const fetchQualityTargets = async () => {
      if (activeParameters.length === 0) {
        setQualityTargets([]);
        setClinkerExportTargets([]);
        return;
      }
      try {
        const paramIds = activeParameters.map(p => p.id);

        // Fetch standard targets
        const standardTargets = await api.qualityTargets.getByParameterIds(paramIds, 'standard');
        setQualityTargets(standardTargets);

        // Fetch clinker export targets if this is a clinker sample
        if (isCurrentSampleClinker) {
          const clinkerTargets = await api.qualityTargets.getByParameterIds(paramIds, 'clinker_export');
          setClinkerExportTargets(clinkerTargets);
        } else {
          setClinkerExportTargets([]);
        }
      } catch (e) {
        console.error('Error fetching quality targets:', e);
        setQualityTargets([]);
        setClinkerExportTargets([]);
      }
    };
    fetchQualityTargets();
  }, [activeParameters, isCurrentSampleClinker]);

  // Correction Factors State
  const [correctionFactors, setCorrectionFactors] = useState<CorrectionFactor[]>([]);

  useEffect(() => {
    if (activeParameters.length > 0) {
      const paramIds = activeParameters.map(p => p.id);
      api.correctionFactors.getActiveByParameterIds(paramIds)
        .then(setCorrectionFactors)
        .catch(e => console.error('Failed to fetch correction factors:', e));
    } else {
      setCorrectionFactors([]);
    }
  }, [activeParameters]);

  const paramIdToCodeMap = useMemo(() => {
    const map: Record<string, string> = {};
    activeParameters.forEach(p => { map[p.id] = p.code; });
    return map;
  }, [activeParameters]);

  const correctionMap = useMemo(() => {
    return buildCorrectionMap(correctionFactors, paramIdToCodeMap);
  }, [correctionFactors, paramIdToCodeMap]);

  const getDisplayedParameterValue = useCallback((row: any, param: AnalysisParameter) => {
    let vals = row.values;
    if (vals && correctionMap.size > 0) {
      vals = applyCorrectionFactors(vals, correctionMap);
    }

    if (aggregation !== 'none' && aggregationType === 'std_dev') {
      if (row.std_values) {
        return row.std_values[param.code];
      }
      return vals?.[param.code] ?? row.production_values?.[param.code];
    }

    return vals?.[param.code] ?? row.production_values?.[param.code];
  }, [aggregation, aggregationType, correctionMap]);

  const finalData = useMemo(() => {
    // Shift filtering: First try using stored shift field, then fallback to time-based calculation
    // This handles records where shift field is empty/null
    const filterByShift = () => {
      if (selectedShift === 'all' || aggregation !== 'none') return processedData;

      const selectedShiftDef = shifts.find(s => s.name === selectedShift);
      if (!selectedShiftDef || !selectedShiftDef.start_time || !selectedShiftDef.end_time) {
        // Fallback to string comparison if shift definition not found
        return processedData.filter(r => r.shift === selectedShift);
      }

      const [startH, startM] = selectedShiftDef.start_time.split(':').map(Number);
      const [endH, endM] = selectedShiftDef.end_time.split(':').map(Number);
      const startMinutes = startH * 60 + (startM || 0);
      const endMinutes = endH * 60 + (endM || 0);

      return processedData.filter(r => {
        // First, if record has shift field set and matches, include it
        if (r.shift && r.shift === selectedShift) return true;

        // Fallback: Calculate shift based on scheduled_time
        const recordDate = new Date(r.scheduled_time);
        const recordMinutes = recordDate.getHours() * 60 + recordDate.getMinutes();

        // Handle shifts that cross midnight (e.g., 23:00 to 07:00)
        if (endMinutes <= startMinutes) {
          return recordMinutes >= startMinutes || recordMinutes < endMinutes;
        }
        // Normal shift (e.g., 08:00 to 16:00)
        return recordMinutes >= startMinutes && recordMinutes < endMinutes;
      });
    };

    const data = filterByShift();

    return [...data].sort((a, b) => {
      const timeA = new Date(a.scheduled_time || a.id).getTime(); // Fallback to ID for aggregated
      const timeB = new Date(b.scheduled_time || b.id).getTime();
      return sortOrder === 'desc' ? timeA - timeB : timeB - timeA;
    });
  }, [processedData, selectedShift, aggregation, aggregationType, sortOrder, shifts]);

  const statistics = useMemo(() => {
    const stats: Record<string, { min: number, max: number, avg: number, std: number }> = {};

    activeParameters.forEach(param => {
      const values = finalData
        .map(r => getDisplayedParameterValue(r, param))
        .filter(v => typeof v === 'number' && !isNaN(v));

      if (values.length > 0) {
        const min = Math.min(...values);
        const max = Math.max(...values);
        const sum = values.reduce((a, b) => a + b, 0);
        const avg = sum / values.length;

        const squareDiffs = values.map(value => Math.pow(value - avg, 2));
        const avgSquareDiff = squareDiffs.reduce((a, b) => a + b, 0) / values.length;
        const std = Math.sqrt(avgSquareDiff);

        stats[param.code] = {
          min: parseFloat(min.toFixed(2)),
          max: parseFloat(max.toFixed(2)),
          avg: parseFloat(avg.toFixed(2)),
          std: parseFloat(std.toFixed(2))
        };
      }
    });
    return stats;
  }, [finalData, activeParameters, getDisplayedParameterValue]);

  // Calculate QAF (Quality Assurance Factor) for each parameter - Standard targets
  const qafStats = useMemo(() => {
    const qaf: Record<string, number | null> = {};

    activeParameters.forEach(param => {
      const target = qualityTargets.find(t => t.parameter_id === param.id);

      // If no target configured, QAF is null
      if (!target || (target.min_value === null && target.max_value === null)) {
        qaf[param.code] = null;
        return;
      }

      const values = finalData
        .map(r => getDisplayedParameterValue(r, param))
        .filter(v => typeof v === 'number' && !isNaN(v));

      if (values.length === 0) {
        qaf[param.code] = null;
        return;
      }

      // Count values meeting the target threshold
      const meetingTarget = values.filter(v => {
        const meetsMin = target.min_value === null || v >= target.min_value;
        const meetsMax = target.max_value === null || v <= target.max_value;
        return meetsMin && meetsMax;
      }).length;

      qaf[param.code] = parseFloat(((meetingTarget / values.length) * 100).toFixed(2));
    });

    return qaf;
  }, [finalData, activeParameters, qualityTargets, getDisplayedParameterValue]);

  // Calculate QAF Clinker Export (only for C3S and FCaO)
  const qafClinkerExportStats = useMemo(() => {
    if (!isCurrentSampleClinker || clinkerExportTargets.length === 0) {
      return {};
    }

    const qaf: Record<string, number | null> = {};

    activeParameters.forEach(param => {
      // Only calculate for C3S and FCaO
      const isClinkerParam = CLINKER_EXPORT_PARAMS.some(code =>
        param.code?.toUpperCase() === code || param.name?.toUpperCase() === code
      );

      if (!isClinkerParam) {
        qaf[param.code] = null;
        return;
      }

      const target = clinkerExportTargets.find(t => t.parameter_id === param.id);

      if (!target || (target.min_value === null && target.max_value === null)) {
        qaf[param.code] = null;
        return;
      }

      const values = finalData
        .map(r => getDisplayedParameterValue(r, param))
        .filter(v => typeof v === 'number' && !isNaN(v));

      if (values.length === 0) {
        qaf[param.code] = null;
        return;
      }

      const meetingTarget = values.filter(v => {
        const meetsMin = target.min_value === null || v >= target.min_value;
        const meetsMax = target.max_value === null || v <= target.max_value;
        return meetsMin && meetsMax;
      }).length;

      qaf[param.code] = parseFloat(((meetingTarget / values.length) * 100).toFixed(2));
    });

    return qaf;
  }, [finalData, activeParameters, clinkerExportTargets, isCurrentSampleClinker, getDisplayedParameterValue]);

  const handleExport = async () => {
    if (finalData.length === 0 || exporting || loading) return;
    setExporting(true);
    setExportError(false);

    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Report');

      // Define border style
      const borderStyle: Partial<ExcelJS.Borders> = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' }
      };
      const headerFont: Partial<ExcelJS.Font> = { bold: true, name: 'Calibri', size: 11 };

      // Title Row
      const sampleName = samples.find(s => s.id === selectedSampleId)?.name || 'Report';
      const totalCols = 2 + visibleParameters.length + 1; // Time, Status, Params..., Notes
      sheet.mergeCells(1, 1, 1, totalCols);
      const titleCell = sheet.getCell(1, 1);
      titleCell.value = `Quality Data Report - ${sampleName}`;
      titleCell.font = { ...headerFont, size: 14 };
      titleCell.alignment = { horizontal: 'center' };

      // Date/Filter Row
      sheet.mergeCells(2, 1, 2, totalCols);
      const dateCell = sheet.getCell(2, 1);
      dateCell.value = `Date Range: ${dateRange} | Aggregation: ${aggregation}`;
      dateCell.font = { name: 'Calibri', size: 10, italic: true };
      dateCell.alignment = { horizontal: 'center' };

      // Header Row
      const headerRow = sheet.getRow(4);
      const headers = ['Time', 'Status', ...visibleParameters.map(p => p.name), 'Notes'];
      headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.border = borderStyle;
        cell.font = headerFont;
        cell.alignment = { horizontal: 'center' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      });

      // Set column widths
      sheet.getColumn(1).width = 20; // Time
      sheet.getColumn(2).width = 12; // Status
      visibleParameters.forEach((_, idx) => {
        sheet.getColumn(idx + 3).width = 12;
      });
      sheet.getColumn(headers.length).width = 30; // Notes

      // Data Rows
      finalData.forEach((row, rIdx) => {
        const dataRow = sheet.getRow(5 + rIdx);

        // Time
        const timeCell = dataRow.getCell(1);
        timeCell.value = row._timeLabel || '';
        timeCell.border = borderStyle;
        timeCell.alignment = { horizontal: 'center' };

        // Status
        const statusCell = dataRow.getCell(2);
        statusCell.value = row.status || '';
        statusCell.border = borderStyle;
        statusCell.alignment = { horizontal: 'center' };

        // Parameter Values
        visibleParameters.forEach((p, pIdx) => {
          const cell = dataRow.getCell(pIdx + 3);
          const val = getDisplayedParameterValue(row, p);
          if (typeof val === 'number') {
            cell.value = val;
            cell.numFmt = '0.00';
          }
          cell.border = borderStyle;
          cell.alignment = { horizontal: 'center' };
        });

        // Notes
        const notesCell = dataRow.getCell(headers.length);
        notesCell.value = row.notes || '';
        notesCell.border = borderStyle;
      });

      // Statistics Footer
      const statsStartRow = 5 + finalData.length + 1;
      const statsLabels = ['Average', 'Min', 'Max', 'SD', 'QAF (%)'];
      const statsKeys = ['avg', 'min', 'max', 'std', 'qaf'] as const;

      statsLabels.forEach((label, sIdx) => {
        const row = sheet.getRow(statsStartRow + sIdx);

        // Label
        const labelCell = row.getCell(1);
        labelCell.value = label;
        labelCell.border = borderStyle;
        labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        labelCell.font = { ...headerFont, italic: true, color: { argb: 'FF0F172A' } };

        // Empty Status cell
        const statusCell = row.getCell(2);
        statusCell.value = '';
        statusCell.border = borderStyle;
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };

        // Stats Values
        visibleParameters.forEach((p, pIdx) => {
          const cell = row.getCell(pIdx + 3);
          let val: number | null | undefined;
          if (statsKeys[sIdx] === 'qaf') {
            val = qafStats[p.code];
          } else {
            val = statistics[p.code] ? statistics[p.code][statsKeys[sIdx] as keyof typeof statistics[typeof p.code]] : null;
          }
          if (typeof val === 'number') {
            cell.value = val;
            cell.numFmt = '0.00';
          }
          cell.border = borderStyle;
          cell.alignment = { horizontal: 'center' };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
          cell.font = { color: { argb: 'FF0F172A' }, name: 'Calibri', size: 11, bold: true };
        });

        // Empty Notes cell
        const notesCell = row.getCell(headers.length);
        notesCell.value = '';
        notesCell.border = borderStyle;
        notesCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      });

      // Generate and save file
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      saveAs(blob, `Report_${sampleName.replace(/\s+/g, '_')}_${dateRange}.xlsx`);
    } catch (error) {
      console.error('Export failed:', error);
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  // Build stat rows - conditionally include Clinker Export row
  const statRows = useMemo(() => {
    const rows: Array<{ label: string; key: string; color: string; isClinkerExport?: boolean }> = [
      { label: 'Average', key: 'avg', color: 'text-emerald-400' },
      { label: 'Min', key: 'min', color: 'text-slate-300' },
      { label: 'Max', key: 'max', color: 'text-slate-300' },
      { label: 'SD', key: 'std', color: 'text-blue-400' },
      { label: 'QAF (%)', key: 'qaf', color: 'text-amber-400' }
    ];

    // Add Clinker Export row if this is a clinker sample with targets configured
    if (isCurrentSampleClinker && clinkerExportTargets.length > 0) {
      rows.push({ label: 'QAF Clinker Export (%)', key: 'qaf_clinker', color: 'text-orange-400', isClinkerExport: true });
    }

    return rows;
  }, [isCurrentSampleClinker, clinkerExportTargets]);

  const reportTheme = useMemo<Theme>(() => {
    // Glide draws on canvas and needs resolved colors rather than CSS variables.
    const palette = isDarkMode
      ? { canvas: '#171614', ash: '#27241f', fog: '#211e1a', ivory: '#322b22', text: '#f4f0e8', muted: '#c5bdb0', line: '#463f36', accent: '#ff9b75' }
      : { canvas: '#ffffff', ash: '#efefef', fog: '#f5f5f5', ivory: '#ebe6dd', text: '#202020', muted: '#4d4d4d', line: '#e8e8e8', accent: '#ae3c10' };

    return {
      ...getDefaultTheme(),
      fontFamily: 'Inter, sans-serif',
      bgHeader: palette.ash,
      bgHeaderHasFocus: palette.ivory,
      bgHeaderHovered: palette.ivory,
      textHeader: palette.text,
      textHeaderSelected: palette.text,
      bgCell: palette.canvas,
      bgCellMedium: palette.fog,
      textDark: palette.text,
      textMedium: palette.muted,
      textLight: palette.muted,
      borderColor: palette.line,
      horizontalBorderColor: palette.line,
      headerBottomBorderColor: palette.line,
      accentColor: palette.accent,
      accentLight: isDarkMode ? 'rgba(255, 155, 117, 0.2)' : 'rgba(174, 60, 16, 0.14)',
      linkColor: palette.accent
    };
  }, [isDarkMode]);

  const reportColumns = useMemo<readonly GridColumn[]>(() => {
    const timeTitle = sortOrder === 'desc' ? 'Time ↓' : 'Time ↑';

    return [
      { id: 'time', title: timeTitle, width: 130 },
      { id: 'status', title: 'Status', width: 80 },
      ...visibleParameters.map(param => ({
        id: param.code,
        title: param.unit ? `${param.name} (${param.unit})` : param.name,
        width: 78
      })),
      { id: 'notes', title: 'Notes', width: 180 }
    ];
  }, [sortOrder, visibleParameters]);

  const reportRows = useMemo<ReportGridRow[]>(() => {
    if (finalData.length === 0) return [];

    return [
      ...finalData.map(record => ({ kind: 'data', record }) as ReportGridRow),
      { kind: 'summary-title' },
      ...statRows.map(row => ({ kind: 'summary-stat', ...row }) as ReportGridRow)
    ];
  }, [finalData, statRows]);

  const frozenSummaryRows = finalData.length > 0 ? statRows.length + 1 : 0;

  const getSummaryValue = useCallback((row: Extract<ReportGridRow, { kind: 'summary-stat' }>, param: AnalysisParameter) => {
    if (row.key === 'qaf_clinker') {
      return qafClinkerExportStats[param.code];
    }

    if (row.key === 'qaf') {
      return qafStats[param.code];
    }

    return statistics[param.code]
      ? statistics[param.code][row.key as keyof typeof statistics[typeof param.code]]
      : null;
  }, [qafClinkerExportStats, qafStats, statistics]);

  const getSummaryTextColor = useCallback((colorClass: string) => {
    if (colorClass.includes('emerald')) return isDarkMode ? '#34d399' : '#047857';
    if (colorClass.includes('blue')) return isDarkMode ? '#60a5fa' : '#1d4ed8';
    if (colorClass.includes('amber')) return isDarkMode ? '#fbbf24' : '#b45309';
    if (colorClass.includes('orange')) return isDarkMode ? '#fb923c' : '#c2410c';
    return isDarkMode ? '#f1f5f9' : '#0f172a';
  }, [isDarkMode]);

  const getHighlightThemeOverride = useCallback((val: number | null | undefined, paramId: string, paramCode: string): Partial<Theme> | undefined => {
    if (!highlightEnabled || typeof val !== 'number') return undefined;
    const target = qualityTargets.find(t => t.parameter_id === paramId);
    if (!target || (target.min_value === null && target.max_value === null)) return undefined;

    let isOut = false;
    let diff = 0;

    if (target.min_value !== null && val < target.min_value) {
      isOut = true;
      diff = target.min_value - val;
    } else if (target.max_value !== null && val > target.max_value) {
      isOut = true;
      diff = val - target.max_value;
    }

    if (!isOut) {
      return isDarkMode
        ? { bgCell: 'rgba(20, 83, 45, 0.5)', textDark: '#86efac' }
        : { bgCell: '#dcfce7', textDark: '#15803d' };
    }

    const std = statistics[paramCode]?.std || 0;

    if (std > 0) {
      if (diff > 2 * std) {
        return isDarkMode
          ? { bgCell: 'rgba(127, 29, 29, 0.45)', textDark: '#fca5a5' }
          : { bgCell: '#fee2e2', textDark: '#b91c1c' };
      }

      if (diff > 1 * std) {
        return isDarkMode
          ? { bgCell: 'rgba(133, 77, 14, 0.45)', textDark: '#fde68a' }
          : { bgCell: '#fef3c7', textDark: '#92400e' };
      }
    }

    return isDarkMode
      ? { bgCell: 'rgba(113, 63, 18, 0.28)', textDark: '#fcd34d' }
      : { bgCell: '#fefce8', textDark: '#ca8a04' };
  }, [highlightEnabled, isDarkMode, qualityTargets, statistics]);

  const reportRowHeight = useCallback((rowIndex: number) => {
    const row = reportRows[rowIndex];
    if (row?.kind === 'summary-title') return 28;
    if (row?.kind === 'summary-stat') return 26;
    return 28;
  }, [reportRows]);

  const getReportCellContent = useCallback((cell: Item): GridCell => {
    const [colIndex, rowIndex] = cell;
    const row = reportRows[rowIndex];
    const column = reportColumns[colIndex];

    if (!row || !column) {
      return {
        kind: GridCellKind.Loading,
        allowOverlay: false
      };
    }

    const summaryBg = reportTheme.bgHeader;
    const summaryBorder = reportTheme.borderColor;
    const summaryText = reportTheme.textDark;

    if (row.kind === 'summary-title') {
      return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        readonly: true,
        data: colIndex === 0 ? 'Statistical Summary' : '',
        displayData: colIndex === 0 ? 'Statistical Summary' : '',
        contentAlign: 'left',
        themeOverride: {
          bgCell: summaryBg,
          textDark: colIndex === 0 ? reportTheme.accentColor : summaryText,
          borderColor: summaryBorder,
          horizontalBorderColor: summaryBorder
        }
      };
    }

    if (row.kind === 'summary-stat') {
      if (colIndex === 0) {
        return {
          kind: GridCellKind.Text,
          allowOverlay: false,
          readonly: true,
          data: row.label,
          displayData: row.label,
          contentAlign: 'left',
          themeOverride: {
            bgCell: summaryBg,
            textDark: summaryText,
            borderColor: summaryBorder,
            horizontalBorderColor: summaryBorder
          }
        };
      }

      if (colIndex === 1 || colIndex === reportColumns.length - 1) {
        return {
          kind: GridCellKind.Text,
          allowOverlay: false,
          readonly: true,
          data: '',
          displayData: '',
          contentAlign: 'left',
          themeOverride: {
            bgCell: summaryBg,
            textDark: summaryText,
            borderColor: summaryBorder,
            horizontalBorderColor: summaryBorder
          }
        };
      }

      const param = visibleParameters[colIndex - 2];
      const value = param ? getSummaryValue(row, param) : null;
      const displayValue = value !== null && value !== undefined ? String(value) : '-';

      return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        readonly: true,
        data: displayValue,
        displayData: displayValue,
        contentAlign: 'right',
        themeOverride: {
          bgCell: summaryBg,
          textDark: getSummaryTextColor(row.color),
          borderColor: summaryBorder,
          horizontalBorderColor: summaryBorder
        }
      };
    }

    if (colIndex === 0) {
      return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        readonly: true,
        data: row.record._timeLabel,
        displayData: row.record._timeLabel,
        contentAlign: 'left',
        themeOverride: { bgCell: reportTheme.bgCellMedium, textDark: reportTheme.textDark }
      };
    }

    if (colIndex === 1) {
      const statusValue = row.record.status ?? '';
      return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        readonly: true,
        data: statusValue,
        displayData: statusValue,
        contentAlign: 'center'
      };
    }

    if (colIndex === reportColumns.length - 1) {
      const notesValue = row.record.notes ?? '';
      return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        readonly: true,
        data: notesValue,
        displayData: notesValue,
        contentAlign: 'left'
      };
    }

    const param = visibleParameters[colIndex - 2];
    const value = param ? getDisplayedParameterValue(row.record, param) : undefined;

    return {
      kind: GridCellKind.Number,
      allowOverlay: false,
      readonly: true,
      data: typeof value === 'number' ? value : undefined,
      displayData: typeof value === 'number' ? value.toFixed(2) : '-',
      fixedDecimals: 2,
      allowNegative: true,
      thousandSeparator: false,
      contentAlign: 'right',
      themeOverride: param ? getHighlightThemeOverride(typeof value === 'number' ? value : undefined, param.id, param.code) : undefined
    };
  }, [
    getDisplayedParameterValue,
    getHighlightThemeOverride,
    getSummaryTextColor,
    getSummaryValue,
    reportTheme,
    reportColumns,
    reportRows,
    visibleParameters
  ]);

  const busy = metadataLoading || loading;
  const canUseTable = !busy && !metadataError && !loadError && finalData.length > 0;

  return (
    <main className="qc-report" data-qc-theme="refero">
      <header className="qc-report-header">
        <nav aria-label="Lokasi halaman laporan">
          <ol className="qc-report-location">
            <li>Laporan</li>
            <li><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{REPORT_LABELS[activeTab]}</span></li>
          </ol>
        </nav>
        <div className="qc-report-session">
          {activeSession.operator && <span><User size={15} aria-hidden="true" />{activeSession.operator}</span>}
          {activeSession.shift && <span><Briefcase size={15} aria-hidden="true" />{activeSession.shift}</span>}
          {userProfile && (
            <>
              <span className="qc-report-role">{userProfile.role}</span>
              <button type="button" className="qc-report-button" aria-label="Keluar" title="Keluar"
                onClick={async () => {
                  try {
                    const { supabase } = await import('../services/supabaseClient');
                    if (supabase) {
                      const { error } = await supabase.auth.signOut();
                      if (error) console.warn('Logout warning:', error.message);
                    }
                  } catch (error) {
                    console.error('Logout failed:', error);
                  } finally {
                    localStorage.clear();
                    window.location.href = '/';
                  }
                }}>
                <LogOut size={16} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </header>

      <div className={activeTab === 'tabular' ? 'qc-report-tabular' : 'qc-report-module'}>
        {activeTab === 'tabular' && (
          <>
            <section className="qc-report-filters" aria-label="Filter laporan tabular">
              <div className="qc-report-scope">
                <label>Plant
                  <select value={plant?.id ?? ''} onChange={e => setSelectedPlantId(e.target.value)} disabled={!plants.length}>
                    {!plants.length && <option value="">Plant belum tersedia</option>}
                    {plants.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Unit
                  <select value={unit?.id ?? ''} onChange={e => setSelectedUnitId(e.target.value)} disabled={!plantUnits.length}>
                    {!plantUnits.length && <option value="">Unit belum tersedia</option>}
                    {plantUnits.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Subunit
                  <select value={subUnit?.id ?? ''} onChange={e => setSelectedSubUnitId(e.target.value)} disabled={!unitSubUnits.length}>
                    {!unitSubUnits.length && <option value="">Subunit belum tersedia</option>}
                    {unitSubUnits.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Sampel
                  <select value={selectedSampleId} onChange={e => setSelectedSampleId(e.target.value)} disabled={!subUnitSamples.length}>
                    {!selectedSampleId && <option value="">{subUnitSamples.length ? "Pilih sampel" : "Sampel belum tersedia"}</option>}
                    {subUnitSamples.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
              </div>
              <div className="qc-report-period">
                <label>Periode
                  <select value={dateRange} onChange={e => {
                    const period = e.target.value as DateRangeOption;
                    setDateRange(period);
                    if (period !== 'custom') {
                      setCustomStartDate('');
                      setCustomEndDate('');
                    }
                  }}>
                    <option value="today">Hari ini</option>
                    <option value="yesterday">Kemarin</option>
                    <option value="week">7 hari</option>
                    <option value="month">1 bulan</option>
                    <option value="custom">Rentang tanggal</option>
                  </select>
                </label>
                {dateRange === 'custom' && (
                  <>
                    <label>Dari <input type="date" value={customStartDate} onChange={e => setCustomStartDate(e.target.value)} /></label>
                    <label>Sampai <input type="date" value={customEndDate} min={customStartDate} onChange={e => setCustomEndDate(e.target.value)} /></label>
                  </>
                )}
                <label>Shift
                  <select value={selectedShift} onChange={e => setSelectedShift(e.target.value)} disabled={aggregation !== 'none'}>
                    <option value="all">Semua shift</option>
                    {shifts.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}
                  </select>
                </label>
                <label>Agregasi
                  <select value={aggregation} onChange={e => setAggregation(e.target.value as AggregationMode)}>
                    <option value="none">Data mentah</option>
                    <option value="hourly">Per jam</option>
                    <option value="daily">Harian</option>
                    <option value="monthly">Bulanan</option>
                  </select>
                </label>
                {aggregation !== 'none' && (
                  <label>Statistik
                    <select value={aggregationType} onChange={e => setAggregationType(e.target.value as AggregationType)}>
                      <option value="average">Rata-rata</option>
                      <option value="std_dev">Simpangan baku</option>
                    </select>
                  </label>
                )}
              </div>
            </section>

            <div className="qc-report-table-tools">
              <div role="status" className="qc-report-row-count">{busy ? 'Memuat…' : loadError || metadataError ? '' : finalData.length + ' baris data'}</div>
              <div className="qc-report-actions">
                <div className="qc-report-columns" ref={columnDropdownRef} onKeyDown={event => {
                  if (event.key === 'Escape' && showColumnDropdown) {
                    setShowColumnDropdown(false);
                    columnsButton.current?.focus();
                  }
                }}>
                  <button type="button" className="qc-report-button" ref={columnsButton}
                    aria-expanded={showColumnDropdown} onClick={() => setShowColumnDropdown(value => !value)}>
                    <Layers size={16} aria-hidden="true" /> Kolom
                  </button>
                  {showColumnDropdown && (
                    <div className="qc-report-column-options">
                      {([
                        ['quality', 'Parameter kualitas'],
                        ['production', 'Parameter produksi'],
                        ['calculated', 'Parameter kalkulasi']
                      ] as const).map(([key, label]) => (
                        <label key={key}><input type="checkbox" checked={columnFilters[key]}
                          onChange={e => setColumnFilters(prev => ({ ...prev, [key]: e.target.checked }))} />{label}</label>
                      ))}
                      <button type="button" className="qc-report-button" onClick={() => setColumnFilters({ quality: true, production: true, calculated: true })}>Pilih semua</button>
                    </div>
                  )}
                </div>
                <button type="button" className="qc-report-button" disabled={!canUseTable}
                  onClick={() => setSortOrder(value => value === 'asc' ? 'desc' : 'asc')}>
                  <ArrowDownUp size={15} aria-hidden="true" /> {sortOrder === 'desc' ? 'Terlama dulu' : 'Terbaru dulu'}
                </button>
                <button type="button" className="qc-report-button" aria-pressed={highlightEnabled} onClick={() => setHighlightEnabled(value => !value)}>
                  <Activity size={16} aria-hidden="true" /> Sorot target
                </button>
                <button type="button" className="qc-report-button" title="Muat ulang" aria-label="Muat ulang"
                  disabled={busy || (!metadataError && !selectedSampleId)} onClick={metadataError ? fetchMetadata : fetchData}>
                  <RefreshCw size={16} aria-hidden="true" />
                </button>
                <button type="button" className="qc-report-button qc-report-primary" disabled={!canUseTable || exporting} onClick={handleExport}>
                  <FileDown size={16} aria-hidden="true" /> {exporting ? 'Menyiapkan XLSX…' : 'Ekspor XLSX'}
                </button>
              </div>
            </div>
            {exportError && <p role="alert" className="qc-report-error">Ekspor XLSX gagal. Coba lagi.</p>}

            <section className="qc-report-table" aria-label="Tabel data mutu" aria-busy={busy}>
              {canUseTable ? (
                <div className="qc-report-grid">
                  <DataEditor
                    width="100%" height="100%" theme={reportTheme} columns={reportColumns}
                    rows={reportRows.length} getCellContent={getReportCellContent}
                    getCellsForSelection={true} copyHeaders={true} rowMarkers="none"
                    freezeColumns={1} freezeTrailingRows={frozenSummaryRows}
                    headerHeight={36} rowHeight={reportRowHeight} smoothScrollX smoothScrollY
                    onHeaderClicked={index => {
                      if (index === 0) setSortOrder(value => value === 'asc' ? 'desc' : 'asc');
                    }}
                  />
                </div>
              ) : (
                <div className="qc-report-state" role={metadataError || loadError ? 'alert' : undefined}>
                  {metadataError ? 'Gagal memuat pilihan laporan. Gunakan Muat ulang.'
                    : loadError ? 'Gagal memuat data laporan. Gunakan Muat ulang.'
                    : busy ? 'Memuat data laporan…'
                    : selectedSampleId ? 'Belum ada data untuk periode ini.'
                    : 'Sampel belum tersedia untuk pilihan ini.'}
                </div>
              )}
            </section>
          </>
        )}

        {/* Moisture Report Tab Content */}
        {activeTab === 'moisture' && (
          <MoistureReportTab hideTitle />
        )}

        {/* QAF Clinker Report Tab Content */}
        {activeTab === 'qafClinker' && (
          <QAFClinkerReportTab hideTitle />
        )}

        {/* Histogram Report Tab Content */}
        {activeTab === 'histogram' && (
          <HistogramReportTab />
        )}

        {/* Cement Quality Report Tab Content */}
        {activeTab === 'cementQuality' && (
          <CementQualityReportTab userProfile={userProfile} hideTitle />
        )}

        {/* QISI Dashboard Tab Content */}
        {activeTab === 'qisi' && (
          <QISIDashboard hideTitle />
        )}

        {/* Lab Comparison Report Tab Content */}
        {activeTab === 'labComparison' && (
          <LabComparisonReportTab />
        )}

        {/* Executive Summary Report Tab Content */}
        {activeTab === 'executive' && (
          <ExecutiveSummaryReportTab userProfile={userProfile} />
        )}

        {/* QAF Report Tab Content */}
        {activeTab === 'qafReport' && (
          <QAFReportTab />
        )}

      </div>

    </main>
  );
};
