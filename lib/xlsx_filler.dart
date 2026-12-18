import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'config.dart';
import 'image_scale.dart';
import 'models.dart';

/// Mengisi template.xlsx langsung di level XML supaya format, rumus,
/// merge cell, tanda tangan, dan ukuran bingkai foto tetap persis template.
/// Dijalankan di isolate (lihat Isolate.run di store.dart).
class XlsxFiller {
  static const _templateToolRows = 7;
  static const _templateActivityRows = 6;

  static String _esc(String s) => s
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');

  /// Tulis nilai ke satu sel. [value]: null/'' = kosongkan, num = angka, String = teks.
  static String _setCell(
      String xml, String ref, Object? value, Map<String, Object> written) {
    final re =
        RegExp('<c r="$ref"(?:\\s([^>/]*))?(?:/>|>.*?</c>)', dotAll: true);
    final m = re.firstMatch(xml);
    if (m == null) throw StateError('Sel $ref tidak ada di template');
    final rawAttrs = m.group(1) != null ? ' ${m.group(1)!}' : '';
    var attrs = rawAttrs.replaceAll(RegExp(r'\s+t="[^"]*"'), '');
    String cell;
    if (value == null || value == '') {
      cell = '<c r="$ref"$attrs/>';
      written[ref] = '';
    } else if (value == '✓') {
      // Pastikan sel centang menggunakan s="20" (Times New Roman 11pt, thin borders, centered)
      attrs = '${attrs.replaceAll(RegExp(r'\s+s="\d+"'), '')} s="20"';
      cell =
          '<c r="$ref"$attrs t="inlineStr"><is><t xml:space="preserve">✓</t></is></c>';
      written[ref] = '✓';
    } else if (value is num) {
      final v = value == value.roundToDouble()
          ? value.toInt().toString()
          : value.toString();
      cell = '<c r="$ref"$attrs><v>$v</v></c>';
      written[ref] = value;
    } else {
      cell =
          '<c r="$ref"$attrs t="inlineStr"><is><t xml:space="preserve">${_esc('$value')}</t></is></c>';
      written[ref] = value;
    }
    return xml.replaceRange(m.start, m.end, cell);
  }

  static num? _numOrNull(String s) =>
      num.tryParse(s.trim().replaceAll(',', '.'));

  static String _formatKendala(int i, String note) {
    final t = note.trim();
    if (t.isEmpty) return '';
    if (RegExp(r'^\d+[\.\)]').hasMatch(t)) return t;
    return '${i + 1}. $t';
  }

  static List<Slot> _resolveActiveSlots(
    List<Slot> baseSlots,
    String sheetName,
    Map<String, dynamic> project,
  ) {
    final rawRooms = project['rooms'] as List?;
    if (rawRooms == null || rawRooms.isEmpty) return baseSlots;
    final roomItems = <String>[];
    for (final r in rawRooms) {
      if (r is! Map<String, dynamic>) continue;
      final name = r['name'] as String? ?? '';
      final views = (r['views'] as List?)?.cast<String>() ?? [];
      for (final v in views) {
        roomItems.add('$name $v'.trim());
      }
    }
    if (roomItems.isEmpty) return baseSlots;
    final res = <Slot>[];
    for (var k = 0; k < baseSlots.length && k < roomItems.length; k++) {
      res.add(baseSlots[k].copyWith(label: roomItems[k]));
    }
    if (roomItems.length > baseSlots.length) {
      for (var k = baseSlots.length; k < roomItems.length; k++) {
        final slotNum = (k + 1).toString().padLeft(2, '0');
        res.add(Slot(
          '${sheetName}_$slotNum',
          roomItems[k],
          'xl/media/slot_${sheetName}_$slotNum.jpeg',
          1.92,
        ));
      }
    }
    return res;
  }

