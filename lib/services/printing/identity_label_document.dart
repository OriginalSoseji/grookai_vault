import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'p21_label.dart';
import 'identity_label_raster.dart';

enum IdentityLabelFormat {
  p21('P21 · 14 × 40 mm', 40, 14),
  munbyn('Munbyn · 102 × 152 mm', 102, 152);

  const IdentityLabelFormat(this.label, this.widthMm, this.heightMm);
  final String label;
  final double widthMm, heightMm;
  PdfPageFormat get page => PdfPageFormat(
    widthMm * PdfPageFormat.mm,
    heightMm * PdfPageFormat.mm,
    marginAll: 0,
  );
}

/// Reusable physical identity only. No seller-price or condition inputs exist.
Future<Uint8List> buildIdentityLabelDocument(
  List<P21LabelContent> labels,
  IdentityLabelFormat format,
) async {
  if (labels.isEmpty ||
      labels.length > 50 ||
      labels.map((label) => label.qrUri.toString()).toSet().length !=
          labels.length) {
    throw const FormatException('Choose between 1 and 50 physical copies.');
  }
  final document = pw.Document();
  for (final content in labels) {
    if (format == IdentityLabelFormat.p21) {
      final rendered = await P21Label.render(content);
      // Preserve the printer's actual one-bit dots. A small RGB image can
      // acquire gray QR edges when a PDF viewer resamples its placement.
      document.addPage(_nativeP21Page(rendered, format.page));
    } else {
      final raster = await IdentityLabelRaster.render(content);
      final image = pw.MemoryImage(raster);
      document.addPage(
        pw.Page(
          pageFormat: format.page,
          build: (_) => pw.Center(
            child: pw.Image(
              image,
              width: IdentityLabelRaster.width / 203 * 25.4 * PdfPageFormat.mm,
              height:
                  IdentityLabelRaster.height / 203 * 25.4 * PdfPageFormat.mm,
            ),
          ),
        ),
      );
    }
  }
  return document.save();
}

pw.Page _nativeP21Page(P21Label label, PdfPageFormat format) {
  const pointsPerDot = PdfPageFormat.inch / 203;
  final width = P21Label.feedDots * pointsPerDot;
  final height = P21Label.headDots * pointsPerDot;
  final left =
      ((format.width / pointsPerDot - P21Label.feedDots) / 2).round() *
      pointsPerDot;
  final top =
      ((format.height / pointsPerDot - P21Label.headDots) / 2).round() *
      pointsPerDot;

  bool isBlack(int x, int y) {
    // Invert packLandscape's counterclockwise printer-feed rotation.
    final row = P21Label.feedDots - 1 - x;
    final byte = label.bitmap[row * (P21Label.headDots ~/ 8) + y ~/ 8];
    return byte & (128 >> (y % 8)) == 0;
  }

  return pw.Page(
    pageFormat: format,
    build: (_) => pw.SizedBox(
      width: format.width,
      height: format.height,
      child: pw.Stack(
        children: [
          pw.Positioned(
            left: left,
            top: top,
            child: pw.CustomPaint(
              size: PdfPoint(width, height),
              painter: (canvas, _) {
                canvas.setFillColor(PdfColors.black);
                for (var y = 0; y < P21Label.headDots; y++) {
                  var x = 0;
                  while (x < P21Label.feedDots) {
                    if (!isBlack(x, y)) {
                      x++;
                      continue;
                    }
                    final start = x++;
                    while (x < P21Label.feedDots && isBlack(x, y)) {
                      x++;
                    }
                    canvas.drawRect(
                      start * pointsPerDot,
                      (P21Label.headDots - 1 - y) * pointsPerDot,
                      (x - start) * pointsPerDot,
                      pointsPerDot,
                    );
                  }
                }
                canvas.fillPath();
              },
            ),
          ),
        ],
      ),
    ),
  );
}
