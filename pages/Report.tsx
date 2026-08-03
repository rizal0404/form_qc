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
  FileDown, RefreshCw, Filter, Calendar,
  ChevronRight, Factory, Calculator, Table as TableIcon, Briefcase,
  Activity, Layers, Droplets, Package, LogOut, User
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
  const [animateIn, setAnimateIn] = useState(false);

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
  const [selectedSampleId, setSelectedSampleId] = useState<string>('');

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
  const [highlightEnabled, setHighlightEnabled] = useState(false);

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
    setAnimateIn(true);
    fetchMetadata();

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

  // Auto-select Plant
  useEffect(() => {
    if (plants.length > 0) {
      if (!selectedPlantId || !plants.find(p => p.id === selectedPlantId)) {
        setSelectedPlantId(plants[0].id);
      }
    } else if (plants.length === 0) {
      setSelectedPlantId('');
    }
  }, [plants, selectedPlantId]);

  useEffect(() => {
    if (selectedPlantId) {
      const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
      if (plantUnits.length > 0 && !plantUnits.find(u => u.id === selectedUnitId)) {
        setSelectedUnitId(plantUnits[0].id);
      } else if (plantUnits.length === 0) {
        setSelectedUnitId('');
      }
    }
  }, [selectedPlantId, units]);

  useEffect(() => {
    if (selectedUnitId) {
      const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
      if (unitSubUnits.length > 0 && !unitSubUnits.find(su => su.id === selectedSubUnitId)) {
        setSelectedSubUnitId(unitSubUnits[0].id);
      } else if (unitSubUnits.length === 0) {
        setSelectedSubUnitId('');
      }
    }
  }, [selectedUnitId, subUnits]);

  useEffect(() => {
    if (selectedSubUnitId) {
      const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
      if (subUnitSamples.length > 0 && !subUnitSamples.find(s => s.id === selectedSampleId)) {
        setSelectedSampleId(subUnitSamples[0].id);
      } else if (subUnitSamples.length === 0) {
        setSelectedSampleId('');
      }
    }
  }, [selectedSubUnitId, samples]);

  useEffect(() => {
    if (selectedSampleId) {
      fetchData();
    } else {
      setProcessedData([]);
    }
  }, [selectedSampleId, dateRange, timeSettings, aggregation, customStartDate, customEndDate]);

  const fetchMetadata = async () => {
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
  };

  const fetchData = async () => {
    if (!selectedSampleId) return;
    setLoading(true);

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
      setProcessedData(data);
    } catch (e) {
      console.error(e);
      setProcessedData([]);
    } finally {
      setLoading(false);
    }
  };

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
    if (finalData.length === 0) return;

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
    const base = getDefaultTheme();

    if (isDarkMode) {
      return {
        ...base,
        fontFamily: 'Inter, sans-serif',
        bgHeader: '#0f172a',
        bgHeaderHasFocus: '#111c34',
        bgHeaderHovered: '#172554',
        textHeader: '#cbd5e1',
        textHeaderSelected: '#f8fafc',
        bgCell: '#020617',
        bgCellMedium: '#0f172a',
        textDark: '#e2e8f0',
        textMedium: '#94a3b8',
        textLight: '#64748b',
        borderColor: '#1e293b',
        horizontalBorderColor: '#0f172a',
        headerBottomBorderColor: '#1e293b',
        accentColor: '#3b82f6',
        accentLight: 'rgba(59, 130, 246, 0.18)',
        linkColor: '#60a5fa'
      };
    }

    return {
      ...base,
      fontFamily: 'Inter, sans-serif',
      bgHeader: '#f8fafc',
      bgHeaderHasFocus: '#eff6ff',
      bgHeaderHovered: '#f1f5f9',
      textHeader: '#64748b',
      textHeaderSelected: '#0f172a',
      bgCell: '#ffffff',
      bgCellMedium: '#f8fafc',
      textDark: '#334155',
      textMedium: '#64748b',
      textLight: '#94a3b8',
      borderColor: '#e2e8f0',
      horizontalBorderColor: '#f1f5f9',
      headerBottomBorderColor: '#e2e8f0',
      accentColor: '#2563eb',
      accentLight: 'rgba(37, 99, 235, 0.14)',
      linkColor: '#2563eb'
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

    const summaryBg = isDarkMode ? '#1e293b' : '#e2e8f0';
    const summaryBorder = isDarkMode ? '#334155' : '#cbd5e1';
    const summaryText = isDarkMode ? '#f8fafc' : '#0f172a';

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
          textDark: colIndex === 0 ? (isDarkMode ? '#60a5fa' : '#1e3a8a') : summaryText,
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
            textDark: isDarkMode ? '#f1f5f9' : '#1e293b',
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
        themeOverride: isDarkMode
          ? { bgCell: '#0f172a', textDark: '#cbd5e1' }
          : { bgCell: '#f8fafc', textDark: '#475569' }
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
    isDarkMode,
    reportColumns,
    reportRows,
    visibleParameters
  ]);

  const renderReportTable = useCallback(() => (
    <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden flex flex-col relative">
      {loading && (
        <div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-30 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <RefreshCw size={32} className="text-blue-500 animate-spin" />
            <span className="text-sm font-medium text-slate-500">Loading Analysis Data...</span>
          </div>
        </div>
      )}

      {finalData.length > 0 ? (
        <div className="flex-1 min-h-[520px]">
          <DataEditor
            width="100%"
            height="100%"
            theme={reportTheme}
            columns={reportColumns}
            rows={reportRows.length}
            getCellContent={getReportCellContent}
            getCellsForSelection={true}
            copyHeaders={true}
            rowMarkers="none"
            freezeColumns={1}
            freezeTrailingRows={frozenSummaryRows}
            headerHeight={34}
            rowHeight={reportRowHeight}
            smoothScrollX
            smoothScrollY
            onHeaderClicked={(colIndex) => {
              if (colIndex === 0) {
                setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
              }
            }}
          />
        </div>
      ) : (
        <div className="p-12 text-center flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2 text-slate-400">
            <TableIcon size={48} className="opacity-20" />
            <p>No records found for this period.</p>
          </div>
        </div>
      )}
    </div>
  ), [
    finalData.length,
    frozenSummaryRows,
    getReportCellContent,
    loading,
    reportColumns,
    reportRowHeight,
    reportRows.length,
    reportTheme
  ]);

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0 relative h-full">
      <div className="absolute top-0 left-0 w-full h-64 bg-gradient-to-b from-blue-50 to-transparent dark:from-blue-900/10 dark:to-transparent pointer-events-none" />

      <header className="px-8 py-6 flex items-center justify-between relative z-10">
        <div>
          <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1">
            <span>Reports</span><ChevronRight size={14} /><span className="text-blue-600 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-400 px-2 py-0.5 rounded-md">
              {activeTab === 'tabular' && 'Tabular Data'}
              {activeTab === 'moisture' && 'Moisture'}
              {activeTab === 'cementQuality' && 'Cement Quality'}
              {activeTab === 'qafClinker' && 'Clinker QAF'}
              {activeTab === 'qisi' && 'QISI'}
              {activeTab === 'qafReport' && 'QAF Report'}
              {activeTab === 'labComparison' && 'Lab Comparison'}
              {activeTab === 'histogram' && 'Histogram'}
              {activeTab === 'executive' && 'Executive Summary'}
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
            {activeTab === 'tabular' && "Quality Data Report"}
            {activeTab === 'moisture' && "Laporan Moisture Bahan"}
            {activeTab === 'cementQuality' && "Laporan Mutu Semen"}
            {activeTab === 'qafClinker' && "Laporan QAF Clinker"}
            {activeTab === 'qisi' && "QISI Dashboard"}
            {activeTab === 'qafReport' && "QAF Report"}
            {activeTab === 'labComparison' && "Komparasi QA vs QC"}
            {activeTab === 'histogram' && "Laporan Histogram Quality"}
            {activeTab === 'executive' && "Daily Executive Summary"}
          </h2>
        </div>


        <div className="flex items-center gap-3">
          <div className="hidden sm:flex bg-white rounded-xl p-1 shadow-sm border border-slate-200 mr-2 items-center px-3 gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-600 border-r border-slate-200 pr-3">
              <User size={16} className={activeSession.operator ? 'text-emerald-500' : 'text-slate-400'} />
              {activeSession.operator || <span className="italic text-slate-400">No Operator</span>}
            </div>
            <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
              <Briefcase size={16} className={activeSession.shift ? 'text-blue-500' : 'text-slate-400'} />
              {activeSession.shift || <span className="italic text-slate-400">No Shift</span>}
            </div>
          </div>

          {/* Role Badge & Logout */}
          {userProfile && (
            <div className="flex items-center gap-2 bg-white rounded-xl shadow-sm border border-slate-200 px-3 py-1.5">
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${userProfile.role === 'admin'
                ? 'bg-purple-100 text-purple-700'
                : userProfile.role === 'operator'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
                }`}>
                {userProfile.role.toUpperCase()}
              </span>
              <button
                onClick={async () => {
                  try {
                    const { supabase } = await import('../services/supabaseClient');
                    if (supabase) {
                      const { error } = await supabase.auth.signOut();
                      if (error) console.warn("Logout warning:", error.message);
                    }
                  } catch (err) {
                    console.error("Logout failed:", err);
                  } finally {
                    localStorage.clear();
                    window.location.href = '/';
                  }
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all"
                title="Sign Out"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
        </div>
      </header>

      <div className={`flex-1 min-h-0 overflow-hidden px-8 pb-8 flex flex-col gap-6 transition-all duration-700 ${animateIn ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>

        {/* Tabular Report Tab Content */}
        {activeTab === 'tabular' && (
          <>
            <div className="relative z-50 bg-white/60 backdrop-blur-sm rounded-3xl border border-white/40 shadow-xl shadow-slate-200/50 p-4 flex flex-row items-center justify-between gap-4 flex-wrap">
              <div className="flex flex-wrap gap-2 items-center">
                <div className="flex items-center gap-1 bg-white px-2 py-1.5 rounded-lg border border-slate-200 shadow-sm"><Factory size={14} className="text-slate-400" />
                  {plants.length > 0 ? (
                    <select value={selectedPlantId} onChange={e => setSelectedPlantId(e.target.value)} className="bg-transparent text-xs font-bold text-slate-700 outline-none w-28">
                      {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  ) : (
                    <span className="text-xs italic text-gray-400 px-2">No Access</span>
                  )}
                </div>
                <ChevronRight size={14} className="text-slate-300" />
                <select value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)} className="bg-white px-2 py-1.5 rounded-lg border border-slate-200 shadow-sm text-xs font-bold text-slate-700 outline-none w-28">{units.filter(u => u.plant_id === selectedPlantId).map(u => (<option key={u.id} value={u.id}>{u.name}</option>))}</select>
                <ChevronRight size={14} className="text-slate-300" />
                <select value={selectedSubUnitId} onChange={e => setSelectedSubUnitId(e.target.value)} className="bg-white px-2 py-1.5 rounded-lg border border-slate-200 shadow-sm text-xs font-bold text-slate-700 outline-none w-28">{subUnits.filter(su => su.unit_id === selectedUnitId).map(su => (<option key={su.id} value={su.id}>{su.name}</option>))}</select>
                <ChevronRight size={14} className="text-slate-300" />
                <div className="flex items-center gap-1 bg-blue-50 px-2 py-1.5 rounded-lg border border-blue-100 shadow-sm"><select value={selectedSampleId} onChange={e => setSelectedSampleId(e.target.value)} className="bg-transparent text-xs font-bold text-blue-700 outline-none w-32">{samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => (<option key={s.id} value={s.id}>{s.name}</option>))}</select></div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-2 flex-wrap items-center">
                  {/* Column Filters Dropdown */}
                  <div className="relative" ref={columnDropdownRef}>
                    <button
                      onClick={() => setShowColumnDropdown(!showColumnDropdown)}
                      className={`flex items-center gap-2 pl-3 pr-3 py-1.5 border rounded-lg text-xs font-medium shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${showColumnDropdown ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'}`}
                    >
                      <Layers size={14} className={showColumnDropdown ? 'text-blue-500' : 'text-slate-400'} />
                      <span>Kolom</span>
                    </button>
                    {showColumnDropdown && (
                      <div className="absolute top-full left-0 mt-1.5 w-48 bg-white border border-slate-200 shadow-xl rounded-xl z-50 overflow-hidden flex flex-col animate-in fade-in slide-in-from-top-2">
                        <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/50">
                          <span className="text-xs font-bold text-slate-800">Tampilkan Kolom</span>
                        </div>
                        <div className="p-2 flex flex-col gap-1">
                          <label className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors group">
                            <input
                              type="checkbox"
                              checked={columnFilters.quality}
                              onChange={(e) => setColumnFilters(prev => ({ ...prev, quality: e.target.checked }))}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-500 focus:ring-blue-500/20"
                            />
                            <span className="text-xs font-medium text-slate-700 group-hover:text-slate-900">Param. Kualitas</span>
                          </label>
                          <label className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors group">
                            <input
                              type="checkbox"
                              checked={columnFilters.production}
                              onChange={(e) => setColumnFilters(prev => ({ ...prev, production: e.target.checked }))}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-500 focus:ring-blue-500/20"
                            />
                            <span className="text-xs font-medium text-slate-700 group-hover:text-slate-900">Param. Produksi</span>
                          </label>
                          <label className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors group">
                            <input
                              type="checkbox"
                              checked={columnFilters.calculated}
                              onChange={(e) => setColumnFilters(prev => ({ ...prev, calculated: e.target.checked }))}
                              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-500 focus:ring-blue-500/20"
                            />
                            <span className="text-xs font-medium text-slate-700 group-hover:text-slate-900">Param. Kalkulasi</span>
                          </label>
                        </div>
                        <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex justify-end">
                          <button
                            onClick={() => setColumnFilters({ quality: true, production: true, calculated: true })}
                            className="text-[11px] font-bold text-blue-600 hover:text-blue-800 transition-colors"
                          >
                            Pilih Semua
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="relative group">
                    <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                      <Calendar size={14} className="text-slate-400 group-focus-within:text-blue-500" />
                    </div>
                    <select
                      value={dateRange}
                      onChange={(e) => {
                        const val = e.target.value as DateRangeOption;
                        setDateRange(val);
                        // Reset custom dates when switching away from custom
                        if (val !== 'custom') {
                          setCustomStartDate('');
                          setCustomEndDate('');
                        }
                      }}
                      className="pl-8 pr-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[100px]"
                    >
                      <option value="today">Today</option>
                      <option value="yesterday">Yesterday</option>
                      <option value="week">Week</option>
                      <option value="month">Month</option>
                      <option value="custom">Custom...</option>
                    </select>
                  </div>

                  {/* Custom Date Picker */}
                  {dateRange === 'custom' && (
                    <div className="flex items-center gap-1.5 bg-blue-50 px-2 py-1 rounded-lg border border-blue-100">
                      <input
                        type="date"
                        value={customStartDate}
                        onChange={(e) => setCustomStartDate(e.target.value)}
                        className="bg-transparent text-xs font-medium text-blue-700 outline-none w-[110px] cursor-pointer"
                        title="Start Date"
                      />
                      <span className="text-blue-400 text-xs">→</span>
                      <input
                        type="date"
                        value={customEndDate}
                        onChange={(e) => setCustomEndDate(e.target.value)}
                        min={customStartDate}
                        className="bg-transparent text-xs font-medium text-blue-700 outline-none w-[110px] cursor-pointer"
                        title="End Date (optional, leave empty for single day)"
                        placeholder="Same day"
                      />
                    </div>
                  )}
                  <div className="relative group"><div className="absolute inset-y-0 left-2 flex items-center pointer-events-none"><Briefcase size={14} className="text-slate-400 group-focus-within:text-blue-500" /></div><select value={selectedShift} onChange={(e) => setSelectedShift(e.target.value as any)} disabled={aggregation !== 'none'} className="pl-8 pr-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 shadow-sm focus:ring-2 focus:ring-blue-500/20 outline-none appearance-none hover:border-slate-300 cursor-pointer min-w-[100px] disabled:opacity-50 disabled:bg-slate-50"><option value="all">All Shifts</option>{shifts.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}</select></div>

                  {/* Aggregation Mode & Type - Grouped Together */}
                  <div className="flex items-center gap-1 bg-indigo-50 px-1.5 py-0.5 rounded-lg border border-indigo-100">
                    <div className="relative group">
                      <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                        <Filter size={14} className="text-indigo-400 group-focus-within:text-indigo-600" />
                      </div>
                      <select
                        value={aggregation}
                        onChange={(e) => setAggregation(e.target.value as any)}
                        className="pl-8 pr-2 py-1 bg-transparent text-xs font-bold text-indigo-700 outline-none appearance-none cursor-pointer min-w-[80px]"
                      >
                        <option value="none">Raw</option>
                        <option value="hourly">Hourly</option>
                        <option value="daily">Daily</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </div>

                    {aggregation !== 'none' && (
                      <>
                        <span className="text-indigo-300 text-xs">|</span>
                        <div className="relative group animate-in fade-in slide-in-from-left-2">
                          <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                            <Calculator size={14} className="text-indigo-400 group-focus-within:text-indigo-600" />
                          </div>
                          <select
                            value={aggregationType}
                            onChange={(e) => setAggregationType(e.target.value as AggregationType)}
                            className="pl-8 pr-2 py-1 bg-transparent text-xs font-bold text-indigo-700 outline-none appearance-none cursor-pointer min-w-[100px]"
                          >
                            <option value="average">Average</option>
                            <option value="std_dev">Std Dev</option>
                          </select>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setHighlightEnabled(!highlightEnabled)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all shadow-sm ${highlightEnabled ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-white border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-100'}`}
                    title="Toggle Data Highlight"
                  >
                    <Activity size={14} className={highlightEnabled ? 'text-blue-500' : ''} />
                    <span className="hidden sm:inline">Highlight</span>
                  </button>
                  <button onClick={fetchData} disabled={loading} className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-blue-600 hover:bg-blue-50 hover:border-blue-100 transition-all shadow-sm" title="Refresh"><RefreshCw size={16} className={`${loading ? 'animate-spin' : ''}`} /></button>
                  <button onClick={handleExport} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 hover:shadow-lg hover:shadow-slate-900/20 transition-all shadow-sm"><FileDown size={14} /><span>Export XLSX</span></button>
                </div>
              </div>
            </div>

            {renderReportTable()}
          </>
        )}

        {/* Moisture Report Tab Content */}
        {activeTab === 'moisture' && (
          <MoistureReportTab />
        )}

        {/* QAF Clinker Report Tab Content */}
        {activeTab === 'qafClinker' && (
          <QAFClinkerReportTab />
        )}

        {/* Histogram Report Tab Content */}
        {activeTab === 'histogram' && (
          <HistogramReportTab />
        )}

        {/* Cement Quality Report Tab Content */}
        {activeTab === 'cementQuality' && (
          <CementQualityReportTab userProfile={userProfile} />
        )}

        {/* QISI Dashboard Tab Content */}
        {activeTab === 'qisi' && (
          <QISIDashboard />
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
