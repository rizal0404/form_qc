import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('PSD Analysis UI exposes guarded navigation, upload review, filters, grouped table, detail, export, and accessible states', async () => {
  const [page, importDialog, rejectEditor, table, detail, picker, states, uiModel, router, navigation, modal, dataEntry, dataEntryPage, dashboard] = await Promise.all([
    read('../../pages/PsdAnalysisPage.tsx'),
    read('../../components/psdAnalysis/PsdImportDialog.tsx'),
    read('../../components/psdAnalysis/PsdRejectEditor.tsx'),
    read('../../components/psdAnalysis/PsdReportTable.tsx'),
    read('../../components/psdAnalysis/PsdDetailDrawer.tsx'),
    read('../../components/psdAnalysis/PsdColumnPicker.tsx'),
    read('../../components/psdAnalysis/PsdStatePanel.tsx'),
    read('../../services/domain/psdCementAnalysis/uiModel.ts'),
    read('../../router.tsx'),
    read('../../config/navigationConfig.ts'),
    read('../../components/configuration/PermissionConfigModal.tsx'),
    read('../../components/dashboard/PsdDataEntry.tsx'),
    read('../../pages/PsdDataEntryPage.tsx'),
    read('../../pages/Dashboard.tsx'),
  ]);

  assert.match(router, /path: '\/analysis\/psd-analysis'/);
  assert.match(router, /canAccessAnalysis\('psd_analysis'\)/);
  assert.match(navigation, /label: 'PSD Analysis'/);
  assert.match(navigation, /permission: \{ analysis: 'psd_analysis' \}/);
  assert.match(modal, /psd_analysis: existing\.psd_analysis \?\? false/);

  for (const fragment of [
    'Upload workbook',
    'Filter plant PSD',
    'Filter produk semen PSD',
    'Validation issue',
    'Nama sampel sumber',
    'Export sesuai filter',
    'buildPsdExportRows',
    'Partial source:',
    'Data terakhir',
    'Halaman {page}',
  ]) {
    assert.ok(page.includes(fragment), `missing PSD page contract fragment: ${fragment}`);
  }

  for (const fragment of [
    'Sumber .xlsx / .csv / .tsv',
    'Parse & dry-run',
    'Review per sheet',
    'Perbaiki',
    'manualCorrections',
    'runDryRun(nextCorrections)',
    'persetujuan supersede eksplisit',
    'Saya telah memeriksa periode, mapping, correction warning, jumlah per sheet, dan provenance dry-run terbaru.',
    'Commit import',
    'idempotent no-op',
  ]) {
    assert.ok(importDialog.includes(fragment), `missing PSD import contract fragment: ${fragment}`);
  }

  assert.match(router, /path: '\/input\/psd'/);
  assert.match(router, /role !== 'admin' && role !== 'manager'/);
  assert.match(navigation, /label: 'PSD Data Entry'/);
  assert.match(navigation, /permission: \{ roles: \['admin', 'manager'\] \}/);
  assert.match(dashboard, /path\.includes\('\/input\/psd'\)/);
  assert.match(dataEntryPage, /permissions\.hasAnyRole\(\['admin', 'manager'\]\)/);
  assert.match(dataEntryPage, /useQueryMetadata/);
  for (const fragment of [
    'Paste dari Excel atau muat CSV/XLSX',
    'onPaste={handlePaste}',
    'readPsdTabularSource',
    'buildPsdTabularCsv',
    'Review & dry-run',
    'PsdImportDialog',
    'all-or-nothing',
  ]) {
    assert.ok(dataEntry.includes(fragment), `missing PSD data-entry contract fragment: ${fragment}`);
  }

  for (const fragment of [
    'Workbook asli tidak diubah',
    'Penyebab REJECT',
    'Alasan koreksi',
    'Simpan & ulang dry-run',
    'Hapus koreksi baris',
    'PSD_PARAMETER_CATALOG',
  ]) {
    assert.ok(rejectEditor.includes(fragment), `missing PSD reject editor contract fragment: ${fragment}`);
  }

  for (const fragment of [
    'Plant / produk',
    'Sampel sumber',
    'sticky left-0',
    'sticky left-[112px]',
    'sticky left-[302px]',
    'aria-label={`Buka detail PSD',
    'aria-expanded={isSelected}',
    'focus:ring-2 focus:ring-blue-500',
  ]) {
    assert.ok(table.includes(fragment), `missing PSD table contract fragment: ${fragment}`);
  }

  for (const fragment of [
    'Detail PSD & provenance',
    'Mapping produk semen',
    'Provenance workbook',
    'Validation issues',
    'Kurva kumulatif distribusi ukuran partikel',
    "type: 'log'",
    'Kumulatif Q₃',
    'buildPsdCumulativeDistribution',
    "{ label: 'd10'",
    "{ label: 'd50'",
    "{ label: 'd90'",
    'Seluruh parameter',
    'QA/QC authority:',
    'lab_results',
    'tanggal sampel dan nama produk semen',
    'aria-modal="true"',
  ]) {
    assert.ok(detail.includes(fragment), `missing PSD detail contract fragment: ${fragment}`);
  }

  for (const fragment of [
    'Custom',
    'unit menunggu spesifikasi',
    'aria-haspopup="dialog"',
  ]) {
    assert.ok(picker.includes(fragment), `missing PSD picker contract fragment: ${fragment}`);
  }
  for (const fragment of ['Ringkas', 'Quality Link', 'Full Distribution']) {
    assert.ok(uiModel.includes(fragment), `missing PSD preset contract fragment: ${fragment}`);
  }
  assert.match(uiModel, /Konteks QA \(lab_results\)/);

  for (const fragment of [
    'PERMISSION_DENIED',
    'SESSION_EXPIRED',
    'CONFIG_MISSING',
    'NO_PRODUCT_DATA',
    'aria-live=',
  ]) {
    assert.ok(states.includes(fragment), `missing PSD state contract fragment: ${fragment}`);
  }
});
