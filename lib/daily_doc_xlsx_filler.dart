import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'daily_doc_models.dart';
import 'image_scale.dart';

class _DailyDocSheetData {
  _DailyDocSheetData(this.name, {this.landscape = true});
  final String name;
  final bool landscape;
  final Map<String, _DailyDocCellVal> cells = {};
  final List<double> colWidths = [];
  final List<String> merges = [];
  final List<_DailyDocSheetPic> pics = [];
  final Map<int, double> rowHeights = {};

  void setText(int r, int c, String val, {int style = 0}) {
    cells['${_colRef(c)}$r'] = _DailyDocCellVal(val, isNum: false, style: style);
  }

  void setNum(int r, int c, num val, {int style = 0}) {
    cells['${_colRef(c)}$r'] = _DailyDocCellVal(val, isNum: true, style: style);
  }

  void setRowHeight(int r, double height) {
    rowHeights[r] = height;
  }

  void merge(int startR, int startC, int endR, int endC) {
    if (startR == endR && startC == endC) return;
    merges.add('${_colRef(startC)}$startR:${_colRef(endC)}$endR');
  }
}

class _DailyDocCellVal {
  _DailyDocCellVal(this.value, {required this.isNum, required this.style});
  final Object value;
  final bool isNum;
  final int style;
}

class _DailyDocSheetPic {
  _DailyDocSheetPic({
    required this.mediaPath,
    required this.bytes,
    required this.fromCol,
    required this.fromRow,
    required this.toCol,
    required this.toRow,
    required this.name,
  });
  final String mediaPath;
  final Uint8List bytes;
  final int fromCol;
  final int fromRow;
  final int toCol;
  final int toRow;
  final String name;
}

String _colRef(int col1Based) {
  var n = col1Based;
  final sb = StringBuffer();
  while (n > 0) {
    final rem = (n - 1) % 26;
    sb.writeCharCode(65 + rem);
    n = (n - 1) ~/ 26;
  }
  return sb.toString().split('').reversed.join();
}

/// Generator file Excel (.xlsx) untuk Dokumentasi Pekerjaan Harian
class DailyDocXlsxFiller {
  static Uint8List build(
    DailyDocProject project,
    String photoDir, {
    int exportMaxWidth = 2560,
    int exportJpegQuality = 95,
    int? maxFileBytes,
  }) {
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
      photoBudgetBytes: maxFileBytes,
    );

    final sh = _DailyDocSheetData('HARIAN', landscape: true);
    // 9 kolom standar: A..I lebar ~15.66
    for (var c = 0; c < 9; c++) {
      sh.colWidths.add(15.66);
    }

    const rowsPerPage = 36;

