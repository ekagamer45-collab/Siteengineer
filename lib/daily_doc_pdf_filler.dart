import 'dart:io';
import 'dart:typed_data';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'daily_doc_models.dart';
import 'image_scale.dart';

/// Generator file PDF untuk Dokumentasi Pekerjaan Harian
class DailyDocPdfFiller {
  static Future<Uint8List> build(
    DailyDocProject project,
    String photoDir, {
    int exportMaxWidth = 2560,
    int exportJpegQuality = 95,
    int? maxFileBytes,
  }) async {
    final photoPaths = <String, String>{};
    for (final page in project.pages) {
      for (final slot in page.slots) {
        final f = File('$photoDir/${slot.slotId}.jpg');
        if (f.existsSync()) {
          photoPaths[slot.slotId] = f.path;
        }
      }
    }

    final packed = encodeExportPhotosWithBudget(
      keyToFilePath: photoPaths,
      desiredMaxWidth: exportMaxWidth,
      desiredQuality: exportJpegQuality,
      photoBudgetBytes:
          maxFileBytes != null ? (maxFileBytes - 80 * 1024) : null,
    );

    final regular = pw.Font.times();
    final bold = pw.Font.timesBold();

    final doc = pw.Document(
      title: 'Dokumentasi Pekerjaan Harian',
      author: 'SiteEngineer',
    );

    const pageMargin = 22.0;
    final usableW = PdfPageFormat.a4.landscape.width - (pageMargin * 2);
    final colW = usableW / 3;
    final photoH = colW / (16.0 / 9.0); // Presisi rasio 16:9 widescreen (~149.6 pt) matching foto kamera 16:9

    for (final page in project.pages) {
      doc.addPage(
        pw.Page(
          pageFormat: PdfPageFormat.a4.landscape,
          margin: const pw.EdgeInsets.all(pageMargin),
          build: (ctx) {
            return pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.stretch,
              children: [
                // 1. Judul Dokumen
                pw.Center(
                  child: pw.Text(
                    'DOKUMENTASI PEKERJAAN HARIAN',
                    style: pw.TextStyle(
                      font: bold,
                      fontSize: 12.5,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                ),
                pw.SizedBox(height: 10),

                // 2. Data Header Proyek
                pw.Row(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.SizedBox(
                      width: 110,
                      child: pw.Column(
                        crossAxisAlignment: pw.CrossAxisAlignment.start,
                        children: [
                          pw.Text('PEKERJAAN',
                              style: pw.TextStyle(font: regular, fontSize: 10)),
                          pw.SizedBox(height: 3),
                          pw.Text('LOKASI',
                              style: pw.TextStyle(font: regular, fontSize: 10)),
                          pw.SizedBox(height: 3),
                          pw.Text('TAHUN',
                              style: pw.TextStyle(font: regular, fontSize: 10)),
                        ],
                      ),
                    ),
                    pw.SizedBox(
                      width: 14,
                      child: pw.Column(
                        crossAxisAlignment: pw.CrossAxisAlignment.center,
                        children: [
                          pw.Text(':',
                              style: pw.TextStyle(font: regular, fontSize: 10)),
                          pw.SizedBox(height: 3),
                          pw.Text(':',
                              style: pw.TextStyle(font: regular, fontSize: 10)),
                          pw.SizedBox(height: 3),
                          pw.Text(':',
                              style: pw.TextStyle(font: regular, fontSize: 10)),
                        ],
                      ),
                    ),
                    pw.Expanded(
                      child: pw.Column(
                        crossAxisAlignment: pw.CrossAxisAlignment.start,
                        children: [
                          pw.Text(
                            project.pekerjaan,
                            style: pw.TextStyle(font: regular, fontSize: 10),
                            maxLines: 2,
                          ),
                          pw.SizedBox(height: 3),
                          pw.Text(
                            project.lokasi,
                            style: pw.TextStyle(font: regular, fontSize: 10),
                          ),
                          pw.SizedBox(height: 3),
                          pw.Text(
                            project.tahun,
                            style: pw.TextStyle(font: regular, fontSize: 10),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                pw.SizedBox(height: 8),

                // 3. Section Title Bar (Kolom baris judul kegiatan/tabel harian)
                pw.Container(
                  width: double.infinity,
                  padding:
                      const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 3.5),
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(color: PdfColors.black, width: 0.8),
                  ),
                  child: pw.Text(
                    page.sectionTitle,
                    style: pw.TextStyle(
                      font: regular,
                      fontSize: 10,
                    ),
                  ),
                ),

                // 4. Grid 6 Foto (3 Kolom x 2 Baris)
                // Baris 1: Slots 0, 1, 2
                pw.Row(
                  children: List.generate(3, (colIdx) {
                    final slot = colIdx < page.slots.length ? page.slots[colIdx] : null;
                    final imgBytes = slot != null ? packed.photos[slot.slotId] : null;
                    return pw.Container(
                      width: colW,
                      height: photoH,
                      decoration: pw.BoxDecoration(
                        border: pw.Border(
                          left: const pw.BorderSide(color: PdfColors.black, width: 0.8),
                          right: colIdx == 2
                              ? const pw.BorderSide(color: PdfColors.black, width: 0.8)
                              : pw.BorderSide.none,
                          bottom: const pw.BorderSide(color: PdfColors.black, width: 0.8),
                        ),
                      ),
                      child: (imgBytes != null && imgBytes.isNotEmpty)
                          ? pw.Padding(
                              padding: const pw.EdgeInsets.all(1.0),
                              child: pw.ClipRRect(
                                horizontalRadius: 0,
                                verticalRadius: 0,
                                child: pw.Image(
                                  pw.MemoryImage(imgBytes),
                                  fit: pw.BoxFit.cover,
                                  alignment: pw.Alignment.bottomCenter,
                                ),
                              ),
                            )
                          : pw.Center(
                              child: pw.Text(
                                slot?.caption.isNotEmpty == true
                                    ? slot!.caption
                                    : 'Foto ${colIdx + 1}',
                                style: pw.TextStyle(
                                  font: regular,
                                  fontSize: 9,
                                  color: PdfColors.grey600,
                                ),
                              ),
                            ),
                    );
                  }),
                ),

                // Baris 2: Slots 3, 4, 5
                pw.Row(
                  children: List.generate(3, (colIdx) {
                    final slotIdx = colIdx + 3;
                    final slot = slotIdx < page.slots.length ? page.slots[slotIdx] : null;
                    final imgBytes = slot != null ? packed.photos[slot.slotId] : null;
                    return pw.Container(
                      width: colW,
                      height: photoH,
                      decoration: pw.BoxDecoration(
                        border: pw.Border(
                          left: const pw.BorderSide(color: PdfColors.black, width: 0.8),
                          right: colIdx == 2
                              ? const pw.BorderSide(color: PdfColors.black, width: 0.8)
                              : pw.BorderSide.none,
                          bottom: const pw.BorderSide(color: PdfColors.black, width: 0.8),
                        ),
                      ),
                      child: (imgBytes != null && imgBytes.isNotEmpty)
                          ? pw.Padding(
                              padding: const pw.EdgeInsets.all(1.0),
                              child: pw.ClipRRect(
                                horizontalRadius: 0,
                                verticalRadius: 0,
                                child: pw.Image(
                                  pw.MemoryImage(imgBytes),
                                  fit: pw.BoxFit.cover,
                                  alignment: pw.Alignment.bottomCenter,
                                ),
                              ),
                            )
                          : pw.Center(
                              child: pw.Text(
                                slot?.caption.isNotEmpty == true
                                    ? slot!.caption
                                    : 'Foto ${slotIdx + 1}',
                                style: pw.TextStyle(
                                  font: regular,
                                  fontSize: 9,
                                  color: PdfColors.grey600,
                                ),
                              ),
                            ),
                    );
                  }),
                ),
              ],
            );
          },
        ),
      );
    }

    return doc.save();
  }
}
