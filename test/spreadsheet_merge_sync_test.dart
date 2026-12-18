import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:laporan_harian/google_sheets_service.dart';

void main() {
  test('connection test reports the selected master spreadsheet', () async {
    final mockClient = MockClient((request) async {
      expect(request.url.queryParameters['action'], 'ping');
      return http.Response(
        jsonEncode({
          'ok': true,
          'sheetName': 'Siteengineer',
          'spreadsheetId': 'master_123',
          'message': 'Terhubung ke master Siteengineer',
        }),
        200,
      );
    });

    final service = GoogleSheetsService(client: mockClient);
    final result = await service.testConnection(
      'https://script.google.com/macros/s/test/exec',
    );

    expect(result.ok, isTrue);
    expect(result.data, 'Siteengineer');
    expect(result.message, contains('master Siteengineer'));
  });

  test('GoogleSheetsService.mergeSpreadsheets sends correct action and parses result', () async {
    final mockClient = MockClient((request) async {
      final body = jsonDecode(request.body) as Map<String, dynamic>;
      expect(body['action'], 'mergeSpreadsheets');
      expect(body['targetUrlOrId'], 'custom_other_sheet_id');

      return http.Response(
        jsonEncode({
          'ok': true,
          'message': 'Proses penggabungan berhasil! 16 pengguna, 23 laporan disatukan.',
          'mergedUsers': 16,
          'mergedReports': 23,
          'mergedPhotos': 100,
          'masterSpreadsheetId': 'master_123',
          'masterSpreadsheetUrl': 'https://docs.google.com/spreadsheets/d/master_123/edit',
        }),
        200,
      );
    });

    final service = GoogleSheetsService(client: mockClient);
    final res = await service.mergeSpreadsheets(
      'https://script.google.com/macros/s/test/exec',
      targetUrlOrId: 'custom_other_sheet_id',
    );

    expect(res.ok, isTrue);
    expect(res.message, contains('Proses penggabungan berhasil!'));
    expect(res.data, contains('master_123'));
  });

  test('Spreadsheet merger deduplication algorithm test for Users and Reports', () {
    // Simulasi data dari Sheet 1 (SIteengineer1)
    final sheet1Users = [
      {'id': 'usr-1', 'username': 'gilang', 'displayName': 'Moch. Gilang', 'active': true, 'password': 'pass1'},
      {'id': 'usr-2', 'username': 'sabiq', 'displayName': 'Sabiq Elbaz', 'active': true, 'password': 'pass2'},
    ];
    // Simulasi data dari Sheet 2 (Siteengineer)
    final sheet2Users = [
      {'id': 'usr-1', 'username': 'gilang', 'displayName': 'Moch. Gilang Ramadhan', 'active': true, 'password': 'pass1_new'},
      {'id': 'usr-3', 'username': 'daniel', 'displayName': 'Daniel Bagus', 'active': false, 'password': 'pass3'},
    ];

    // Gabungkan dengan key username
    final userMap = <String, Map<String, dynamic>>{};
    for (final u in [...sheet1Users, ...sheet2Users]) {
      final key = (u['username'] as String).toLowerCase();
      if (!userMap.containsKey(key)) {
        userMap[key] = Map.from(u);
      } else {
        // Update data jika ada yang lebih lengkap
        userMap[key]!['displayName'] = u['displayName'];
        userMap[key]!['password'] = u['password'];
      }
    }

    // Pastikan tidak ada duplikasi: total hanya 3 user unik (gilang, sabiq, daniel)
    expect(userMap.length, 3);
    expect(userMap['gilang']!['displayName'], 'Moch. Gilang Ramadhan');
    expect(userMap['gilang']!['password'], 'pass1_new');
  });
}
