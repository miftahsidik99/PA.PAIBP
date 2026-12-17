import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import { motion } from 'motion/react';
import { useStore } from '../store/useStore';
import { Download, Save, BrainCircuit, Lock, Unlock, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { cpData } from '../data/cp';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, AlignmentType, PageOrientation, BorderStyle, VerticalAlign } from 'docx';
import { saveAs } from 'file-saver';
import { eachDayOfInterval, format, getDay, isSameMonth } from 'date-fns';
import { id } from 'date-fns/locale';
import { generateAtpBatchClient } from '../lib/geminiClient';
import { downloadProtaTpExcel, getFaseFromGrade } from '../lib/protaExcel';

export default function Prota() {
  const { 
    user, 
    profile, 
    calendarData, 
    geminiApiKey, 
    schedules: storeSchedules, 
    savedProtas: storeProtas, 
    setSavedProtas: setStoreProtas,
    lockedProtas = {},
    toggleLockProta
  } = useStore();
  const [schedules, setSchedules] = useState<Record<number, any>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<number>(1);
  const [protaData, setProtaData] = useState<any[]>([]);
  const [savedProtas, setSavedProtas] = useState<Record<number, any[]>>({});
  const [paperSize, setPaperSize] = useState<'A4' | 'F4'>('A4');

  useEffect(() => {
    const fetchSchedulesAndProta = async () => {
      if (!user) return;
      
      if (Object.keys(storeSchedules).length > 0) {
        setSchedules(storeSchedules);
      }
      
      if (Object.keys(storeProtas).length > 0) {
        setSavedProtas(storeProtas);
        if (storeProtas[1]) {
          setProtaData(storeProtas[1]);
        }
      }
      
      setLoading(false);
    };
    fetchSchedulesAndProta();
  }, [user]);

  const handleGradeChange = (grade: number) => {
    setSelectedGrade(grade);
    setProtaData(savedProtas[grade] || []);
  };

  const handleGenerate = async () => {
    if (lockedProtas[selectedGrade]) {
      alert(`Program Tahunan Kelas ${selectedGrade} sedang dikunci. Silakan klik tombol 'Buka Kunci' jika ingin membuat ulang.`);
      return;
    }
    const gradeCp = cpData[selectedGrade as keyof typeof cpData];
    if (!gradeCp) return;
    
    if (!schedules[selectedGrade] || !schedules[selectedGrade].day) {
      alert("Silakan atur Jadwal Hari Mengajar terlebih dahulu di menu Jadwal untuk mendapatkan rentang tanggal yang akurat selama setahun.");
      return;
    }

    setGenerating(true);
    try {
      const jpPerWeek = schedules[selectedGrade]?.jp || 4;
      const totalMeetings = getEffectiveDates().length;
      
      const data = await generateAtpBatchClient(
        gradeCp,
        jpPerWeek,
        totalMeetings,
        geminiApiKey
      );
      setProtaData(data);
      return; // Stop here and skip the old logic
    } catch (error: any) {
      console.error(error);
      alert('Terjadi kesalahan: ' + error.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const newData = { ...savedProtas, [selectedGrade]: protaData };
      setStoreProtas(newData);
      setSavedProtas(newData);
      alert('Program Tahunan berhasil disimpan!');
    } catch (error) {
      console.error(error);
      alert('Gagal menyimpan Program Tahunan.');
    }
    setSaving(false);
  };

  const handleToggleLock = () => {
    if (protaData.length === 0) {
      alert("Hasilkan atau simpan Prota terlebih dahulu sebelum mengunci.");
      return;
    }
    if (!lockedProtas[selectedGrade]) {
      const newData = { ...savedProtas, [selectedGrade]: protaData };
      setStoreProtas(newData);
      setSavedProtas(newData);
    }
    toggleLockProta(selectedGrade);
  };

  const handleDownloadTpExcel = async () => {
    if (protaData.length === 0 || !lockedProtas[selectedGrade]) {
      alert(`Pastikan Prota Kelas ${selectedGrade} sudah dihasilkan dan dikunci terlebih dahulu.`);
      return;
    }
    setExportingExcel(true);
    try {
      await downloadProtaTpExcel(
        protaData,
        selectedGrade,
        'Pendidikan Agama Islam dan Budi Pekerti',
        getEffectiveDates()
      );
    } catch (error: any) {
      console.error(error);
      alert(error?.message || 'Gagal mengunduh file Excel TP.');
    } finally {
      setExportingExcel(false);
    }
  };

  const getEffectiveDates = () => {
    if (!schedules[selectedGrade] || !schedules[selectedGrade].day) return [];
    
    const dayMap: Record<string, number> = {
      'Minggu': 0, 'Senin': 1, 'Selasa': 2, 'Rabu': 3, 'Kamis': 4, 'Jumat': 5, 'Sabtu': 6
    };
    
    const dayIndex = dayMap[schedules[selectedGrade].day];
    
    // Default fallback dates if no calendar
    let startDate = new Date('2026-07-13');
    let endDate = new Date('2027-06-25');
    let events: Record<string, {isEffective: boolean}> = {};
    let weeklyDays = 5;

    if (calendarData) {
      const startYear = parseInt(calendarData.academicYear.split('/')[0] || '2026');
      startDate = new Date(startYear, 6, 1);
      endDate = new Date(startYear + 1, 5, 30);
      events = selectedGrade === 6 ? (calendarData.events6 || {}) : (calendarData.events1to5 || {});
      weeklyDays = calendarData.weeklyDays;
    }

    const allDays = eachDayOfInterval({ start: startDate, end: endDate });
    const matchDays = allDays.filter(d => getDay(d) === dayIndex);

    const effective = matchDays.filter(d => {
      const dateStr = format(d, 'yyyy-MM-dd');
      const dIndex = getDay(d);
      
      // Basic weekly off checks
      if (dIndex === 0) return false;
      if (dIndex === 6 && weeklyDays === 5) return false;
      
      // Custom events check
      const ev = events[dateStr];
      if (ev && !ev.isEffective) {
        return false;
      }
      
      return true;
    });

    return effective;
  };

  const generateDoc = async () => {
    const cellBorders = {
      top: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "000000" },
    };

    const headerShading = { fill: "F1F5F9", color: "auto" };

    const colWidths = [4, 12, 22, 22, 22, 6, 12];

    const createHeaderCell = (text: string, widthPct: number) => new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
      shading: headerShading,
      borders: cellBorders,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 120, bottom: 120, left: 100, right: 100 }
    });

    const tableRows = [
      new TableRow({
        tableHeader: true,
        children: [
          createHeaderCell("No", colWidths[0]),
          createHeaderCell("Elemen", colWidths[1]),
          createHeaderCell("Capaian Pembelajaran (CP)", colWidths[2]),
          createHeaderCell("Tujuan Pembelajaran (TP)", colWidths[3]),
          createHeaderCell("Alur Tujuan Pembelajaran (ATP)", colWidths[4]),
          createHeaderCell("Alokasi JP", colWidths[5]),
          createHeaderCell("Rencana Tanggal", colWidths[6]),
        ]
      })
    ];

    const effectiveDates = getEffectiveDates();
    let dateIndex = 0;
    const jpPerWeek = schedules[selectedGrade]?.jp || 4;

    protaData.forEach((item, idx) => {
      const atpCount = Math.max(1, item.atp?.length || 1);
      
      for (let atpIdx = 0; atpIdx < atpCount; atpIdx++) {
        const atpText = item.atp?.[atpIdx] || '-';
        let dateString = 'Belum diatur';
        if (atpText !== '-' && effectiveDates[dateIndex]) {
          const d = effectiveDates[dateIndex];
          const month = d.getMonth(); // 0-11
          const semesterLabel = (month >= 6) ? 'Semester 1 (Ganjil)' : 'Semester 2 (Genap)';
          dateString = format(d, "EEEE, d MMMM yyyy", { locale: id }) + `\n${semesterLabel}`;
          dateIndex++;
        }

        const cells = [];
        
        if (atpIdx === 0) {
          cells.push(new TableCell({
            width: { size: colWidths[0], type: WidthType.PERCENTAGE },
            children: [new Paragraph({ text: (idx + 1).toString(), alignment: AlignmentType.CENTER })],
            rowSpan: atpCount,
            borders: cellBorders,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 100, bottom: 100, left: 100, right: 100 }
          }));
          cells.push(new TableCell({
            width: { size: colWidths[1], type: WidthType.PERCENTAGE },
            children: [new Paragraph({ text: item.elemen || '-' })],
            rowSpan: atpCount,
            borders: cellBorders,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 100, bottom: 100, left: 100, right: 100 }
          }));
          cells.push(new TableCell({
            width: { size: colWidths[2], type: WidthType.PERCENTAGE },
            children: [new Paragraph({ text: item.cp || '-' })],
            rowSpan: atpCount,
            borders: cellBorders,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 100, bottom: 100, left: 100, right: 100 }
          }));
          cells.push(new TableCell({
            width: { size: colWidths[3], type: WidthType.PERCENTAGE },
            children: Array.isArray(item.tp) ? item.tp.map((t: string) => new Paragraph({ text: "• " + t })) : [new Paragraph({ text: "• " + (item.tp || "-") })],
            rowSpan: atpCount,
            borders: cellBorders,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 100, bottom: 100, left: 100, right: 100 }
          }));
        }
        
        cells.push(new TableCell({
          width: { size: colWidths[4], type: WidthType.PERCENTAGE },
          children: [new Paragraph({ text: atpText })],
          borders: cellBorders,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 100, bottom: 100, left: 100, right: 100 }
        }));
        cells.push(new TableCell({
          width: { size: colWidths[5], type: WidthType.PERCENTAGE },
          children: [new Paragraph({ text: `${jpPerWeek} JP`, alignment: AlignmentType.CENTER })],
          borders: cellBorders,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 100, bottom: 100, left: 100, right: 100 }
        }));
        cells.push(new TableCell({
          width: { size: colWidths[6], type: WidthType.PERCENTAGE },
          children: [new Paragraph({ text: dateString })],
          borders: cellBorders,
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 100, bottom: 100, left: 100, right: 100 }
        }));

        tableRows.push(new TableRow({ children: cells }));
      }
    });

    const pageWidth = paperSize === 'F4' ? 18720 : 16838;
    const pageHeight = paperSize === 'F4' ? 12240 : 11906;

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            size: {
              width: pageWidth,
              height: pageHeight,
              orientation: PageOrientation.LANDSCAPE
            },
            margin: {
              top: 1000,
              bottom: 1000,
              left: 1000,
              right: 1000
            }
          }
        },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: `PROGRAM TAHUNAN (PROTA)`, bold: true, size: 26 }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 }
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `${profile?.namaSekolah || 'SD NEGERI'} — KELAS ${selectedGrade}`, bold: true, size: 22 }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 }
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Tahun Pelajaran: ${profile?.tahunPelajaran || '2026/2027'}`, size: 20 }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { after: 300 }
          }),
          new Table({
            rows: tableRows,
            width: { size: 100, type: WidthType.PERCENTAGE }
          })
        ],
      }]
    });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, `Prota_Kelas_${selectedGrade}_${paperSize}.docx`);
  };

  if (loading) return <Layout><div className="p-8">Memuat data...</div></Layout>;

  return (
    <Layout>
      <div className="p-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 mb-2">Program Tahunan (Prota)</h1>
            <p className="text-slate-500 text-sm">Buat Prota otomatis dengan AI berdasarkan referensi CP dan TP.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${paperSize === 'A4' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('F4')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${paperSize === 'F4' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                F4 (Folio)
              </button>
            </div>

            <button 
              onClick={handleGenerate}
              disabled={generating}
              className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2 rounded-2xl font-bold shadow-lg shadow-emerald-200 hover:bg-emerald-700 transition-colors disabled:opacity-50 text-sm"
            >
              <BrainCircuit size={18} />
              {generating ? 'Memproses AI...' : 'Hasilkan Prota'}
            </button>
            <button 
              onClick={handleSave}
              disabled={saving || protaData.length === 0}
              className="flex items-center gap-2 bg-emerald-100 text-emerald-700 px-4 py-2 rounded-2xl font-bold border border-emerald-200 hover:bg-emerald-200 transition-colors disabled:opacity-50 text-sm"
            >
              <Save size={18} />
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button 
              onClick={handleToggleLock}
              disabled={protaData.length === 0}
              className={`flex items-center gap-2 px-4 py-2 rounded-2xl font-bold transition-all disabled:opacity-50 text-sm whitespace-nowrap shrink-0 cursor-pointer ${
                lockedProtas[selectedGrade]
                  ? 'bg-amber-600 text-white hover:bg-amber-700 shadow-md shadow-amber-200'
                  : 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-md shadow-emerald-200'
              }`}
            >
              {lockedProtas[selectedGrade] ? <Lock size={18} /> : <Unlock size={18} />}
              {lockedProtas[selectedGrade] ? 'Prota Terkunci' : 'Kunci Prota'}
            </button>
            <button 
              onClick={generateDoc}
              disabled={protaData.length === 0}
              className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-2xl font-bold shadow-lg shadow-slate-200 hover:bg-slate-900 transition-colors disabled:opacity-50 text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download size={18} />
              Unduh Word ({paperSize})
            </button>
            <button
              type="button"
              onClick={handleDownloadTpExcel}
              disabled={protaData.length === 0 || !lockedProtas[selectedGrade] || exportingExcel}
              title={
                lockedProtas[selectedGrade]
                  ? `Unduh Excel deskripsi TP Kelas ${selectedGrade} (format f_tp_ maks 100 karakter)`
                  : `Kunci Prota Kelas ${selectedGrade} terlebih dahulu untuk mengunduh Excel TP`
              }
              className="flex items-center gap-2 bg-teal-700 text-white px-4 py-2 rounded-2xl font-bold shadow-lg shadow-teal-200 hover:bg-teal-800 transition-colors disabled:opacity-45 disabled:cursor-not-allowed text-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet size={18} />
              {exportingExcel ? 'Menyiapkan Excel...' : 'Unduh Excel TP'}
            </button>
          </div>
        </div>

        {/* Lock Status Banner */}
        {lockedProtas[selectedGrade] && (
          <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs md:text-sm font-semibold">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0" />
              <span>
                Program Tahunan Kelas {selectedGrade} ({getFaseFromGrade(selectedGrade)}) telah <strong>Tersimpan &amp; Terkunci</strong>. Data siap digunakan pada <strong>Jurnal Mengajar Guru</strong> dan ekspor Excel TP e-Rapor.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTpExcel}
                disabled={protaData.length === 0 || exportingExcel}
                className="text-xs bg-teal-700 text-white font-bold px-3.5 py-1.5 rounded-xl hover:bg-teal-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet size={14} />
                {exportingExcel ? 'Memproses...' : `Unduh Excel TP (Kelas ${selectedGrade})`}
              </button>
              <button
                type="button"
                onClick={handleToggleLock}
                className="text-xs bg-white text-emerald-700 font-bold px-3 py-1.5 rounded-xl border border-emerald-300 hover:bg-emerald-100 transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unlock size={14} />
                Buka Kunci
              </button>
            </div>
          </div>
        )}

        <div className="mb-6 flex flex-wrap gap-2">
          {[1,2,3,4,5,6].map(grade => (
            <button
              key={grade}
              onClick={() => handleGradeChange(grade)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${selectedGrade === grade ? 'bg-white/80 shadow-sm border border-emerald-200 text-emerald-700' : 'bg-white/30 text-slate-600 border border-white/40 hover:bg-white/50'}`}
            >
              <span>Kelas {grade}</span>
              {lockedProtas[grade] && <Lock size={13} className="text-amber-600" />}
            </button>
          ))}
        </div>

        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          key={selectedGrade}
          className="bg-white/40 border border-white/60 backdrop-blur-md rounded-3xl shadow-xl shadow-slate-200/50 overflow-hidden p-2"
        >
          {protaData.length > 0 ? (
            <div className="overflow-x-auto max-h-[700px] overflow-y-auto rounded-2xl border border-white/40 bg-white/30">
              <table className="w-full text-left text-sm border-collapse">
                <thead className="sticky top-0 bg-white border-b-2 border-slate-200 z-10 shadow-sm">
                  <tr>
                    <th className="p-4 font-bold text-slate-700 text-center border-r border-slate-200 w-12">No</th>
                    <th className="p-4 font-bold text-slate-700 text-center border-r border-slate-200 w-32">Elemen</th>
                    <th className="p-4 font-bold text-slate-700 text-center border-r border-slate-200 w-64">Capaian Pembelajaran (CP)</th>
                    <th className="p-4 font-bold text-slate-700 text-center border-r border-slate-200 w-64">Tujuan Pembelajaran (TP)</th>
                    <th className="p-4 font-bold text-slate-700 text-center border-r border-slate-200">Alur Tujuan Pembelajaran (ATP)</th>
                    <th className="p-4 font-bold text-slate-700 text-center border-r border-slate-200 w-24">Alokasi JP</th>
                    <th className="p-4 font-bold text-slate-700 text-center w-40">Rencana Tanggal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm bg-white/40">
                  {(() => {
                    const effectiveDates = getEffectiveDates();
                    let dateIndex = 0;
                    const jpPerWeek = schedules[selectedGrade]?.jp || 4;

                    return protaData.map((item, idx) => {
                      const atpCount = Math.max(1, item.atp?.length || 1);
                      return (
                        <React.Fragment key={idx}>
                          {Array.from({ length: atpCount }).map((_, atpIdx) => {
                              const atpText = item.atp?.[atpIdx] || '-';
                            let dateString = 'Belum diatur';
                            let semesterLabel = '';
                            if (atpText !== '-' && effectiveDates[dateIndex]) {
                              const d = effectiveDates[dateIndex];
                              const month = d.getMonth(); // 0-11
                              semesterLabel = (month >= 6) ? 'Smt 1 (Ganjil)' : 'Smt 2 (Genap)';
                              dateString = format(d, "EEEE, d MMM yyyy", { locale: id });
                              dateIndex++;
                            }

                            return (
                              <tr key={`${idx}-${atpIdx}`} className="hover:bg-white/60 transition-colors align-top">
                                {atpIdx === 0 && (
                                  <>
                                    <td className="p-4 font-bold text-slate-500 text-center border-r border-slate-200" rowSpan={atpCount}>{idx + 1}</td>
                                    <td className="p-4 font-bold text-slate-800 border-r border-slate-200" rowSpan={atpCount}>{item.elemen}</td>
                                    <td className="p-4 text-slate-600 font-medium leading-relaxed border-r border-slate-200" rowSpan={atpCount}>{item.cp}</td>
                                    <td className="p-4 text-slate-600 font-medium border-r border-slate-200" rowSpan={atpCount}>
                                      <ul className="list-disc pl-4 space-y-2 marker:text-emerald-500">
                                        {Array.isArray(item.tp) ? item.tp.map((t: string, i: number) => <li key={i}>{t}</li>) : <li>{item.tp || "-"}</li>}
                                      </ul>
                                    </td>
                                  </>
                                )}
                                <td className="p-4 text-slate-700 font-medium border-r border-slate-200">{atpText}</td>
                                <td className="p-4 text-center font-bold text-emerald-700 border-r border-slate-200 whitespace-nowrap">{jpPerWeek} JP</td>
                                <td className="p-4 text-slate-600 font-medium whitespace-nowrap">
                                  <div className="font-semibold text-slate-800">{dateString}</div>
                                  {semesterLabel && <div className="text-xs text-emerald-600 font-bold mt-1">{semesterLabel}</div>}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center flex flex-col items-center">
              <BrainCircuit className="w-12 h-12 mb-4 text-emerald-200" />
              <p className="font-bold text-slate-700">Belum ada Prota untuk Kelas {selectedGrade}.</p>
              <p className="text-sm mt-1 text-slate-500">Klik tombol 'Hasilkan Prota' untuk membuat ATP dengan AI.</p>
            </div>
          )}
        </motion.div>
      </div>
    </Layout>
  );
}
