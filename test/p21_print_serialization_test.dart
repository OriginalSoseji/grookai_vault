import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/printing/p21_label.dart';
import 'package:grookai_vault/services/printing/p21_printer_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<String> _send(P21PrinterService printer) async {
  try {
    await printer.printLabel(
      P21Label(previewPng: Uint8List(0), bitmap: Uint8List(3408)),
    );
    return 'sent';
  } on PlatformException catch (error) {
    return error.code;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('grookai/p21');
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  const key = 'p21_last_print_v1';

  for (final interrupted in [false, true]) {
    test('receipt stays bound to active label interrupted=$interrupted', () async {
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final entered = Completer<void>();
      final release = Completer<void>();
      var calls = 0;
      messenger.setMockMethodCallHandler(channel, (call) async {
        if (call.method != 'printLabel') throw StateError('unexpected RPC');
        calls++;
        if (calls == 1) {
          entered.complete();
          await release.future;
          if (interrupted) throw PlatformException(code: 'disconnected');
        }
        return null;
      });
      try {
        final first = _send(const P21PrinterService());
        await entered.future;
        final active = prefs.getString(key)!;
        final original = jsonDecode(active) as Map<String, dynamic>;
        final other = await _send(const P21PrinterService());
        final intact = prefs.getString(key) == active;
        release.complete();
        final outcome = await first;
        final last = jsonDecode(prefs.getString(key)!) as Map<String, dynamic>;
        final same = original['id'] == last['id'] && original['state'] == 'started';
        final state = interrupted ? 'failed' : 'sent';
        final code = interrupted ? 'disconnected' : 'sent';
        expect(
          '$other/$intact/$calls/$outcome/$same/${last["state"]}',
          'busy/true/1/$code/true/$state',
        );
      } finally {
        if (!release.isCompleted) release.complete();
        messenger.setMockMethodCallHandler(channel, null);
      }
    });
  }
  test('only an explicit next label follows a failed send', () async {
    SharedPreferences.setMockInitialValues({});
    var calls = 0;
    messenger.setMockMethodCallHandler(channel, (call) async {
      if (++calls == 1) throw PlatformException(code: 'disconnected');
      return null;
    });
    try {
      const service = P21PrinterService();
      final failed = await _send(service);
      final before = calls;
      final next = await _send(service);
      expect('$failed/$before/$next/$calls', 'disconnected/1/sent/2');
    } finally {
      messenger.setMockMethodCallHandler(channel, null);
    }
  });
}