  static String _fillSheet(
    String xml,
    List<int> pages,
    DayReport d,
    DateTime date,
    int dayIdx,
    Map<String, dynamic> p,
    List<Slot> baseSlots,
    List<Slot> activeSlots,
  ) {
    final w = <String, Object>{};
    void s(String ref, Object? v) => xml = _setCell(xml, ref, v, w);

    final serial = DateTime.utc(date.year, date.month, date.day)
        .difference(DateTime.utc(1899, 12, 30))
        .inDays;
    s('K4', hariNama[dayIdx]);
    s('K5', serial);
    s('K6', angkaTerbilang(p['minggu']));
    s('K7', angkaTerbilang(p['bulan']));
    for (final r in pages) {
      s('D$r', p['school']);
      s('D${r + 1}', _numOrNull(p['npsn']) ?? p['npsn']);
      s('D${r + 2}', p['kab']);
      s('D${r + 3}', p['prov']);
    }
    s('A32', p['ketua']);
    s('I32', p['pengawas']);

    for (var i = 0; i < maxWorkers; i++) {
      final k = i < d.workers.length ? d.workers[i] : null;
      s('B${10 + i}', k?.name);
      s('D${10 + i}', (k == null || k.count == 0) ? null : k.count);
    }
    // Keep template tables within their fixed bounds to protect nearby content.
    for (var i = 0; i < _templateToolRows; i++) {
      final t = i < d.tools.length ? d.tools[i] : '';
      s('F${10 + i}', t);
      s('G${10 + i}', t.isEmpty ? null : '✓');
    }
    for (var i = 0; i < maxMaterials; i++) {
      final m = i < d.materials.length ? d.materials[i] : '';
      if (i < 10) {
        s('I${10 + i}', m);
        s('J${10 + i}', m.isEmpty ? null : '✓');
      } else {
        final row = i; // 10..13
        s('L$row', m);
        s('M$row', null);
        s('N$row', null);
        s('O$row', null);
        s('P$row', m.isEmpty ? null : '✓');
      }
    }
    for (var i = 0; i < 5; i++) {
      final p1 = i < d.weatherPeriods.length ? d.weatherPeriods[i] : null;
      final p2 = (i + 5) < d.weatherPeriods.length ? d.weatherPeriods[i + 5] : null;
      String? label;
      if (p1 != null && p2 != null) {
        label = '${p1.start}-${p1.end} / ${p2.start}-${p2.end}';
      } else if (p1 != null) {
        label = '${p1.start} - ${p1.end}';
      }
      s('L${15 + i}', label);
      for (var j = 0; j < 3; j++) {
        final checked = (p1?.condition == j) || (p2?.condition == j);
        s('${'MNO'[j]}${15 + i}', checked ? '✓' : null);
      }
    }
    // Keep the fixed Excel activity rows clear of the signature block.
    for (var i = 0; i < _templateActivityRows; i++) {
      final a = i < d.acts.length ? d.acts[i] : Activity();
      s('A${23 + i}', '${i + 1}');
      s('B${23 + i}', a.text);
      s('L${23 + i}', _numOrNull(a.volume) ?? a.volume);
      s('M${23 + i}', a.unit);
      s('N${23 + i}', a.note);
    }

    // Perbarui label ruang & tampak pada halaman dokumentasi foto
    for (var k = 0; k < activeSlots.length; k++) {
      final slot = activeSlots[k];
      if (slot.row > 0) {
        final labelRow = slot.row - 1;
        if (slot.col == 0) {
          s('A$labelRow', slot.label);
          s('D$labelRow', null);
          s('E$labelRow', null);
        } else if (slot.col == 8) {
          s('I$labelRow', slot.label);
          s('L$labelRow', null);
        }
      }
    }

    // Jika slot template berkurang, bersihkan teks label slot yang tidak terpakai
    if (activeSlots.length < baseSlots.length) {
      for (var k = activeSlots.length; k < baseSlots.length; k++) {
        final slot = baseSlots[k];
        if (slot.row > 0) {
          final labelRow = slot.row - 1;
          if (slot.col == 0) {
            s('A$labelRow', null);
            s('D$labelRow', null);
            s('E$labelRow', null);
          } else if (slot.col == 8) {
            s('I$labelRow', null);
            s('L$labelRow', null);
          }
        }
      }
    }

    // Sel rumus (=K4 dst.) -> perbarui nilai cache supaya viewer tanpa kalkulasi ikut benar.
    return xml.replaceAllMapped(
      RegExp(
          r'<c r="([A-Z]+\d+)"((?:\s[^>/]*)?)><f>([A-Z]+\d+)</f>(?:<v>.*?</v>)?</c>',
          dotAll: true),
      (m) {
        final attrs = m.group(2)!.replaceAll(RegExp(r'\s+t="[^"]*"'), '');
        final f = m.group(3)!;
        final v = w[f];
        if (v == null) return m.group(0)!;
        if (v is num)
          return '<c r="${m.group(1)}"$attrs><f>$f</f><v>$v</v></c>';
        return '<c r="${m.group(1)}"$attrs t="str"><f>$f</f><v>${_esc('$v')}</v></c>';
      },
    );
  }

