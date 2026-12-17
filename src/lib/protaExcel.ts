import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

export interface ProtaExcelRow {
  no: number;
  tingkat: number;
  fase: 'A' | 'B' | 'C';
  semester: 1 | 2;
  deskripsiTp: string;
}

export function getFaseCodeFromGrade(grade: number): 'A' | 'B' | 'C' {
  if (grade === 1 || grade === 2) return 'A';
  if (grade === 3 || grade === 4) return 'B';
  return 'C';
}

export function getFaseFromGrade(grade: number): string {
  return `Fase ${getFaseCodeFromGrade(grade)}`;
}

function capitalizeFirst(str: string): string {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Ensures each single TP bullet item is max 100 characters while preserving
 * its pedagogical essence (action verb + core material).
 */
export function condenseTpToMax100(rawTp: string): string {
  let text = (rawTp || '')
    .replace(/^[\s•\-–—*]+/, '')
    .replace(/^\d+[.)]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';
  if (text.length <= 100) return text;

  // 1. Strip common curriculum lead-in boilerplate
  text = text
    .replace(
      /^(?:melalui\s+[^,]+,\s*)?(?:peserta\s+didik|siswa|murid)\s+(?:diharapkan\s+)?(?:mampu|dapat|bisa)\s+/i,
      ''
    )
    .trim();
  text = capitalizeFirst(text);
  if (text.length <= 100) return text;

  // 2. Remove parenthetical details if still > 100
  text = text.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (text.length <= 100) return text;

  // 3. Remove verbose closing phrases while keeping core competence & topic
  const redundantPhrases: RegExp[] = [
    /,?\s+dalam\s+kehidupan\s+sehari-hari\b/gi,
    /,?\s+di\s+lingkungan\s+(?:keluarga|sekolah|masyarakat)(?:\s+sekitar)?\b/gi,
    /,?\s+secara\s+(?:baik\s+dan\s+benar|tepat\s+dan\s+mandiri|mandiri\s+dan\s+bertanggung\s+jawab|benar\s+sesuai\s+syariat\s+islam|tertib\s+dan\s+benar|baik|tepat|benar|mandiri|sederhana|ringkas|berurutan)\b/gi,
    /,?\s+sesuai\s+(?:dengan\s+)?(?:ketentuan\s+)?(?:syariat\s+islam|tuntunan\s+al-qur['’]?an|kaidah\s+tajwid|ketentuan\s+hukum\s+islam)\b/gi,
    /,?\s+dengan\s+(?:baik\s+dan\s+benar|penuh\s+keyakinan|penuh\s+kesadaran|tepat|benar|tertib)\b/gi,
    /,?\s+beserta\s+(?:hikmah(?:nya)?|makna(?:nya)?|contoh(?:nya)?|jumlah(?:nya)?)\b/gi,
  ];

  for (const pattern of redundantPhrases) {
    if (text.length <= 100) break;
    text = text.replace(pattern, '').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim();
  }
  if (text.length <= 100) {
    return text.endsWith('.') ? text : text.length < 100 ? `${text}.` : text;
  }

  // 4. Trim filler qualifiers
  const fillerWords: RegExp[] = [
    /\b(?:ketentuan|beberapa|berbagai|tentang|mengenai|yang\s+menyertainya)\s+/gi,
    /\bserta\b/gi,
  ];
  for (const pattern of fillerWords) {
    if (text.length <= 100) break;
    text = text
      .replace(pattern, (m) => (m.toLowerCase() === 'serta' ? 'dan' : ''))
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (text.length <= 100) return text;

  // 5. Compact ' dan ' -> ' & ' only if needed to fit <= 100
  if (text.length > 100) {
    text = text.replace(/\s+dan\s+/gi, ' & ').replace(/\s+/g, ' ').trim();
  }
  if (text.length <= 100) return text;

  // 6. Clean word-boundary truncation strictly <= 100 chars (including trailing '.')
  let cut = text.slice(0, 99);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > 45) {
    cut = cut.slice(0, lastSpace);
  }
  cut = cut
    .replace(/[\s,;:\-&]+$/, '')
    .replace(/\s+(?:dan|atau|serta|yang|dengan|di|ke|dari|pada|untuk|dalam)$/i, '')
    .trim();

  if (!cut.endsWith('.')) {
    cut = cut.length <= 99 ? `${cut}.` : cut.slice(0, 100);
  }
  return cut.slice(0, 100);
}

/**
 * Extracts individual TP bullet items from Prota rows (1 TP bullet = 1 Excel row),
 * mapping Tingkat, Fase (A/B/C), and Semester (1 or 2) from Prota schedule dates.
 */
export function extractTpRowsForExcel(
  protaData: any[],
  grade: number,
  effectiveDates: Date[] = []
): ProtaExcelRow[] {
  const fase = getFaseCodeFromGrade(grade);
  const seen = new Set<string>();
  const collected: { tp: string; semester: 1 | 2 | null }[] = [];

  let dateIndex = 0;

  (protaData || []).forEach((item) => {
    const atpCount = Math.max(1, Array.isArray(item?.atp) ? item.atp.length : 1);
    const atpSemesters: (1 | 2)[] = [];

    for (let i = 0; i < atpCount; i++) {
      const atpText = Array.isArray(item?.atp) ? item.atp[i] : '-';
      if (atpText && atpText !== '-' && effectiveDates[dateIndex]) {
        const month = effectiveDates[dateIndex].getMonth(); // 0-11 (6-11 Jul-Dec = Sem 1, 0-5 Jan-Jun = Sem 2)
        atpSemesters.push(month >= 6 ? 1 : 2);
        dateIndex++;
      }
    }

    const rawList: string[] = Array.isArray(item?.tp)
      ? item.tp
      : typeof item?.tp === 'string'
      ? item.tp.split(/\r?\n|•/)
      : [];

    const validTps: string[] = [];
    rawList.forEach((raw) => {
      const condensed = condenseTpToMax100(String(raw || ''));
      if (!condensed || condensed === '-') return;
      const dedupeKey = condensed.toLowerCase();
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      validTps.push(condensed);
    });

    validTps.forEach((tpText, tIdx) => {
      let sem: 1 | 2 | null = null;
      if (atpSemesters.length > 0) {
        const mappedIdx = Math.min(
          atpSemesters.length - 1,
          Math.floor((tIdx / Math.max(1, validTps.length)) * atpSemesters.length)
        );
        sem = atpSemesters[mappedIdx];
      }
      collected.push({ tp: tpText, semester: sem });
    });
  });

  // Fallback semester split if Prota has no effectiveDates configured yet
  const total = collected.length;
  return collected.map((entry, idx) => ({
    no: idx + 1,
    tingkat: grade,
    fase,
    semester: entry.semester ?? (idx < Math.ceil(total / 2) ? 1 : 2),
    deskripsiTp: entry.tp,
  }));
}

/**
 * Generates and downloads a formatted Microsoft Excel Worksheet (.xlsx)
 * matching the official e-Rapor SD import TP template layout:
 * Row 1: FORMAT IMPORT TP <MATA PELAJARAN> , JENJANG SD
 * Row 2: Hidden spacer row (mirrors official template row numbering 1 -> 3)
 * Row 3: NO | TINGKAT | FASE | SEMESTER | TUJUAN PEMBELAJARAN (Maximal 100 Karakter)
 * Row 4+: Data rows
 */
export async function downloadProtaTpExcel(
  protaData: any[],
  grade: number,
  mataPelajaran = 'Pendidikan Agama Islam dan Budi Pekerti',
  effectiveDates: Date[] = []
): Promise<number> {
  const rows = extractTpRowsForExcel(protaData, grade, effectiveDates);
  if (rows.length === 0) {
    throw new Error(`Tidak ditemukan butir Tujuan Pembelajaran (TP) pada Prota Kelas ${grade}.`);
  }

  const safeMapel = mataPelajaran.trim() || 'Pendidikan Agama Islam dan Budi Pekerti';
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PAIBP SD Assistant';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`TP Kelas ${grade}`, {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  // Set Column Widths & Keys (Columns A - E)
  sheet.columns = [
    { key: 'no', width: 6 },
    { key: 'tingkat', width: 11 },
    { key: 'fase', width: 10 },
    { key: 'semester', width: 13 },
    { key: 'deskripsiTp', width: 100 },
  ];

  // Row 1: Title Banner (merged across A1:E1, bold left-aligned)
  const titleRow = sheet.getRow(1);
  titleRow.height = 24;
  titleRow.getCell(1).value = `FORMAT IMPORT TP  ${safeMapel.toUpperCase()} , JENJANG SD`;
  sheet.mergeCells('A1:E1');
  titleRow.getCell(1).font = {
    name: 'Calibri',
    size: 13,
    bold: true,
    color: { argb: 'FF000000' },
  };
  titleRow.getCell(1).alignment = {
    vertical: 'middle',
    horizontal: 'left',
  };

  // Row 2: Hidden spacer row so Header sits cleanly on Row 3 as in the template
  const spacerRow = sheet.getRow(2);
  spacerRow.hidden = true;

  // Row 3: Blue Header Row (#4F81BD) with white bold centered text & black thin borders
  const headerRow = sheet.getRow(3);
  headerRow.height = 36;
  const headers = [
    'NO',
    'TINGKAT',
    'FASE',
    'SEMESTER',
    'TUJUAN PEMBELAJARAN (Maximal 100 Karakter)',
  ];

  const cellBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } },
  };

  headers.forEach((text, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = text;
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF4F81BD' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = cellBorder;
  });

  // Row 4+: Data Rows
  rows.forEach((r, idx) => {
    const excelRow = sheet.getRow(4 + idx);
    excelRow.height = 24;
    excelRow.getCell(1).value = r.no;
    excelRow.getCell(2).value = r.tingkat;
    excelRow.getCell(3).value = r.fase;
    excelRow.getCell(4).value = r.semester;
    excelRow.getCell(5).value = r.deskripsiTp;

    for (let colNumber = 1; colNumber <= 5; colNumber++) {
      const cell = excelRow.getCell(colNumber);
      cell.font = {
        name: 'Calibri',
        size: 11,
        color: { argb: 'FF000000' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFFFFF' },
      };
      cell.border = cellBorder;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber <= 4 ? 'center' : 'left',
        wrapText: colNumber === 5,
      };
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  saveAs(blob, `f_tp_${safeMapel}_Kelas_${grade}.xlsx`);
  return rows.length;
}
