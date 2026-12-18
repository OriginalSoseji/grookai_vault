import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/scanner_v5/scanner_camera_session.dart';

Future<String> observe(String action) async {
  final started = Completer<void>();
  final first = Completer<int>();
  final trace = <String>[];
  var opens = 0;
  final session = ScannerCameraSession<int>(
    create: () async {
      opens++;
      trace.add('open$opens');
      if (opens == 1) {
        started.complete();
        return first.future;
      }
      return opens;
    },
    release: (id) async => trace.add('release$id'),
  );
  Future<String> outcome(Future<void> pending) async {
    try {
      await pending;
      return 'ok';
    } on StateError catch (error) {
      if (error.message != 'denied') rethrow;
      return 'denied';
    }
  }

  final a = outcome(session.resume());
  await started.future;
  final b = outcome(session.resume());
  final pending = <Future<void>>[];
  if (action == 'replace') {
    pending.add(session.suspend());
    pending.add(session.resume());
    pending.add(session.resume());
  } else if (action == 'close') {
    pending.add(session.close());
  }
  first.completeError(StateError('denied'));
  final results = await Future.wait([a, b]);
  await Future.wait(pending);
  trace.add(results.join('/'));
  trace.add('before=${session.current}');
  await Future.wait([session.resume(), session.resume()]);
  trace.add('after=${session.current}');
  await session.close();
  await session.close();
  trace.add('closed=${session.current}');
  return trace.join(',');
}

void main() {
  test('duplicate opens share failure and allow one retry', () async {
    expect(
      await observe('retry'),
      'open1,denied/denied,before=null,open2,after=2,release2,closed=null',
    );
  });
  test('old failure cannot invalidate a queued replacement', () async {
    expect(
      await observe('replace'),
      'open1,open2,denied/denied,before=2,after=2,release2,closed=null',
    );
  });
  test('close suppresses retry after in-flight failure', () async {
    expect(
      await observe('close'),
      'open1,denied/denied,before=null,after=null,closed=null',
    );
  });
}
