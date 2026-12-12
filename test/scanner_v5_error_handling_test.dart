import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/screens/scanner_v5/scan_capture_v5_screen.dart';
import 'package:grookai_vault/services/scanner_v5/scanner_v5_identity_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image/image.dart' as img;

void main() {
  test(
    'scanner sign-in recovery opens Accounts and preserves the scan',
    () async {
      var openedAccount = false;
      final snackBar = scannerV5SignInRequiredSnackBar(
        onOpenAccountHub: () async => openedAccount = true,
      );

      expect(
        (snackBar.content as Text).data,
        'Sign in to save this card. Your scan will stay here.',
      );
      expect(snackBar.duration, const Duration(seconds: 8));
      expect(snackBar.action?.label, 'Open Account');
      snackBar.action!.onPressed();
      await Future<void>.delayed(Duration.zero);
      expect(openedAccount, isTrue);
    },
  );

  group('Scanner V5 identity service failures', () {
    for (final stallBody in [false, true]) {
      testWidgets(
        '18-second scanner timeout aborts ${stallBody ? 'response body' : 'upload'} and permits a fresh retry',
        (tester) async {
          final client = _AbortRecordingScannerClient(stallBody: stallBody);
          final service = ScannerV5IdentityService(
            client: client,
            endpoint: 'https://scanner.example.com/scanner-v5/identify',
          );
          addTearDown(client.close);
          addTearDown(service.dispose);
          final bytes = Uint8List.fromList([1, 2, 3]);
          final timedOut = expectLater(
            service.identify(bytes),
            throwsA(isA<TimeoutException>()),
          );
          await tester.pump();
          expect(client.requests, hasLength(1));
          expect(client.requests.single.method, 'POST');
          expect(client.requests.single.headers['content-type'], 'image/jpeg');
          expect((client.requests.single as http.Request).bodyBytes, bytes);
          await tester.pump(const Duration(seconds: 17));
          expect(client.aborts, 0);
          await tester.pump(const Duration(seconds: 1));
          await timedOut;
          expect(
            client.aborts,
            1,
            reason: 'Timeout must cancel the underlying request',
          );
          expect(
            client.closed,
            isFalse,
            reason: 'Do not close a borrowed client',
          );
          final retry = service.identify(bytes);
          await tester.pump();
          expect((await retry).mode, 'unreadable');
          expect(client.requests, hasLength(2));
          expect(
            client.aborts,
            1,
            reason: 'The old timeout cannot cancel the retry',
          );
          service.dispose();
          expect(client.closed, isFalse);
        },
      );
    }

    test(
      'TLS rejection stays strict and exposes safe recovery guidance',
      () async {
        var requests = 0;
        final service = ScannerV5IdentityService(
          endpoint: 'https://scanner.example.com/scanner-v5/identify',
          client: MockClient((_) async {
            requests++;
            throw const HandshakeException('private certificate details');
          }),
        );
        addTearDown(service.dispose);
        await expectLater(
          service.identify(Uint8List.fromList([1, 2, 3])),
          throwsA(isA<ScannerV5SecureConnectionException>()),
        );
        expect(requests, 1);
        final error = const ScannerV5SecureConnectionException(
          'https://private-host.example',
          cause: HandshakeException('private certificate details'),
        );
        final copy = scannerV5UserFacingError(error);
        expect(copy.message, contains('choose the card manually'));
        expect(copy.message, isNot(contains('private')));
        expect(scannerV5ErrorType(error), 'tls');
      },
    );
    test('defaults to the public scanner endpoint when unconfigured', () {
      final service = ScannerV5IdentityService(
        client: MockClient((_) async {
          fail('default endpoint check should not send a request');
        }),
      );

      expect(service.endpoint, scannerV5DefaultIdentifyEndpoint);
    });

    test('maps transport failures to ScannerV5UnreachableException', () async {
      final service = ScannerV5IdentityService(
        endpoint: 'https://scanner.example.com/scanner-v5/identify',
        client: MockClient((request) {
          throw http.ClientException('connection refused', request.url);
        }),
      );

      await expectLater(
        service.identify(Uint8List.fromList(const [1, 2, 3])),
        throwsA(isA<ScannerV5UnreachableException>()),
      );
    });

    test('maps non-2xx responses to ScannerV5HttpException', () async {
      final service = ScannerV5IdentityService(
        endpoint: 'https://scanner.example.com/scanner-v5/identify',
        client: MockClient(
          (_) async => http.Response('temporarily unavailable', 503),
        ),
      );

      await expectLater(
        service.identify(Uint8List.fromList(const [1, 2, 3])),
        throwsA(
          isA<ScannerV5HttpException>().having(
            (error) => error.statusCode,
            'statusCode',
            503,
          ),
        ),
      );
    });

    test('maps malformed JSON to ScannerV5ProtocolException', () async {
      final service = ScannerV5IdentityService(
        endpoint: 'https://scanner.example.com/scanner-v5/identify',
        client: MockClient((_) async => http.Response('not json', 200)),
      );

      await expectLater(
        service.identify(Uint8List.fromList(const [1, 2, 3])),
        throwsA(isA<ScannerV5ProtocolException>()),
      );
    });
  });

  group('Scanner V5 user-facing error copy', () {
    test('uses honest copy for typed failures', () {
      expect(
        scannerV5UserFacingError(
          const ScannerV5UnreachableException('https://scanner.example.com'),
        ).title,
        'Scanner offline',
      );
      expect(
        scannerV5UserFacingError(
          const ScannerV5HttpException(
            endpoint: 'https://scanner.example.com',
            statusCode: 503,
          ),
        ).message,
        'Scanner service error — try again in a moment.',
      );
      expect(
        scannerV5UserFacingError(
          const ScannerV5ProtocolException('https://scanner.example.com'),
        ).message,
        'Scanner returned an unexpected response.',
      );
      expect(
        scannerV5UserFacingError(TimeoutException('slow')).message,
        'Scanner took too long. Check your connection and try again.',
      );
    });

    test('catch-path error copy never blames glare', () {
      final errors = <Object>[
        const ScannerV5UnreachableException('https://scanner.example.com'),
        const ScannerV5HttpException(
          endpoint: 'https://scanner.example.com',
          statusCode: 503,
        ),
        const ScannerV5ProtocolException('https://scanner.example.com'),
        TimeoutException('slow'),
        StateError('unexpected'),
      ];

      for (final error in errors) {
        final copy = scannerV5UserFacingError(error);
        expect(copy.title.toLowerCase(), isNot(contains('glare')));
        expect(copy.message.toLowerCase(), isNot(contains('glare')));
      }
    });
  });

  group('Scanner V5 endpoint startup guard', () {
    test('flags local-only endpoints for physical-device builds', () {
      expect(
        scannerV5EndpointNotConfiguredForDevice(
          endpoint: 'http://127.0.0.1:8795/scanner-v5/identify',
          isPhysicalDevice: true,
        ),
        isTrue,
      );
      expect(
        scannerV5EndpointNotConfiguredForDevice(
          endpoint: 'http://10.0.2.2:8795/scanner-v5/identify',
          isPhysicalDevice: true,
        ),
        isTrue,
      );
      expect(
        scannerV5EndpointNotConfiguredForDevice(
          endpoint:
              'https://scanner-identity.grookaivault.com/scanner-v5/identify',
          isPhysicalDevice: true,
        ),
        isFalse,
      );
      expect(
        scannerV5EndpointNotConfiguredForDevice(
          endpoint: 'http://127.0.0.1:8795/scanner-v5/identify',
          isPhysicalDevice: false,
        ),
        isFalse,
      );
    });
  });

  group('Scanner V5 photo import preparation', () {
    test('keeps imported gallery photos uncropped and upload sized', () {
      final source = img.Image(width: 2400, height: 1600);
      final sourceBytes = Uint8List.fromList(img.encodeJpg(source));

      final preparedBytes = scannerV5PrepareImportedPhotoForUpload(sourceBytes);
      final prepared = img.decodeImage(preparedBytes);

      expect(prepared, isNotNull);
      expect(prepared!.width, 1200);
      expect(prepared.height, 800);
    });
  });
}

class _AbortRecordingScannerClient extends http.BaseClient {
  _AbortRecordingScannerClient({required this.stallBody});

  final bool stallBody;
  final requests = <http.BaseRequest>[];
  final _headers = Completer<http.StreamedResponse>();
  final _body = StreamController<List<int>>();
  var aborts = 0;
  var closed = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    requests.add(request);
    if (requests.length > 1) {
      return Future.value(
        http.StreamedResponse(
          Stream.value(
            utf8.encode('{"ok":true,"mode":"unreadable","candidates":[]}'),
          ),
          200,
        ),
      );
    }
    if (request is http.Abortable) {
      request.abortTrigger?.then((_) {
        aborts++;
        final error = http.RequestAbortedException(request.url);
        if (stallBody) {
          _body.addError(error);
          unawaited(_body.close());
        } else {
          _headers.completeError(error);
        }
      });
    }
    return stallBody
        ? Future.value(http.StreamedResponse(_body.stream, 200))
        : _headers.future;
  }

  @override
  void close() {
    closed = true;
    if (stallBody && !_body.isClosed) unawaited(_body.close());
  }
}