    for (var pageIdx = 0; pageIdx < project.pages.length; pageIdx++) {
      final page = project.pages[pageIdx];
      final baseRow = pageIdx * rowsPerPage;

      // Row 1: Judul Utama
      sh.setText(baseRow + 1, 1, 'DOKUMENTASI PEKERJAAN HARIAN', style: 1);
      sh.merge(baseRow + 1, 1, baseRow + 1, 9);
      sh.setRowHeight(baseRow + 1, 24);

      // Helper untuk mengisi border ke seluruh sel dalam rentang baris
      void fillRowStyle(int r, int fromC, int toC, int style) {
        for (var c = fromC; c <= toC; c++) {
          sh.setText(r, c, '', style: style);
        }
      }

      // Row 3: PEKERJAAN (Info Table Bergaris Tegas)
      fillRowStyle(baseRow + 3, 1, 3, 6);
      fillRowStyle(baseRow + 3, 4, 9, 7);
      sh.setText(baseRow + 3, 1, 'PEKERJAAN', style: 6);
      sh.merge(baseRow + 3, 1, baseRow + 3, 3);
      final pekLines = project.pekerjaan.split('\n');
      sh.setText(baseRow + 3, 4, pekLines.first, style: 7);
      sh.merge(baseRow + 3, 4, baseRow + 3, 9);
      sh.setRowHeight(baseRow + 3, 18);

      var nextHRow = baseRow + 4;
      if (pekLines.length > 1) {
        fillRowStyle(nextHRow, 1, 3, 6);
        fillRowStyle(nextHRow, 4, 9, 7);
        sh.setText(nextHRow, 1, '', style: 6);
        sh.merge(nextHRow, 1, nextHRow, 3);
        sh.setText(nextHRow, 4, pekLines.skip(1).join(' '), style: 7);
        sh.merge(nextHRow, 4, nextHRow, 9);
        sh.setRowHeight(nextHRow, 18);
        nextHRow++;
      }

      // LOKASI
      fillRowStyle(nextHRow, 1, 3, 6);
      fillRowStyle(nextHRow, 4, 9, 7);
      sh.setText(nextHRow, 1, 'LOKASI', style: 6);
      sh.merge(nextHRow, 1, nextHRow, 3);
      sh.setText(nextHRow, 4, project.lokasi, style: 7);
      sh.merge(nextHRow, 4, nextHRow, 9);
      sh.setRowHeight(nextHRow, 18);
      nextHRow++;

      // TAHUN
      fillRowStyle(nextHRow, 1, 3, 6);
      fillRowStyle(nextHRow, 4, 9, 7);
      sh.setText(nextHRow, 1, 'TAHUN', style: 6);
      sh.merge(nextHRow, 1, nextHRow, 3);
      sh.setText(nextHRow, 4, project.tahun, style: 7);
      sh.merge(nextHRow, 4, nextHRow, 9);
      sh.setRowHeight(nextHRow, 18);

      // Section Title (Row 8) - Border Medium Hitam Tegas Penuh A..I
      final sectionRow = baseRow + 8;
      fillRowStyle(sectionRow, 1, 9, 4);
      sh.setText(sectionRow, 1, page.sectionTitle, style: 4);
      sh.merge(sectionRow, 1, sectionRow, 9);
      sh.setRowHeight(sectionRow, 22);

      // 6 Slot Foto (Baris 1: slots 0, 1, 2; Baris 2: slots 3, 4, 5)
      final colRanges = [
        (1, 3, 0, 3), // Col A..C
        (4, 6, 3, 6), // Col D..F
        (7, 9, 6, 9), // Col G..I
      ];

      // Baris Foto 1: Box foto (Row 9..19) + Keterangan/Caption (Row 20)
      for (var colIdx = 0; colIdx < 3; colIdx++) {
        final slot = colIdx < page.slots.length ? page.slots[colIdx] : null;
        final (cStart, cEnd, fromC, toC) = colRanges[colIdx];

        // Buat border kotak foto (style 5: bordered cell)
        for (var r = baseRow + 9; r <= baseRow + 19; r++) {
          sh.setRowHeight(r, 15);
          for (var c = cStart; c <= cEnd; c++) {
            sh.setText(r, c, '', style: 5);
          }
        }

        // Row 20: Baris Keterangan / Caption Foto (bisa diedit di Excel)
        final capRow = baseRow + 20;
        sh.setRowHeight(capRow, 20);
        for (var c = cStart; c <= cEnd; c++) {
          sh.setText(capRow, c, '', style: 5);
        }
        final capText = (slot?.caption.isNotEmpty == true)
            ? slot!.caption
            : 'Foto ${colIdx + 1}';
        sh.setText(capRow, cStart, capText, style: 5);
        sh.merge(capRow, cStart, capRow, cEnd);

        if (slot != null) {
          final imgBytes = packed.photos[slot.slotId];
          if (imgBytes != null && imgBytes.isNotEmpty) {
            sh.pics.add(_DailyDocSheetPic(
              mediaPath: 'xl/media/daily_p${page.pageIndex}_s${colIdx + 1}.jpeg',
              bytes: imgBytes,
              fromCol: fromC,
              fromRow: baseRow + 8,
              toCol: toC,
              toRow: baseRow + 19,
              name: 'Photo_${page.pageIndex}_${colIdx + 1}',
            ));
          }
        }
      }

      // Baris Foto 2: Box foto (Row 22..32) + Keterangan/Caption (Row 33)
      sh.setRowHeight(baseRow + 21, 8); // Spacing row

      for (var colIdx = 0; colIdx < 3; colIdx++) {
        final slotIdx = colIdx + 3;
        final slot = slotIdx < page.slots.length ? page.slots[slotIdx] : null;
        final (cStart, cEnd, fromC, toC) = colRanges[colIdx];

        // Buat border kotak foto (style 5: bordered cell)
        for (var r = baseRow + 22; r <= baseRow + 32; r++) {
          sh.setRowHeight(r, 15);
          for (var c = cStart; c <= cEnd; c++) {
            sh.setText(r, c, '', style: 5);
          }
        }

        // Row 33: Baris Keterangan / Caption Foto (bisa diedit di Excel)
        final capRow = baseRow + 33;
        sh.setRowHeight(capRow, 20);
        for (var c = cStart; c <= cEnd; c++) {
          sh.setText(capRow, c, '', style: 5);
        }
        final capText = (slot?.caption.isNotEmpty == true)
            ? slot!.caption
            : 'Foto ${slotIdx + 1}';
        sh.setText(capRow, cStart, capText, style: 5);
        sh.merge(capRow, cStart, capRow, cEnd);

        if (slot != null) {
          final imgBytes = packed.photos[slot.slotId];
          if (imgBytes != null && imgBytes.isNotEmpty) {
            sh.pics.add(_DailyDocSheetPic(
              mediaPath: 'xl/media/daily_p${page.pageIndex}_s${slotIdx + 1}.jpeg',
              bytes: imgBytes,
              fromCol: fromC,
              fromRow: baseRow + 21,
              toCol: toC,
              toRow: baseRow + 32,
              name: 'Photo_${page.pageIndex}_${slotIdx + 1}',
            ));
          }
        }
      }
    }

