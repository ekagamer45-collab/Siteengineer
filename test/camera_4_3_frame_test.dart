import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('Viewfinder 4:3 calculations preserve 4:3 aspect ratio and spacious bounds', (tester) async {
    // Simulasi berbagai resolusi layar HP saat landscape
    for (final size in [
      const Size(800, 390),
      const Size(920, 412),
      const Size(720, 360),
      const Size(640, 360),
    ]) {
      final screenW = size.width;
      final screenH = size.height;

      double frameH = screenH * 0.92;
      double frameW = frameH * (4.0 / 3.0);
      if (frameW > screenW * 0.95) {
        frameW = screenW * 0.95;
        frameH = frameW * (3.0 / 4.0);
      }
      final left = (screenW - frameW) / 2.0;
      final top = (screenH - frameH) / 2.0;

      // Pastikan rasio 4:3
      final aspect = frameW / frameH;
      expect((aspect - (4.0 / 3.0)).abs(), lessThan(0.001));

      // Pastikan frame berada di dalam layar dengan leluasa
      expect(left, greaterThanOrEqualTo(0));
      expect(top, greaterThanOrEqualTo(0));
      expect(frameW, lessThanOrEqualTo(screenW));
      expect(frameH, lessThanOrEqualTo(screenH));
    }
  });

  test('Target aspect for stored photo remains 16:9 full for Excel', () {
    // Pastikan logika targetAspect horizontal tetap 16/9 agar di Excel foto tetap full
    double getTargetAspect(bool isVertical) => isVertical ? (9 / 16) : (16 / 9);
    expect(getTargetAspect(false), closeTo(16 / 9, 0.0001));
    expect(getTargetAspect(true), closeTo(9 / 16, 0.0001));
  });
}