  /// Terapkan perubahan tanda tangan Ketua & Pengawas serta gambar dokumentasi foto.
  static void _applySignaturesAndDrawings(
    Map<String, List<int>> files,
    int sheetNum,
    Map<String, dynamic> project,
    String photoDir,
    List<Slot> baseSlots,
    List<Slot> activeSlots,
  ) {
    final dwPath = 'xl/drawings/drawing$sheetNum.xml';
    final relsPath = 'xl/drawings/_rels/drawing$sheetNum.xml.rels';
    if (!files.containsKey(dwPath)) return;

    var dwXml = _utf8(files[dwPath]!);
    var relsXml = files.containsKey(relsPath) ? _utf8(files[relsPath]!) : null;

    final sigKetuaMode = project['sigKetuaMode'] as String? ?? 'default';
    final sigPengawasMode = project['sigPengawasMode'] as String? ?? 'default';

    // 1. TTD Ketua P2SP (col 3..5, row 29..31)
    final ketuaAnchorRe = RegExp(
      r'<xdr:twoCellAnchor[^>]*>.*?<xdr:col>3</xdr:col>.*?<xdr:row>29</xdr:row>.*?</xdr:twoCellAnchor>',
      dotAll: true,
    );

    if (sigKetuaMode == 'none') {
      dwXml = dwXml.replaceFirst(ketuaAnchorRe, '');
    } else if (sigKetuaMode == 'custom') {
      final customFile = File('$photoDir/ttd_ketua.jpg');
      if (customFile.existsSync()) {
        const ketuaPicAnchor = '''
<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>3</xdr:col><xdr:colOff>300000</xdr:colOff><xdr:row>29</xdr:row><xdr:rowOff>50000</xdr:rowOff></xdr:from><xdr:to><xdr:col>5</xdr:col><xdr:colOff>300000</xdr:colOff><xdr:row>31</xdr:row><xdr:rowOff>50000</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="991" name="TTD Ketua P2SP"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rIdSigKetua" cstate="print"><a:clrChange><a:clrFrom><a:srgbClr val="FFFFFF"/></a:clrFrom><a:clrTo><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:clrTo></a:clrChange></a:blip><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="1964225" y="5613137"/><a:ext cx="1049491" cy="1295528"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>''';
        dwXml = dwXml.replaceFirst(ketuaAnchorRe, ketuaPicAnchor);

        if (relsXml != null && !relsXml.contains('rIdSigKetua')) {
          const relEntry =
              '<Relationship Id="rIdSigKetua" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/ttd_ketua.jpeg"/>';
          relsXml = relsXml.replaceFirst(
              '</Relationships>', '$relEntry</Relationships>');
        }
        files['xl/media/ttd_ketua.jpeg'] = customFile.readAsBytesSync();
      }
    }

    // 2. TTD Pengawas (col 10..12, row 29..31)
    final pengawasAnchorRe = RegExp(
      r'<xdr:twoCellAnchor[^>]*>.*?<xdr:col>10</xdr:col>.*?<xdr:row>29</xdr:row>.*?</xdr:twoCellAnchor>',
      dotAll: true,
    );

    if (sigPengawasMode == 'none') {
      dwXml = dwXml.replaceFirst(pengawasAnchorRe, '');
    } else if (sigPengawasMode == 'custom') {
      final customFile = File('$photoDir/ttd_pengawas.jpg');
      if (customFile.existsSync()) {
        files['xl/media/image1.jpeg'] = customFile.readAsBytesSync();
      }
    }

    // 3. Jika slot template berkurang, bersihkan anchor foto slot yang tidak terpakai
    if (activeSlots.length < baseSlots.length) {
      for (var k = activeSlots.length; k < baseSlots.length; k++) {
        final unusedSlot = baseSlots[k];
        if (unusedSlot.row > 0) {
          final slotAnchorRe = RegExp(
            '<xdr:twoCellAnchor[^>]*>.*?<xdr:col>${unusedSlot.col}</xdr:col>.*?<xdr:row>${unusedSlot.row}</xdr:row>.*?</xdr:twoCellAnchor>',
            dotAll: true,
          );
          dwXml = dwXml.replaceFirst(slotAnchorRe, '');
        }
      }
    }

    files[dwPath] = _utf8Bytes(dwXml);
    if (relsXml != null) {
      files[relsPath] = _utf8Bytes(relsXml);
    }
  }