    return _encodeWorkbook([sh]);
  }

  static Uint8List _encodeWorkbook(List<_DailyDocSheetData> sheets) {
    final archive = Archive();

    void addXml(String path, String xml, {bool compress = true}) {
      final bytes = utf8.encode(xml);
      final af = ArchiveFile(path, bytes.length, bytes);
      af.compress = compress;
      archive.addFile(af);
    }

    // [Content_Types].xml
    final ctBuf = StringBuffer()
      ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
      ..write(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">')
      ..write(
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>')
      ..write('<Default Extension="xml" ContentType="application/xml"/>')
      ..write('<Default Extension="jpg" ContentType="image/jpeg"/>')
      ..write('<Default Extension="jpeg" ContentType="image/jpeg"/>')
      ..write('<Default Extension="png" ContentType="image/png"/>')
      ..write(
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>')
      ..write(
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>');
    for (var i = 0; i < sheets.length; i++) {
      ctBuf.write(
          '<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
      if (sheets[i].pics.isNotEmpty) {
        ctBuf.write(
            '<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
      }
    }
    ctBuf.write('</Types>');
    addXml('[Content_Types].xml', ctBuf.toString());

    // _rels/.rels
    addXml(
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
          '</Relationships>',
    );

    // xl/styles.xml
    addXml(
      'xl/styles.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<fonts count="4">'
          '<font><sz val="10"/><name val="Arial"/></font>'
          '<font><b/><sz val="12"/><name val="Arial"/></font>'
          '<font><b/><sz val="10"/><name val="Arial"/></font>'
          '<font><b/><sz val="11"/><name val="Arial"/></font>'
          '</fonts>'
          '<fills count="2">'
          '<fill><patternFill patternType="none"/></fill>'
          '<fill><patternFill patternType="gray125"/></fill>'
          '</fills>'
          '<borders count="3">'
          '<border><left/><right/><top/><bottom/><diagonal/></border>'
          '<border>'
          '<left style="thin"><color rgb="FF000000"/></left>'
          '<right style="thin"><color rgb="FF000000"/></right>'
          '<top style="thin"><color rgb="FF000000"/></top>'
          '<bottom style="thin"><color rgb="FF000000"/></bottom>'
          '<diagonal/>'
          '</border>'
          '<border>'
          '<left style="medium"><color rgb="FF000000"/></left>'
          '<right style="medium"><color rgb="FF000000"/></right>'
          '<top style="medium"><color rgb="FF000000"/></top>'
          '<bottom style="medium"><color rgb="FF000000"/></bottom>'
          '<diagonal/>'
          '</border>'
          '</borders>'
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
          '<cellXfs count="8">'
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' // 0: normal
          '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' // 1: title
          '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0"/>' // 2: bold
          '<xf numFmtId="0" fontId="3" fillId="0" borderId="2" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' // 3: col header bordered medium
          '<xf numFmtId="0" fontId="3" fillId="0" borderId="2" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' // 4: section title medium
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' // 5: bordered cell (box & caption) thin
          '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' // 6: info header label bordered thin
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' // 7: info value bordered thin
          '</cellXfs>'
          '</styleSheet>',
    );

    // xl/workbook.xml
    final wbBuf = StringBuffer()
      ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
      ..write(
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">')
      ..write('<sheets>');
    for (var i = 0; i < sheets.length; i++) {
      wbBuf.write(
          '<sheet name="${sheets[i].name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>');
    }
    wbBuf.write('</sheets></workbook>');
    addXml('xl/workbook.xml', wbBuf.toString());

    // xl/_rels/workbook.xml.rels
    final wbRelsBuf = StringBuffer()
      ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
      ..write(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">')
      ..write(
          '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>');
    for (var i = 0; i < sheets.length; i++) {
      wbRelsBuf.write(
          '<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>');
    }
    wbRelsBuf.write('</Relationships>');
    addXml('xl/_rels/workbook.xml.rels', wbRelsBuf.toString());

    // Sheets & Drawings
    for (var i = 0; i < sheets.length; i++) {
      final sh = sheets[i];
      final hasPics = sh.pics.isNotEmpty;

      // Worksheet XML
      final wsBuf = StringBuffer()
        ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
        ..write(
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">')
        ..write('<sheetViews><sheetView workbookViewId="0"/></sheetViews>')
        ..write('<sheetFormatPr defaultRowHeight="15"/>');

      if (sh.colWidths.isNotEmpty) {
        wsBuf.write('<cols>');
        for (var c = 0; c < sh.colWidths.length; c++) {
          final w = sh.colWidths[c];
          wsBuf.write(
              '<col min="${c + 1}" max="${c + 1}" width="$w" customWidth="1"/>');
        }
        wsBuf.write('</cols>');
      }

      wsBuf.write('<sheetData>');
      final allRows = <int>{
        ...sh.cells.keys.map((k) => int.parse(k.replaceAll(RegExp(r'[A-Z]'), ''))),
        ...sh.rowHeights.keys,
      }.toList()
        ..sort();

      for (final r in allRows) {
        final rh = sh.rowHeights[r];
        if (rh != null) {
          wsBuf.write('<row r="$r" ht="$rh" customHeight="1">');
        } else {
          wsBuf.write('<row r="$r">');
        }
        for (var c = 1; c <= 9; c++) {
          final ref = '${_colRef(c)}$r';
          final cell = sh.cells[ref];
          if (cell != null) {
            if (cell.isNum) {
              wsBuf.write('<c r="$ref" s="${cell.style}"><v>${cell.value}</v></c>');
            } else {
              final v = cell.value.toString();
              if (v.isNotEmpty) {
                wsBuf.write(
                    '<c r="$ref" s="${cell.style}" t="inlineStr"><is><t xml:space="preserve">${_escapeXml(v)}</t></is></c>');
              } else {
                wsBuf.write('<c r="$ref" s="${cell.style}"/>');
              }
            }
          }
        }
        wsBuf.write('</row>');
      }
      wsBuf.write('</sheetData>');

      if (sh.merges.isNotEmpty) {
        wsBuf.write('<mergeCells count="${sh.merges.length}">');
        for (final m in sh.merges) {
          wsBuf.write('<mergeCell ref="$m"/>');
        }
        wsBuf.write('</mergeCells>');
      }

      wsBuf.write(
          '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>');
      if (sh.landscape) {
        wsBuf.write('<pageSetup paperSize="9" orientation="landscape"/>');
      } else {
        wsBuf.write('<pageSetup paperSize="9" orientation="portrait"/>');
      }

      if (hasPics) {
        wsBuf.write('<drawing r:id="rIdDrawing1"/>');
      }

      wsBuf.write('</worksheet>');
      addXml('xl/worksheets/sheet${i + 1}.xml', wsBuf.toString());

      // Worksheet rels
      if (hasPics) {
        addXml(
          'xl/worksheets/_rels/sheet${i + 1}.xml.rels',
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
              '<Relationship Id="rIdDrawing1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${i + 1}.xml"/>'
              '</Relationships>',
        );

        // Drawing XML
        final drBuf = StringBuffer()
          ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
          ..write(
              '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">');

        final drRelsBuf = StringBuffer()
          ..write('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
          ..write(
              '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">');

        for (var p = 0; p < sh.pics.length; p++) {
          final pic = sh.pics[p];
          final rId = 'rId${p + 1}';

          drBuf.write('<xdr:twoCellAnchor editAs="oneCell">');
          drBuf.write(
              '<xdr:from><xdr:col>${pic.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${pic.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>');
          drBuf.write(
              '<xdr:to><xdr:col>${pic.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${pic.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>');
          drBuf.write('<xdr:pic>');
          drBuf.write(
              '<xdr:nvPicPr><xdr:cNvPr id="${p + 10}" name="${_escapeXml(pic.name)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>');
          drBuf.write(
              '<xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="$rId"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>');
          drBuf.write(
              '<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></xdr:spPr>');
          drBuf.write('</xdr:pic><xdr:clientData/></xdr:twoCellAnchor>');

          final targetRelPath = '../${pic.mediaPath.replaceFirst('xl/', '')}';
          drRelsBuf.write(
              '<Relationship Id="$rId" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="$targetRelPath"/>');

          // Add image to archive
          final af = ArchiveFile(pic.mediaPath, pic.bytes.length, pic.bytes);
          af.compress = false;
          archive.addFile(af);
        }

        drBuf.write('</xdr:wsDr>');
        drRelsBuf.write('</Relationships>');

        addXml('xl/drawings/drawing${i + 1}.xml', drBuf.toString());
        addXml('xl/drawings/_rels/drawing${i + 1}.xml.rels', drRelsBuf.toString());
      }
    }

    return Uint8List.fromList(ZipEncoder().encode(archive)!);
  }

  static String _escapeXml(String s) => s
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
}
