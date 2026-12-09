"""Generate the sample PKKS documents shipped in public/sample/.

Run: python3 scripts/make-samples.py
Requires: reportlab, pillow
"""
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph,
                               Spacer, Table, TableStyle, PageBreak, KeepTogether)
from reportlab.lib.enums import TA_LEFT, TA_JUSTIFY
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sample')
os.makedirs(OUT, exist_ok=True)

TEAL = colors.HexColor('#0f766e')
TEAL_LIGHT = colors.HexColor('#e6f5f2')
INK = colors.HexColor('#10201d')
MUTED = colors.HexColor('#5b6b67')
AMBER = colors.HexColor('#f59e0b')

def styles():
    return {
        'h1': ParagraphStyle('h1', fontName='Helvetica-Bold', fontSize=20, leading=25, textColor=INK, spaceAfter=4),
        'h2': ParagraphStyle('h2', fontName='Helvetica-Bold', fontSize=13, leading=17, textColor=TEAL, spaceBefore=12, spaceAfter=6),
        'h3': ParagraphStyle('h3', fontName='Helvetica-Bold', fontSize=11, leading=15, textColor=INK, spaceBefore=8, spaceAfter=4),
        'body': ParagraphStyle('body', fontName='Helvetica', fontSize=10, leading=15.5, textColor=INK, alignment=TA_JUSTIFY, spaceAfter=7),
        'small': ParagraphStyle('small', fontName='Helvetica', fontSize=8.5, leading=12, textColor=MUTED, alignment=TA_LEFT),
        'eyebrow': ParagraphStyle('eyebrow', fontName='Helvetica-Bold', fontSize=8, leading=10, textColor=AMBER, spaceAfter=6),
        'cell': ParagraphStyle('cell', fontName='Helvetica', fontSize=8.6, leading=12, textColor=INK),
        'cellb': ParagraphStyle('cellb', fontName='Helvetica-Bold', fontSize=8.6, leading=12, textColor=INK),
    }

class Doc(BaseDocTemplate):
    def __init__(self, path, title, subtitle, **kw):
        super().__init__(path, pagesize=A4, leftMargin=20*mm, rightMargin=18*mm,
                         topMargin=26*mm, bottomMargin=20*mm, title=title,
                         author='SD Negeri Klumprit 04 Nusawungu', subject=subtitle, **kw)
        self.doc_title = title
        self.doc_subtitle = subtitle
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id='body')
        self.addPageTemplates([PageTemplate(id='main', frames=[frame], onPage=self.decorate)])

    def decorate(self, canvas, doc):
        w, h = A4
        canvas.saveState()
        canvas.setFillColor(TEAL)
        canvas.rect(0, h - 14*mm, w, 14*mm, stroke=0, fill=1)
        canvas.setFillColor(colors.white)
        canvas.setFont('Helvetica-Bold', 8.5)
        canvas.drawString(20*mm, h - 9*mm, 'ADM PKKS  •  ARSIP DIGITAL KEPALA SEKOLAH')
        canvas.setFont('Helvetica', 8.5)
        canvas.drawRightString(w - 18*mm, h - 9*mm, 'SD NEGERI KLUMPRIT 04')
        canvas.setStrokeColor(colors.HexColor('#dfe9e6'))
        canvas.setLineWidth(0.6)
        canvas.line(20*mm, 16*mm, w - 18*mm, 16*mm)
        canvas.setFillColor(MUTED)
        canvas.setFont('Helvetica', 8)
        canvas.drawString(20*mm, 11*mm, self.doc_subtitle)
        canvas.drawRightString(w - 18*mm, 11*mm, f'Halaman {doc.page}')
        canvas.restoreState()

def table(data, widths, header=True):
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    cmds = [
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), 6),
        ('RIGHTPADDING', (0, 0), (-1, -1), 6),
        ('TOPPADDING', (0, 0), (-1, -1), 5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('LINEBELOW', (0, 0), (-1, -1), 0.4, colors.HexColor('#dfe9e6')),
        ('BOX', (0, 0), (-1, -1), 0.6, colors.HexColor('#cfded9')),
    ]
    if header:
        cmds += [('BACKGROUND', (0, 0), (-1, 0), TEAL_LIGHT), ('LINEBELOW', (0, 0), (-1, 0), 0.8, TEAL)]
    t.setStyle(TableStyle(cmds))
    return t

S = styles()