  /// Hapus sheet selain [keepIdx] dari struktur XML workbook agar file hanya berisi 1 sheet.
  static void _pruneOtherSheets(
    Map<String, List<int>> files,
    List<dynamic> sheets,
    int keepIdx,
  ) {
    final keepSh = sheets[keepIdx] as Map<String, dynamic>;
    final keepName = keepSh['name'] as String; // misal "H1"
    final keepPath =
        keepSh['path'] as String; // misal "xl/worksheets/sheet1.xml"
    final keepTarget =
        keepPath.replaceFirst('xl/', ''); // "worksheets/sheet1.xml"

    // 1. Bersihkan xl/workbook.xml: hanya sisakan <sheet name="keepName" .../>, activeTab="0", dan definedNames yang relevan
    var wb = _utf8(files['xl/workbook.xml']!);
    wb = wb.replaceAllMapped(
      RegExp(r'<sheet\s[^>]*?name="([^"]+)"[^>]*?/>'),
      (m) => m.group(1) == keepName ? m.group(0)! : '',
    );
    wb = wb.replaceAll(RegExp(r'\s+activeTab="\d+"'), '');
    wb = wb.replaceAllMapped(
      RegExp(r'<definedNames>.*?</definedNames>', dotAll: true),
      (m) {
        final defNamesXml = m.group(0)!;
        final keepMatch = RegExp(
          r'<definedName\s[^>]*?>.*?' +
              RegExp.escape("'$keepName'") +
              r'.*?</definedName>',
          dotAll: true,
        ).firstMatch(defNamesXml);
        if (keepMatch == null) return '';
        var singleDef = keepMatch.group(0)!;
        singleDef = singleDef.replaceAll(
            RegExp(r'localSheetId="\d+"'), 'localSheetId="0"');
        return '<definedNames>$singleDef</definedNames>';
      },
    );
    files['xl/workbook.xml'] = _utf8Bytes(wb);

    // 2. Bersihkan xl/_rels/workbook.xml.rels: hapus relationship ke worksheets/sheetX.xml lain
    const relsPath = 'xl/_rels/workbook.xml.rels';
    if (files.containsKey(relsPath)) {
      var rels = _utf8(files[relsPath]!);
      rels = rels.replaceAllMapped(
        RegExp(r'<Relationship\s[^>]*?Target="worksheets/[^"]+"[^>]*?/>'),
        (m) => m.group(0)!.contains('Target="$keepTarget"') ? m.group(0)! : '',
      );
      rels = rels.replaceAllMapped(
        RegExp(r'<Relationship\s[^>]*?Target="calcChain\.xml"[^>]*?/>'),
        (_) => '',
      );
      files[relsPath] = _utf8Bytes(rels);
    }

    // 3. Bersihkan [Content_Types].xml dan hapus file sheet serta media milik hari lain
    var ct = _utf8(files['[Content_Types].xml']!);
    ct = ct.replaceAllMapped(
      RegExp(r'<Override\s[^>]*?PartName="/xl/calcChain\.xml"[^>]*?/>'),
      (_) => '',
    );
    files.remove('xl/calcChain.xml');

    for (var i = 0; i < sheets.length; i++) {
      if (i == keepIdx) continue;
      final sh = sheets[i] as Map<String, dynamic>;
      final p = sh['path'] as String; // "xl/worksheets/sheet2.xml"
      final relFile =
          '${p.replaceFirst('xl/worksheets/', 'xl/worksheets/_rels/')}.rels';
      files.remove(p);
      files.remove(relFile);
      ct = ct.replaceAllMapped(
        RegExp('<Override\\s[^>]*?PartName="/$p"[^>]*?/>'),
        (_) => '',
      );
      for (final slot in sh['slots'] as List) {
        final mediaPath = slot['media'] as String;
        files.remove(mediaPath);
      }
    }
    files['[Content_Types].xml'] = _utf8Bytes(ct);
  }

