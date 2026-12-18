import 'dart:io';
import 'dart:typed_data';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'image_scale.dart';
import 'progress_050100_models.dart';

/// Generator file PDF untuk Dokumentasi Progres Fisik 0% 50% 100%
class Progress050100PdfFiller {
  static Future<Uint8List> build(
    Progress050100Project project,
    String photoDir, {
    int exportMaxWidth = 2560,
    int exportJpegQuality = 95,
    int? maxFileBytes,
  }) async {
    final photoPaths = <String, String>{};
    for (final page in project.pages) {
      for (final titik in page.titiks) {
        for (final slotId in [titik.slotCol1, titik.slotCol2, titik.slotCol3]) {
          final f = File('$photoDir/$slotId.jpg');
          if (f.existsSync()) {
            photoPaths[slotId] = f.path;
          }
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
      title: 'Dokumentasi Pekerjaan 0% 50% 100%',
      author: 'SiteEngineer',
    );

    const pageMargin = 22.0;
    final usableW = PdfPageFormat.a4.landscape.width - (pageMargin * 2);
    final colW = usableW / 3;
    final photoH = colW / (16.0 / 9.0); // Presisi rasio 16:9 widescreen (~149.6 pt) matching foto kamera 16:9

    final headerCol1 = project.colHeaders.isNotEmpty
        ? project.colHeaders[0]
        : 'DOKUMENTASI 0%';
    final headerCol2 = project.colHeaders.length > 1
        ? project.colHeaders[1]
        : 'DOKUMENTASI 50%';
    final headerCol3 = project.colHeaders.length > 2
        ? project.colHeaders[2]
        : 'DOKUMENTASI 100%';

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
                    'DOKUMENTASI PEKERJAAN 0% 50% 100%',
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

                // 3. Header 3 Kolom Progres (Bisa diedit oleh user)
                pw.Row(
                  children: [
                    pw.Container(
                      width: colW,
                      padding: const pw.EdgeInsets.symmetric(vertical: 4),
                      decoration: pw.BoxDecoration(
                        border: pw.Border.all(color: PdfColors.black, width: 0.8),
                      ),
                      child: pw.Text(
                        headerCol1,
                        textAlign: pw.TextAlign.left,
                        style: pw.TextStyle(font: bold, fontSize: 10),
                      ),
                    ),
                    pw.Container(
                      width: colW,
                      padding: const pw.EdgeInsets.symmetric(vertical: 4),
                      decoration: pw.BoxDecoration(
                        border: pw.Border.all(color: PdfColors.black, width: 0.8),
                      ),
                      child: pw.Text(
                        headerCol2,
                        textAlign: pw.TextAlign.left,
                        style: pw.TextStyle(font: bold, fontSize: 10),
                      ),
                    ),
                    pw.Container(
                      width: colW,
                      padding: const pw.EdgeInsets.symmetric(vertical: 4),
                      decoration: pw.BoxDecoration(
                        border: pw.Border.all(color: PdfColors.black, width: 0.8),
                      ),
                      child: pw.Text(
                        headerCol3,
                        textAlign: pw.TextAlign.left,
                        style: pw.TextStyle(font: bold, fontSize: 10),
                      ),
                    ),
                  ],
                ),

                // 4. Baris Titik 1
                if (page.titiks.isNotEmpty)
                  pw.Row(
                    children: [
                      _buildPhotoBox(colW, photoH, packed.photos[page.titiks[0].slotCol1], '0%', regular),
                      _buildPhotoBox(colW, photoH, packed.photos[page.titiks[0].slotCol2], '50%', regular),
                      _buildPhotoBox(colW, photoH, packed.photos[page.titiks[0].slotCol3], '100%', regular),
                    ],
                  ),

                // 5. Baris Titik 2
                if (page.titiks.length > 1)
                  pw.Row(
                    children: [
                      _buildPhotoBox(colW, photoH, packed.photos[page.titiks[1].slotCol1], '0%', regular),
                      _buildPhotoBox(colW, photoH, packed.photos[page.titiks[1].slotCol2], '50%', regular),
                      _buildPhotoBox(colW, photoH, packed.photos[page.titiks[1].slotCol3], '100%', regular),
                    ],
                  ),
              ],
            );
          },
        ),
      );
    }

    return doc.save();
  }

  static pw.Widget _buildPhotoBox(
    double width,
    double height,
    Uint8List? imgBytes,
    String defaultText,
    pw.Font font,
  ) {
    return pw.Container(
      width: width,
      height: height,
      decoration: pw.BoxDecoration(
        border: pw.Border.all(color: PdfColors.black, width: 0.8),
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
                defaultText,
                style: pw.TextStyle(
                  font: font,
                  fontSize: 9,
                  color: PdfColors.grey600,
                ),
              ),
            ),
    );
  }
}