def callout(text, color=TEAL_LIGHT, bar=TEAL):
    t = Table([[Paragraph(text, S['small'])]], colWidths=[168*mm])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), color),
        ('LINEBEFORE', (0, 0), (0, -1), 2.5, bar),
        ('LEFTPADDING', (0, 0), (-1, -1), 10),
        ('RIGHTPADDING', (0, 0), (-1, -1), 10),
        ('TOPPADDING', (0, 0), (-1, -1), 8),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
    ]))
    return t

# ---------------------------------------------------------------- 1. SKP
def skp():
    path = os.path.join(OUT, 'skp-2026-rencana-hasil-kerja.pdf')
    d = Doc(path, 'SKP 2026', 'Sasaran Kinerja Pegawai • Periode Januari–Desember 2026')
    s = []
    s += [Paragraph('DOKUMEN PERENCANAAN KINERJA', S['eyebrow']),
          Paragraph('Sasaran Kinerja Pegawai (SKP) Kepala Sekolah Tahun 2026', S['h1']),
          Paragraph('SD Negeri Klumprit 04 • NPSN 20301194 • Kec. Nusawungu, Kabupaten Cilacap, Jawa Tengah', S['small']),
          Spacer(1, 10)]
    s += [Paragraph('A. Identitas Pegawai', S['h2'])]
    s += [table([
        [Paragraph('Nama', S['cellb']), Paragraph('Drs. Bambang Prasetyo, M.Pd.', S['cell'])],
        [Paragraph('NIP', S['cellb']), Paragraph('19680412 199403 1 004', S['cell'])],
        [Paragraph('Jabatan', S['cellb']), Paragraph('Kepala Sekolah / Guru Madya', S['cell'])],
        [Paragraph('Unit Kerja', S['cellb']), Paragraph('SD Negeri Klumprit 04', S['cell'])],
        [Paragraph('Pejabat Penilai', S['cellb']), Paragraph('Dra. Sri Wahyuni, M.Pd. (Pengawas Sekolah)', S['cell'])],
    ], [45*mm, 123*mm], header=False)]
    s += [Spacer(1, 8), Paragraph('B. Rencana Hasil Kerja (RHK)', S['h2'])]
    s += [Paragraph(
        'Rencana Hasil Kerja disusun bersama Pengawas Sekolah melalui dialog kinerja. Setiap RHK memuat indikator '
        'kuantitatif dan target yang terukur agar penilaian kinerja dapat dilakukan secara objektif dan transparan.', S['body'])]
    s += [table([
        [Paragraph('No', S['cellb']), Paragraph('Rencana Hasil Kerja', S['cellb']),
         Paragraph('Indikator Kinerja Individu', S['cellb']), Paragraph('Target', S['cellb'])],
        [Paragraph('1', S['cell']), Paragraph('Peningkatan kualitas pembelajaran melalui supervisi akademik', S['cell']),
         Paragraph('Jumlah guru yang disupervisi dan ditindaklanjuti', S['cell']), Paragraph('100% guru', S['cell'])],
        [Paragraph('2', S['cell']), Paragraph('Penguatan literasi dan numerasi peserta didik', S['cell']),
         Paragraph('Kenaikan skor rapor pendidikan literasi', S['cell']), Paragraph('+8 poin', S['cell'])],
        [Paragraph('3', S['cell']), Paragraph('Implementasi kurikulum satuan pendidikan', S['cell']),
         Paragraph('Dokumen KSP yang disahkan dan digunakan', S['cell']), Paragraph('1 dokumen', S['cell'])],
        [Paragraph('4', S['cell']), Paragraph('Pengelolaan sarana prasarana berbasis data', S['cell']),
         Paragraph('Persentase aset terdata dalam aplikasi', S['cell']), Paragraph('95%', S['cell'])],
        [Paragraph('5', S['cell']), Paragraph('Pengembangan kompetensi berkelanjutan', S['cell']),
         Paragraph('Poin pengembangan kompetensi terverifikasi', S['cell']), Paragraph('96 poin', S['cell'])],
    ], [10*mm, 68*mm, 62*mm, 28*mm])]
    s += [Spacer(1, 8), Paragraph('C. Perilaku Kerja', S['h2'])]
    s += [Paragraph(
        'Fokus perilaku kerja yang disepakati adalah <b>Kolaboratif</b>, dengan ekspektasi khusus: membuka ruang '
        'diskusi lintas mapel setiap dua minggu dan mendampingi guru baru dalam perencanaan pembelajaran.', S['body'])]
    s += [callout('Catatan: pilihan satu fokus perilaku kerja disesuaikan dengan prioritas satuan pendidikan pada '
                  'periode berjalan. Perubahan fokus dapat dilakukan melalui kesepakatan Tim Kinerja.')]
    s += [PageBreak()]
    s += [Paragraph('D. Rencana Tindak Lanjut', S['h2'])]
    s += [Paragraph(
        'Setiap rencana hasil kerja dipantau setiap bulan melalui dokumen akuntabilitas yang sudah tersedia di '
        'satuan pendidikan. Tidak ada dokumen tambahan yang dibuat khusus untuk penilaian; bukti yang digunakan '
        'adalah dokumen yang memang dihasilkan dalam pelaksanaan tugas sehari-hari.', S['body'])]
    for judul, isi in [
        ('Supervisi Akademik', 'Jadwal supervisi, instrumen observasi, dan catatan umpan balik guru.'),
        ('Literasi & Numerasi', 'Program 15 menit membaca, pojok baca kelas, dan asesmen diagnostik awal semester.'),
        ('Kurikulum Satuan Pendidikan', 'Dokumen KSP beserta lampiran pembelajaran dan kalender akademik.'),
        ('Sarana Prasarana', 'Kartu inventaris ruangan, berita acara pemeriksaan, dan rencana pemeliharaan.'),
    ]:
        s += [Paragraph(judul, S['h3']), Paragraph(isi, S['body'])]
    s += [Spacer(1, 6), Paragraph('E. Pengesahan', S['h2'])]
    s += [table([
        [Paragraph('Kepala Sekolah', S['cellb']), Paragraph('Pejabat Penilai Kinerja', S['cellb'])],
        [Paragraph('Drs. Bambang Prasetyo, M.Pd.<br/>NIP 19680412 199403 1 004', S['cell']),
         Paragraph('Dra. Sri Wahyuni, M.Pd.<br/>NIP 19710505 199603 2 008', S['cell'])],
    ], [84*mm, 84*mm])]
    s += [Spacer(1, 10), callout('Dokumen ini disimpan pada arsip digital ADM PKKS dan dapat diakses kembali melalui '
                                 'pemindaian kode QR pada halaman detail dokumen.', TEAL_LIGHT, AMBER)]
    d.build(s)