  static void _appendOverflowSheets(
    Map<String, List<int>> files,
    Map<int, DayReport> overflowDays,
  ) {
    if (overflowDays.isEmpty) return;

    var workbook = _utf8(files['xl/workbook.xml']!);
    var relationships = _utf8(files['xl/_rels/workbook.xml.rels']!);
    var contentTypes = _utf8(files['[Content_Types].xml']!);
    final sheetIds = RegExp(r'sheetId="(\d+)"')
        .allMatches(workbook)
        .map((match) => int.parse(match.group(1)!));
    final relationIds = RegExp(r'Id="rId(\d+)"')
        .allMatches(relationships)
        .map((match) => int.parse(match.group(1)!));
    final sheetNumbers = files.keys
        .map((name) =>
            RegExp(r'^xl/worksheets/sheet(\d+)\.xml$').firstMatch(name))
        .whereType<RegExpMatch>()
        .map((match) => int.parse(match.group(1)!));
    var nextSheetId =
        sheetIds.isEmpty ? 1 : sheetIds.reduce((a, b) => a > b ? a : b) + 1;
    var nextRelationId = relationIds.isEmpty
        ? 1
        : relationIds.reduce((a, b) => a > b ? a : b) + 1;
    var nextSheetNumber = sheetNumbers.isEmpty
        ? 1
        : sheetNumbers.reduce((a, b) => a > b ? a : b) + 1;
    final sheetEntries = StringBuffer();
    final relationshipEntries = StringBuffer();
    final contentTypeEntries = StringBuffer();

    for (final entry in overflowDays.entries) {
      final overflowTools = entry.value.tools.skip(_templateToolRows).toList();
      final overflowActs =
          entry.value.acts.skip(_templateActivityRows).toList();
      if (overflowTools.isEmpty && overflowActs.isEmpty) {
        continue;
      }

      final sheetName = 'Lampiran H${entry.key + 1}';
      final relationId = 'rId${nextRelationId++}';
      final fileName = 'sheet${nextSheetNumber++}.xml';
      sheetEntries.write(
        '<sheet name="$sheetName" sheetId="${nextSheetId++}" r:id="$relationId"/>',
      );
      relationshipEntries.write(
        '<Relationship Id="$relationId" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/$fileName"/>',
      );
      contentTypeEntries.write(
        '<Override PartName="/xl/worksheets/$fileName" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
      );

      String textCell(String ref, String value) =>
          '<c r="$ref" t="inlineStr"><is><t xml:space="preserve">${_esc(value)}</t></is></c>';
      final rows = <String>[
        '<row r="1">${textCell('A1', 'DATA TAMBAHAN H${entry.key + 1}')}</row>',
        '<row r="3">${textCell('A3', 'Bagian')}${textCell('B3', 'No')}${textCell('C3', 'Uraian')}</row>',
      ];
      var row = 4;
      for (var i = 0; i < overflowTools.length; i++) {
        rows.add(
          '<row r="$row">${textCell('A$row', 'Alat')}${textCell('B$row', '${i + 8}')}${textCell('C$row', overflowTools[i])}</row>',
        );
        row++;
      }
      for (var i = 0; i < overflowActs.length; i++) {
        rows.add(
          '<row r="$row">${textCell('A$row', 'Kegiatan')}${textCell('B$row', '${i + 7}')}${textCell('C$row', overflowActs[i].text)}</row>',
        );
        row++;
      }
      final worksheet = '''
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:C${row - 1}"/>
<sheetViews><sheetView workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols><col min="1" max="1" width="18" customWidth="1"/><col min="2" max="2" width="8" customWidth="1"/><col min="3" max="3" width="90" customWidth="1"/></cols>
<sheetData>${rows.join()}</sheetData>
</worksheet>
''';
      files['xl/worksheets/$fileName'] = _utf8Bytes(worksheet);
    }

    if (sheetEntries.isEmpty) return;
    workbook = workbook.replaceFirst('</sheets>', '$sheetEntries</sheets>');
    relationships = relationships.replaceFirst(
      '</Relationships>',
      '$relationshipEntries</Relationships>',
    );
    contentTypes = contentTypes.replaceFirst(
      '</Types>',
      '$contentTypeEntries</Types>',
    );
    files['xl/workbook.xml'] = _utf8Bytes(workbook);
    files['xl/_rels/workbook.xml.rels'] = _utf8Bytes(relationships);
    files['[Content_Types].xml'] = _utf8Bytes(contentTypes);
  }

