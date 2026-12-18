import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:laporan_harian/avatar_widget.dart';
import 'package:laporan_harian/store.dart' show CropRect;

void main() {
  test('avatar thumbnail honors the crop selected in the preview', () {
    final source = img.Image(width: 400, height: 200);
    img.fillRect(
      source,
      x1: 0,
      y1: 0,
      x2: 199,
      y2: 199,
      color: img.ColorRgb8(220, 20, 20),
    );
    img.fillRect(
      source,
      x1: 200,
      y1: 0,
      x2: 399,
      y2: 199,
      color: img.ColorRgb8(20, 20, 220),
    );
    final raw = Uint8List.fromList(img.encodeJpg(source, quality: 100));

    final cropped = img.decodeImage(
      base64Decode(
        encodeAvatarThumbnail(
          raw,
          crop: const CropRect(
            left: 0.5,
            top: 0,
            width: 0.5,
            height: 1,
          ),
        ),
      ),
    )!;

    expect(cropped.getPixel(160, 160).b, greaterThan(180));
    expect(cropped.getPixel(160, 160).r, lessThan(60));
  });
}