# ------------------------------------------------- 2. Observasi & rubrik
def observasi():
    path = os.path.join(OUT, 'panduan-observasi-kelas-dan-rubrik.pdf')
    d = Doc(path, 'Panduan Observasi', 'Praktik Kinerja • Observasi Kelas dan Rubrik Penilaian')
    s = []
    s += [Paragraph('DOKUMEN PRAKTIK KINERJA', S['eyebrow']),
          Paragraph('Panduan Observasi Kelas dan Rubrik Penilaian Praktik Kinerja', S['h1']),
          Paragraph('Delapan sub indikator praktik kinerja • Semester 1 Tahun 2026', S['small']),
          Spacer(1, 10)]
    s += [Paragraph('1. Tujuan', S['h2']), Paragraph(
        'Panduan ini membantu kepala sekolah dan guru menyepakati satu sub indikator praktik kinerja yang akan '
        'ditingkatkan, melaksanakan observasi pembelajaran, serta menindaklanjuti hasil observasi secara '
        'berkelanjutan. Observasi bukan penilaian personal, melainkan percakapan profesional untuk perbaikan '
        'praktik pembelajaran.', S['body'])]
    s += [Paragraph('2. Delapan Sub Indikator Praktik Kinerja', S['h2'])]
    items = [
        'Keteraturan suasana kelas',
        'Penerapan disiplin positif',
        'Umpan balik konstruktif',
        'Perhatian dan kepedulian kepada peserta didik',
        'Ekspektasi pada peserta didik',
        'Aktivitas interaktif',
        'Instruksi yang adaptif',
        'Instruksi pembelajaran',
    ]
    rows = [[Paragraph('No', S['cellb']), Paragraph('Sub Indikator', S['cellb']), Paragraph('Fokus Observasi', S['cellb'])]]
    fokus = ['Rutinitas, aturan kelas, dan transisi kegiatan',
             'Respon terhadap perilaku, konsekuensi yang mendidik',
             'Kualitas umpan balik lisan dan tertulis',
             'Pemetaan kebutuhan dan dukungan individual',
             'Keyakinan guru terhadap kemampuan peserta didik',
             'Diskusi, kerja kelompok, dan keterlibatan aktif',
             'Penyesuaian instruksi berdasarkan kesiapan belajar',
             'Kejelasan tujuan, langkah, dan kriteria keberhasilan']
    for i, (it, f) in enumerate(zip(items, fokus), 1):
        rows.append([Paragraph(str(i), S['cell']), Paragraph(it, S['cell']), Paragraph(f, S['cell'])])
    s += [table(rows, [10*mm, 68*mm, 90*mm])]
    s += [PageBreak()]
    s += [Paragraph('3. Rubrik Penilaian Observasi', S['h2']), Paragraph(
        'Rubrik menggunakan empat tingkat: Perlu Perbaikan (1), Cukup (2), Baik (3), dan Sangat Baik (4). '
        'Guru dan kepala sekolah membaca rubrik bersama sebelum observasi agar kriteria yang dinilai transparan.', S['body'])]
    rub = [[Paragraph('Aspek', S['cellb']), Paragraph('Perlu Perbaikan (1)', S['cellb']),
            Paragraph('Baik (3)', S['cellb']), Paragraph('Sangat Baik (4)', S['cellb'])]]
    for a, b, c, dd in [
        ('Perencanaan', 'Tanpa tujuan yang jelas', 'Tujuan terukur dan sesuai kebutuhan', 'Tujuan, asesmen, dan diferensiasi selaras'),
        ('Pelaksanaan', 'Guru mendominasi', 'Peserta didik aktif berdiskusi', 'Peserta didik memimpin pembelajaran'),
        ('Umpan balik', 'Bersifat umum', 'Spesifik dan berbasis bukti', 'Mendorong refleksi mandiri'),
        ('Penutup', 'Tanpa kesimpulan', 'Kesimpulan dan refleksi singkat', 'Tindak lanjut belajar mandiri terarah'),
    ]:
        rub.append([Paragraph(a, S['cellb']), Paragraph(b, S['cell']), Paragraph(c, S['cell']), Paragraph(dd, S['cell'])])
    s += [table(rub, [30*mm, 44*mm, 47*mm, 47*mm])]
    s += [Spacer(1, 8), Paragraph('4. Alur Observasi', S['h2'])]
    for i, (t, b) in enumerate([
        ('Dokumen Persiapan', 'Guru menyiapkan rencana pembelajaran dan memilih sub indikator fokus.'),
        ('Pelaksanaan Observasi', 'Kepala sekolah mengamati selama satu sesi pembelajaran tanpa mengganggu proses.'),
        ('Dokumen Tindak Lanjut', 'Guru dan kepala sekolah mendiskusikan temuan serta menyepakati perbaikan.'),
        ('Refleksi Tindak Lanjut', 'Guru menuliskan refleksi dan dampaknya terhadap pembelajaran.'),
    ], 1):
        s += [Paragraph(f'<b>{i}. {t}</b>', S['body']), Paragraph(b, S['body'])]
    s += [PageBreak()]
    s += [Paragraph('5. Lembar Catatan Observasi', S['h2'])]
    s += [table([
        [Paragraph('Hari/Tanggal', S['cellb']), Paragraph('Selasa, 17 Februari 2026', S['cell'])],
        [Paragraph('Kelas / Mapel', S['cellb']), Paragraph('VIII B / IPA', S['cell'])],
        [Paragraph('Guru', S['cellb']), Paragraph('Rina Kusumawardani, S.Pd.', S['cell'])],
        [Paragraph('Sub Indikator', S['cellb']), Paragraph('Aktivitas interaktif', S['cell'])],
        [Paragraph('Skor Rubrik', S['cellb']), Paragraph('3 (Baik)', S['cell'])],
    ], [45*mm, 123*mm], header=False)]
    s += [Spacer(1, 10), Paragraph('Catatan Kuat', S['h3'])]
    s += [Paragraph('Guru membuka pelajaran dengan pertanyaan pemantik yang mengaitkan materi dengan pengalaman '
                    'peserta didik. Pembagian kelompok dilakukan cepat dan setiap kelompok mendapat peran yang jelas.', S['body'])]
    s += [Paragraph('Rekomendasi', S['h3'])]
    s += [Paragraph('Tambahkan variasi aktivitas untuk kelompok yang selesai lebih awal, dan siapkan pertanyaan '
                    'pendalaman agar diskusi tidak berhenti pada jawaban permukaan.', S['body'])]
    s += [callout('Umpan balik diberikan secara langsung dan tertulis melalui aplikasi, lalu ditindaklanjuti pada '
                  'pertemuan berikutnya. Bukti pelaksanaan disimpan pada arsip digital ADM PKKS.', TEAL_LIGHT, TEAL)]
    d.build(s)