  /// [template] bytes template.xlsx, [cfg] isi config.json, [project] Project.toJson(),
  /// [photoDir] folder berisi `<slotId>.jpg`.
  /// Jika [singleDayIndex] diisi (0..6), hanya sheet hari tersebut yang disertakan.
  static Uint8List build(
    Uint8List template,
    Map<String, dynamic> cfg,
    Map<String, dynamic> project,
    String photoDir, {
    int? singleDayIndex,
    int exportMaxWidth = 1920,
    int exportJpegQuality = 92,
    int? maxFileBytes,
  }) {
    final zip = ZipDecoder().decodeBytes(template);
    final baseFiles = <String, List<int>>{};
    final compressFlags = <String, bool>{};
    for (final f in zip.files) {
      if (f.isFile) {
        baseFiles[f.name] = f.content as List<int>;
        compressFlags[f.name] = !f.name.startsWith('xl/media/');
      }
    }
    final days = (project['days'] as List)
        .map((e) => DayReport.fromJson(e as Map<String, dynamic>))
        .toList();
    final mulai = DateTime.parse(project['mulai']);

    final slotPhotoPaths = <String, String>{};
    final overflowDays = <int, DayReport>{};
    final sheets = cfg['sheets'] as List;
    for (var i = 0; i < sheets.length && i < days.length; i++) {
      if (singleDayIndex != null && i != singleDayIndex) continue;
      if (days[i].tools.length > _templateToolRows ||
          days[i].acts.length > _templateActivityRows) {
        overflowDays[i] = days[i];
      }
      final sh = sheets[i] as Map<String, dynamic>;
      final path = sh['path'] as String;
      final xml = _utf8(baseFiles[path]!);
      final date = DateTime(mulai.year, mulai.month, mulai.day + i);

      final baseSlots = (sh['slots'] as List)
          .map((e) => Slot.fromJson(e as Map<String, dynamic>))
          .toList();
      final activeSlots =
          _resolveActiveSlots(baseSlots, sh['name'] as String, project);

      baseFiles[path] = _utf8Bytes(_fillSheet(
        xml,
        (sh['pages'] as List).cast<int>(),
        days[i],
        date,
        i,
        project,
        baseSlots,
        activeSlots,
      ));

      _applySignaturesAndDrawings(
          baseFiles, i + 1, project, photoDir, baseSlots, activeSlots);

      for (final slot in activeSlots) {
        final photoPath = '$photoDir/${slot.id}.jpg';
        if (File(photoPath).existsSync()) {
          slotPhotoPaths[slot.media] = photoPath;
          compressFlags[slot.media] = false;
        }
      }
    }

    if (singleDayIndex != null) {
      _pruneOtherSheets(baseFiles, sheets, singleDayIndex);
    }
    _appendOverflowSheets(baseFiles, overflowDays);

    // Excel menghitung ulang semua rumus saat file dibuka.
    var wb = _utf8(baseFiles['xl/workbook.xml']!);
    wb = wb.replaceFirstMapped(
        RegExp(r'<calcPr([^>]*?)/>'),
        (m) =>
            '<calcPr${m.group(1)!.replaceAll(RegExp(r'\s*fullCalcOnLoad="[^"]*"'), '')} fullCalcOnLoad="1"/>');
    baseFiles['xl/workbook.xml'] = _utf8Bytes(wb);

    // Perbarui judul dokumen di sharedStrings.xml dan bersihkan karakter ilegal
    if (baseFiles.containsKey('xl/sharedStrings.xml')) {
      var ss = _utf8(baseFiles['xl/sharedStrings.xml']!);
      ss = ss.replaceAll(
        '<si><t>LAPORAN HARIAN</t></si>',
        '<si><t>DOKUMENTASI PEKERJAAN HARIAN</t></si>',
      );
      ss = ss.replaceAll('<t> </t>', '<t xml:space="preserve"> </t>');
      ss = ss.replaceAllMapped(
        RegExp(r'<t>( +|\s+[^<]*|[^<]*\s+)</t>'),
        (m) => '<t xml:space="preserve">${m.group(1)}</t>',
      );
      ss = ss.replaceAll(RegExp(r'[\x00-\x08\x0B\x0C\x0E-\x1F]'), ' ');
      baseFiles['xl/sharedStrings.xml'] = _utf8Bytes(ss);
    }

    return buildExportWithinMaxBytes(
      maxFileBytes: maxFileBytes,
      estimatedOverheadBytes: singleDayIndex != null ? 240 * 1024 : 520 * 1024,
      buildWithBudget: (photoBudgetBytes) {
        final packed = encodeExportPhotosWithBudget(
          keyToFilePath: slotPhotoPaths,
          desiredMaxWidth: exportMaxWidth,
          desiredQuality: exportJpegQuality,
          photoBudgetBytes: photoBudgetBytes,
        );
        final files = <String, List<int>>{
          ...baseFiles,
          for (final e in packed.photos.entries) e.key: e.value,
        };
        final out = Archive();
        // [Content_Types].xml harus di depan.
        final ct = files.remove('[Content_Types].xml')!;
        out.addFile(ArchiveFile('[Content_Types].xml', ct.length, ct));
        for (final n in files.keys.toList()) {
          final b = files.remove(n)!;
          final af = ArchiveFile(n, b.length, b);
          if (compressFlags[n] == false) af.compress = false;
          out.addFile(af);
        }
        return (
          docBytes: Uint8List.fromList(ZipEncoder().encode(out)!),
          photoBytesUsed: packed.totalBytes,
        );
      },
    );
  }
}

String _utf8(List<int> b) => const Utf8Decoder().convert(b);
List<int> _utf8Bytes(String s) {
  final clean = s.replaceAll(RegExp(r'[\x00-\x08\x0B\x0C\x0E-\x1F]'), ' ');
  return const Utf8Encoder().convert(clean);
}
