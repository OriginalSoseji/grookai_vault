// Targeted component lifecycle proof with explicit unit-only Auth/row adapters.
// This is not GoTrue signature,physical device or production acceptance.
import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:grookai_vault/screens/vault/collector_workspace_screen.dart';
import 'package:grookai_vault/services/gvvi/vendor_pricing_workspace_service.dart';

const ownerA = '11111111-1111-4111-8111-111111111111';
const ownerB = '22222222-2222-4222-8222-222222222222';
const row = VendorPricingWorkspaceRow(
  instanceId: 'private-a-copy',
  gvviId: 'GVVI-PRIVATE-A-000001',
  vaultItemId: 'private-a-bucket',
  cardPrintId: 'private-parent',
  gvId: 'GV-PK-FIXTURE-1',
  name: 'Private A card',
  displayName: 'Private A card',
  number: '1',
  printingLabel: 'Holofoil',
  conditionLabel: 'LP',
  intent: 'hold',
  isGraded: false,
  marketPrice: 8.37,
  askingPrice: null,
  currency: 'USD',
  sectionIds: {},
);

class Service extends VendorPricingWorkspaceService {
  Service({this.pending});
  final Completer<VendorPricingWorkspaceData>? pending;
  int writes = 0, loads = 0;
  @override
  Future<VendorPricingWorkspaceData> load() async {
    loads++;
    if (pending != null) return pending!.future;
    return const VendorPricingWorkspaceData(rows: [row], sections: []);
  }

  @override
  Future<void> disposeCopy({
    required VendorPricingWorkspaceRow row,
    required VendorDispositionSubmission submission,
  }) async {
    writes++;
  }
}

Future<void> signIn(String owner) async {
  await Supabase.instance.client.auth.signInWithPassword(
    email: owner == ownerA ? 'a@example.invalid' : 'b@example.invalid',
    password: 'unit-only',
  );
}

Future<void> show(WidgetTester tester, Service service) async {
  tester.view.physicalSize = const Size(384, 1000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(home: CollectorWorkspaceScreen(service: service)),
  );
  await tester.pumpAndSettle();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await Supabase.initialize(
      url: 'http://127.0.0.1:1',
      publishableKey: 'unit-only',
      authOptions: const FlutterAuthClientOptions(
        autoRefreshToken: false,
        detectSessionInUri: false,
      ),
      httpClient: MockClient((req) async {
        if (req.url.path == '/auth/v1/token') {
          final email = jsonDecode(req.body)['email'];
          final id = email == 'a@example.invalid' ? ownerA : ownerB;
          final payload = base64Url
              .encode(utf8.encode(jsonEncode({'exp': 4000000000, 'sub': id})))
              .replaceAll('=', '');
          return http.Response(
            jsonEncode({
              'access_token': 'e30.$payload.unit-only',
              'refresh_token': 'unit-only',
              'expires_in': 3600,
              'token_type': 'bearer',
              'user': {
                'id': id,
                'email': email,
                'aud': 'authenticated',
                'created_at': '2026-12-03T00:00:00Z',
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (req.url.path == '/auth/v1/logout') return http.Response('', 204);
        throw StateError(
          'No real network or data request admitted: ${req.method} ${req.url.path}',
        );
      }),
    );
  });
  tearDownAll(() => Supabase.instance.dispose());
  setUp(() async {
    await Supabase.instance.client.auth.signOut(scope: SignOutScope.local);
    await signIn(ownerA);
  });
  testWidgets('normal owner keeps exact copy selection without data mutation', (
    tester,
  ) async {
    final service = Service();
    await show(tester, service);
    expect(find.text('Private A card'), findsWidgets);
    await tester.tap(find.byType(CheckboxListTile));
    await tester.pump();
    expect(find.textContaining('1 selected'), findsWidgets);
    expect(service.writes, 0);
    expect(tester.takeException(), isNull);
  });
  testWidgets('account replacement hides the prior private copy and actions', (
    tester,
  ) async {
    final service = Service();
    await show(tester, service);
    await tester.runAsync(() => signIn(ownerB));
    await tester.pumpAndSettle();
    expect(find.text('Private A card'), findsNothing);
    expect(find.textContaining('GVVI-PRIVATE-A'), findsNothing);
    expect(find.text('Sold / Traded'), findsNothing);
    expect(service.writes, 0);
    expect(tester.takeException(), isNull);
  });
  testWidgets('sign out hides private copy even when mounted as a route', (
    tester,
  ) async {
    await show(tester, Service());
    await tester.runAsync(
      () => Supabase.instance.client.auth.signOut(scope: SignOutScope.local),
    );
    await tester.pumpAndSettle();
    expect(find.text('Private A card'), findsNothing);
    expect(find.text('Review bulk intent'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  testWidgets('late prior-owner load cannot repopulate the workspace', (
    tester,
  ) async {
    final pending = Completer<VendorPricingWorkspaceData>();
    final service = Service(pending: pending);
    tester.view.physicalSize = const Size(384, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(home: CollectorWorkspaceScreen(service: service)),
    );
    await tester.pump();
    await tester.runAsync(() => signIn(ownerB));
    await tester.pump();
    pending.complete(
      const VendorPricingWorkspaceData(rows: [row], sections: []),
    );
    await tester.pumpAndSettle();
    expect(find.text('Private A card'), findsNothing);
    expect(service.loads, 1);
    expect(service.writes, 0);
    expect(tester.takeException(), isNull);
  });
  testWidgets('account replacement closes prior-owner disposition sheet', (
    tester,
  ) async {
    final service = Service();
    await show(tester, service);
    await tester.tap(find.byType(CheckboxListTile));
    await tester.pump();
    await tester.tap(find.text('Sold / Traded'));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('vendor_disposition_sale_price')),
      findsOneWidget,
    );
    await tester.runAsync(() => signIn(ownerB));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('vendor_disposition_sale_price')),
      findsNothing,
    );
    expect(find.textContaining('GVVI-PRIVATE-A'), findsNothing);
    expect(service.writes, 0);
    expect(tester.takeException(), isNull);
  });
}