# -------------------------------------------------- 3. Refleksi
def refleksi():
    path = os.path.join(OUT, 'refleksi-pengembangan-kompetensi.pdf')
    d = Doc(path, 'Refleksi Kompetensi', 'Pengembangan Kompetensi • Refleksi Hasil Belajar')
    s = []
    s += [Paragraph('DOKUMEN PENGEMBANGAN KOMPETENSI', S['eyebrow']),
          Paragraph('Refleksi Hasil Belajar Pengembangan Kompetensi', S['h1']),
          Paragraph('Indikator: Kepemimpinan Pembelajaran • Semester 1 Tahun 2026', S['small']),
          Spacer(1, 10)]
    s += [Paragraph('1. Kegiatan yang Diikuti', S['h2']), Paragraph(
        'Kegiatan yang dipilih adalah pelatihan "Kepemimpinan Pembelajaran yang Berpihak pada Murid" selama '
        '32 jam pelajaran, dilaksanakan secara daring dan luring di Kabupaten Cilacap. Kegiatan ini dipilih '
        'karena selaras dengan indikator kompetensi yang disepakati bersama Pengawas Sekolah.', S['body'])]
    s += [table([
        [Paragraph('Nama Kegiatan', S['cellb']), Paragraph('Penyelenggara', S['cellb']), Paragraph('Durasi', S['cellb']), Paragraph('Poin', S['cellb'])],
        [Paragraph('Kepemimpinan Pembelajaran yang Berpihak pada Murid', S['cell']), Paragraph('BBPMP Jawa Tengah', S['cell']), Paragraph('32 JP', S['cell']), Paragraph('32', S['cell'])],
        [Paragraph('Komunitas Belajar Sekolah: Siklus Inkuiri', S['cell']), Paragraph('Komunitas Belajar SDN Klumprit 04', S['cell']), Paragraph('16 JP', S['cell']), Paragraph('16', S['cell'])],
        [Paragraph('Webinar Asesmen Formatif', S['cell']), Paragraph('Platform Merdeka Mengajar', S['cell']), Paragraph('8 JP', S['cell']), Paragraph('8', S['cell'])],
    ], [72*mm, 53*mm, 22*mm, 21*mm])]
    s += [Spacer(1, 8), Paragraph('2. Pembelajaran yang Diperoleh', S['h2'])]
    for t in [
        'Kepemimpinan pembelajaran berangkat dari data, bukan asumsi. Rapor pendidikan dan asesmen diagnostik menjadi titik awal penetapan prioritas.',
        'Perubahan praktik terjadi ketika guru merasa aman untuk berefleksi. Percakapan coaching lebih efektif daripada instruksi satu arah.',
        'Komunitas belajar membutuhkan ritme yang tetap. Siklus inkuiri dua mingguan menjaga fokus pada satu masalah pembelajaran.',
        'Umpan balik yang baik bersifat spesifik, berbasis bukti, dan dapat ditindaklanjuti dalam waktu dekat.',
    ]:
        s += [Paragraph(f'• {t}', S['body'])]
    s += [Paragraph('3. Penerapan di Satuan Pendidikan', S['h2']), Paragraph(
        'Setelah kegiatan, saya mengubah jadwal supervisi menjadi pendampingan berbasis coaching. Setiap guru '
        'mendapat satu sesi percakapan pra-observasi dan satu sesi refleksi pasca-observasi. Hasilnya, jumlah guru '
        'yang menindaklanjuti rekomendasi observasi meningkat dari 62% menjadi 88% pada semester ini.', S['body'])]
    s += [callout('Refleksi ini menggambarkan proses dan hasil belajar, bukan sekadar daftar kegiatan. '
                  'Dokumen dikirim kepada Tim Kinerja dan Pejabat Penilai Kinerja melalui pengelolaan kinerja.', TEAL_LIGHT, AMBER)]
    d.build(s)

if __name__ == '__main__':
    skp(); observasi(); refleksi()
    print('PDFs written to', OUT)
