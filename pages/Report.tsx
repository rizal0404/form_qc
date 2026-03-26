import React, { useState, useEffect, useMemo } from 'react';
import {
  FileDown, RefreshCw, Filter, Calendar,
  ChevronRight, Factory, Calculator, Table as TableIcon, Briefcase, ArrowUpDown,
  Activity, Layers, Droplets, Package, LogOut, User
} from 'lucide-react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { api } from '../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, TimeSettings, Shift, UserProfile, QualityTarget } from '../types';
import { getAggregationKey } from '../services/timeUtils';
import { MoistureReportTab } from '../components/reports/MoistureReportTab';
import { QAFClinkerReportTab } from '../components/reports/QAFClinkerReportTab';
import { HistogramReportTab } from '../components/reports/HistogramReportTab';

import { CementQualityReportTab } from '../components/reports/CementQualityReportTab';
import { QISIDashboard } from '../components/reports/QISIDashboard';
import { LabComparisonReportTab } from '../components/reports/LabComparisonReportTab';
import { ExecutiveSummaryReportTab } from '../components/reports/ExecutiveSummaryReportTab';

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
type ReportTab = 'tabular' | 'moisture' | 'qafClinker' | 'histogram' | 'cementQuality' | 'qisi' | 'labComparison' | 'executive';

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
        data = raw.map(r => ({ ...r, _timeLabel: new Date(r.scheduled_time).toLocaleString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' }) }));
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
        .map(r => r.values?.[param.code] ?? r.production_values?.[param.code])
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
  }, [finalData, activeParameters]);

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
        .map(r => r.values?.[param.code] ?? r.production_values?.[param.code])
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
  }, [finalData, activeParameters, qualityTargets]);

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
        .map(r => r.values?.[param.code] ?? r.production_values?.[param.code])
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
  }, [finalData, activeParameters, clinkerExportTargets, isCurrentSampleClinker]);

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
          const val = row.values?.[p.code] ?? row.production_values?.[p.code];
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
        labelCell.font = { ...headerFont, italic: true };
        labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        labelCell.font = { ...headerFont, color: { argb: 'FFFFFFFF' } };

        // Empty Status cell
        const statusCell = row.getCell(2);
        statusCell.value = '';
        statusCell.border = borderStyle;
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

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
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
          cell.font = { color: { argb: 'FFFFFFFF' }, name: 'Calibri', size: 11 };
        });

        // Empty Notes cell
        const notesCell = row.getCell(headers.length);
        notesCell.value = '';
        notesCell.border = borderStyle;
        notesCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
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

  // Helper to determine highlight color based on value, target, and computed standard deviation
  const getHighlightClass = (val: number | null | undefined, paramId: string, paramCode: string) => {
    if (!highlightEnabled || typeof val !== 'number') return '';
    const target = qualityTargets.find(t => t.parameter_id === paramId);
    if (!target || (target.min_value === null && target.max_value === null)) return '';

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
      return 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 font-bold'; // hijau muda
    }

    const std = statistics[paramCode]?.std || 0;

    if (std > 0) {
      if (diff > 2 * std) {
        return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 font-bold'; // merah muda (paling jauh)
      } else if (diff > 1 * std) {
        return 'bg-yellow-200 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 font-bold'; // kuning muda (sedang)
      }
    }
    
    // Out of target, tapi selisih <= 1 std atau std belum ada
    return 'bg-yellow-50 text-yellow-600 dark:bg-yellow-900/20 dark:text-yellow-400 font-semibold';
  };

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

            <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden flex flex-col relative">
              {loading && (<div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-30 flex items-center justify-center"><div className="flex flex-col items-center gap-3"><RefreshCw size={32} className="text-blue-500 animate-spin" /><span className="text-sm font-medium text-slate-500">Loading Analysis Data...</span></div></div>)}

              <div className="overflow-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 sticky top-0 z-30 shadow-sm"><tr><th onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')} className="sticky left-0 z-40 px-2 py-2 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-b border-r border-slate-200 cursor-pointer hover:bg-slate-100 transition-colors group flex items-center gap-1">Time <ArrowUpDown size={12} className={`transition-opacity ${sortOrder === 'desc' ? 'opacity-100 text-blue-500' : 'opacity-40 group-hover:opacity-70'}`} /></th>{visibleParameters.map(p => (<th key={p.id} className="px-2 py-2 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 text-right border-b border-slate-100">{p.name} <span className="text-[9px] text-slate-400">({p.unit})</span></th>))}<th className="px-2 py-2 text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-b border-slate-100">Notes</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {finalData.length > 0 ? finalData.map((row, idx) => (
                      <tr key={idx} className="hover:bg-blue-50/30 transition-colors group">
                        <td className="sticky left-0 z-20 px-2 py-1 text-xs font-medium text-slate-700 whitespace-nowrap border-r border-slate-200 bg-white group-hover:bg-blue-50 transition-colors">{row._timeLabel}</td>
                        {visibleParameters.map(p => {
                          // Use std_values when aggregationType is std_dev and aggregation is not 'none'
                          let val;
                          if (aggregation !== 'none' && aggregationType === 'std_dev' && row.std_values) {
                            val = row.std_values[p.code];
                          } else {
                            val = row.values?.[p.code] ?? row.production_values?.[p.code];
                          }
                          const highlightClass = getHighlightClass(val, p.id, p.code);
                          return (
                            <td key={p.id} className={`px-2 py-1 text-xs font-mono text-right border-r border-slate-100 transition-colors ${highlightClass ? highlightClass : 'text-slate-600 group-hover:text-slate-900'}`}>
                              {typeof val === 'number' ? val.toFixed(2) : <span className="text-slate-300">-</span>}
                            </td>
                          );
                        })}
                        <td className="px-2 py-1 text-xs text-slate-500 max-w-xs truncate">{row.notes}</td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={visibleParameters.length + 3} className="p-12 text-center">
                          <div className="flex flex-col items-center gap-2 text-slate-400">
                            <TableIcon size={48} className="opacity-20" />
                            <p>No records found for this period.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {finalData.length > 0 && (
                    <tfoot className="bg-slate-900 border-t-2 border-slate-700 z-10 relative">
                      <tr><td className="sticky left-0 z-30 px-2 py-2 text-xs font-bold uppercase tracking-widest text-blue-400 bg-slate-900 border-b border-slate-800 flex items-center gap-2 border-r border-slate-700"><Calculator size={14} /> Statistical Summary</td>{visibleParameters.map(p => (<td key={p.id} className="bg-slate-900 border-b border-slate-800"></td>))}<td className="bg-slate-900 border-b border-slate-800"></td></tr>
                      {statRows.map(row => (
                        <tr key={row.key}>
                          <td className="sticky left-0 z-20 px-2 py-1 text-xs font-bold text-slate-400 bg-slate-900 border-b border-slate-800/50 border-r border-slate-700">{row.label}</td>
                          {visibleParameters.map(p => {
                            // For QAF Clinker Export, use qafClinkerExportStats
                            // For QAF Standard, use qafStats
                            // For other stats, use statistics
                            let val: number | null | undefined;
                            if (row.key === 'qaf_clinker') {
                              val = qafClinkerExportStats[p.code];
                            } else if (row.key === 'qaf') {
                              val = qafStats[p.code];
                            } else {
                              val = statistics[p.code] ? statistics[p.code][row.key as keyof typeof statistics[typeof p.code]] : null;
                            }
                            return (
                              <td key={p.id} className={`px-2 py-1 text-xs font-mono text-right bg-slate-900 border-b border-slate-800/50 border-r border-slate-800 ${row.color}`}>
                                {val !== null && val !== undefined ? val : '-'}
                              </td>
                            );
                          })}
                          <td className="bg-slate-900 border-b border-slate-800/50"></td>
                        </tr>))}
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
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

      </div>
    </main>
  );
};
