import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:http/http.dart' as http;

const scannerV5DefaultIdentifyEndpoint =
    'https://scanner-identity.grookaivault.com/scanner-v5/identify';

class ScannerV5IdentityService {
  ScannerV5IdentityService({http.Client? client, String? endpoint})
    : _client = client ?? http.Client(),
      _ownsClient = client == null,
      endpoint = endpoint ?? _resolveEndpoint();

  final http.Client _client;
  final bool _ownsClient;
  final String endpoint;

  void dispose() {
    if (_ownsClient) _client.close();
  }

  Future<ScannerV5IdentifyResult> identify(Uint8List imageBytes) async {
    final uri = Uri.parse(endpoint);
    final abort = Completer<void>();
    final request =
        http.AbortableRequest('POST', uri, abortTrigger: abort.future)
          ..headers['content-type'] = 'image/jpeg'
          ..bodyBytes = imageBytes;
    late final http.Response response;
    try {
      response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 18));
    } on TimeoutException {
      // Future.timeout alone leaves the upload or response stream running.
      // Abort this request without closing a shared client or affecting a retry.
      abort.complete();
      rethrow;
    } on HandshakeException catch (error) {
      throw ScannerV5SecureConnectionException(endpoint, cause: error);
    } on SocketException catch (error) {
      throw ScannerV5UnreachableException(endpoint, cause: error);
    } on http.ClientException catch (error) {
      throw ScannerV5UnreachableException(endpoint, cause: error);
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ScannerV5HttpException(
        endpoint: endpoint,
        statusCode: response.statusCode,
        responseBody: response.body,
      );
    }

    try {
      final decoded = jsonDecode(response.body);
      if (decoded is! Map) {
        throw const FormatException('scanner_v5_response_not_object');
      }
      if (decoded['ok'] != true ||
          decoded['candidates'] is! List ||
          !const {
            'ocr_exact',
            'fused',
            'embedding_only',
            'unreadable',
          }.contains(decoded['mode'])) {
        throw const FormatException('scanner_v5_invalid_result');
      }
      final candidates = decoded['candidates'] as List;
      final uuid = RegExp(
        r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
      );
      if (candidates.any(
            (row) =>
                row is! Map ||
                row['card_id'] is! String ||
                !uuid.hasMatch(row['card_id'] as String),
          ) ||
          (decoded['mode'] == 'unreadable') != candidates.isEmpty) {
        throw const FormatException('scanner_v5_invalid_candidates');
      }
      return ScannerV5IdentifyResult.fromJson(
        Map<String, dynamic>.from(decoded),
      );
    } on FormatException catch (error) {
      throw ScannerV5ProtocolException(endpoint, cause: error);
    } on TypeError catch (error) {
      throw ScannerV5ProtocolException(endpoint, cause: error);
    }
  }

  static String _resolveEndpoint() {
    const compileTimeEndpoint = String.fromEnvironment(
      'SCANNER_V5_IDENTIFY_ENDPOINT',
    );
    if (compileTimeEndpoint.trim().isNotEmpty) {
      return _normalizeEndpoint(compileTimeEndpoint);
    }

    final envEndpoint = dotenv.isInitialized
        ? dotenv.maybeGet('SCANNER_V5_IDENTIFY_ENDPOINT') ??
              dotenv.maybeGet('SCANNER_V5_ENDPOINT')
        : null;
    final value = (envEndpoint ?? '').trim();
    if (value.isNotEmpty) {
      return _normalizeEndpoint(value);
    }
    return scannerV5DefaultIdentifyEndpoint;
  }

  static String _normalizeEndpoint(String value) {
    final normalized = value.trim();
    return normalized.endsWith('/identify')
        ? normalized
        : '${normalized.replaceFirst(RegExp(r'/$'), '')}/scanner-v5/identify';
  }
}

class ScannerV5IdentifyResult {
  const ScannerV5IdentifyResult({
    required this.ok,
    required this.mode,
    required this.candidates,
    required this.latencyMs,
    this.requestId,
    this.retakeHint,
    this.ocr,
    this.rectification,
    this.uploadDebugPath,
    this.rectifiedDebugPath,
    this.ocrDebugDir,
  });

  factory ScannerV5IdentifyResult.fromJson(Map<String, dynamic> json) {
    final rawCandidates = json['candidates'];
    final latency = json['latency_ms'] is Map
        ? Map<String, dynamic>.from(json['latency_ms'] as Map)
        : null;
    return ScannerV5IdentifyResult(
      ok: json['ok'] == true,
      mode: (json['mode'] ?? 'unknown').toString(),
      candidates: rawCandidates is List
          ? rawCandidates
                .whereType<Map>()
                .map(
                  (row) => ScannerV5Candidate.fromJson(
                    Map<String, dynamic>.from(row),
                  ),
                )
                .toList(growable: false)
          : const <ScannerV5Candidate>[],
      latencyMs:
          _numToDouble(latency?['total_ms']) ??
          _numToDouble(json['latency_ms']) ??
          0,
      requestId: _trimmedOrNull(json['request_id']),
      retakeHint: _trimmedOrNull(json['retake_hint']),
      ocr: json['ocr'] is Map
          ? Map<String, dynamic>.from(json['ocr'] as Map)
          : null,
      rectification: json['rectification'] is Map
          ? Map<String, dynamic>.from(json['rectification'] as Map)
          : null,
      uploadDebugPath: _trimmedOrNull(json['upload_debug_path']),
      rectifiedDebugPath: _trimmedOrNull(json['rectified_debug_path']),
      ocrDebugDir: _trimmedOrNull(json['ocr_debug_dir']),
    );
  }

  final bool ok;
  final String mode;
  final List<ScannerV5Candidate> candidates;
  final double latencyMs;
  final String? requestId;
  final String? retakeHint;
  final Map<String, dynamic>? ocr;
  final Map<String, dynamic>? rectification;
  final String? uploadDebugPath;
  final String? rectifiedDebugPath;
  final String? ocrDebugDir;

  Map<String, dynamic> toSessionJson() => <String, dynamic>{
    'ok': ok,
    'request_id': requestId,
    'mode': mode,
    'latency_ms': latencyMs,
    'retake_hint': retakeHint,
    'ocr': ocr,
    'rectification': rectification,
    'upload_debug_path': uploadDebugPath,
    'rectified_debug_path': rectifiedDebugPath,
    'ocr_debug_dir': ocrDebugDir,
    'candidates': candidates
        .map((candidate) => candidate.toSessionJson())
        .toList(growable: false),
  };
}

class ScannerV5Candidate {
  const ScannerV5Candidate({
    required this.id,
    required this.name,
    this.cardId,
    this.gvId,
    this.displayName,
    this.setCode,
    this.setName,
    this.number,
    this.variantKey,
    this.printedIdentityModifier,
    this.imageUrl,
    this.confidence,
    this.rank,
    this.distance,
    this.score,
    this.reason,
  });

  factory ScannerV5Candidate.fromJson(Map<String, dynamic> json) {
    final id =
        _trimmedOrNull(json['id']) ??
        _trimmedOrNull(json['gv_id']) ??
        _trimmedOrNull(json['card_id']) ??
        '';
    return ScannerV5Candidate(
      id: id,
      cardId: _trimmedOrNull(json['card_id']),
      gvId: _trimmedOrNull(json['gv_id']) ?? (id.startsWith('GV-') ? id : null),
      displayName: _trimmedOrNull(json['display_name']),
      name:
          _trimmedOrNull(json['display_name']) ??
          _trimmedOrNull(json['name']) ??
          'Unknown card',
      setCode: _trimmedOrNull(json['set_code']) ?? _trimmedOrNull(json['set']),
      setName: _trimmedOrNull(json['set_name']),
      number: _trimmedOrNull(json['number']),
      variantKey: _trimmedOrNull(json['variant_key']),
      printedIdentityModifier: _trimmedOrNull(
        json['printed_identity_modifier'],
      ),
      imageUrl: _trimmedOrNull(json['image_url']),
      confidence: _numToDouble(json['confidence']),
      rank: _numToInt(json['rank']),
      distance: _numToDouble(json['distance']),
      score: _numToDouble(json['score']),
      reason: _trimmedOrNull(json['reason']),
    );
  }

  final String id;
  final String? cardId;
  final String? gvId;
  final String? displayName;
  final String name;
  final String? setCode;
  final String? setName;
  final String? number;
  final String? variantKey;
  final String? printedIdentityModifier;
  final String? imageUrl;
  final double? confidence;
  final int? rank;
  final double? distance;
  final double? score;
  final String? reason;

  String get vaultCardPrintId => (cardId ?? id).trim();

  Map<String, dynamic> toSessionJson() => <String, dynamic>{
    'id': id,
    'card_id': cardId,
    'gv_id': gvId,
    'display_name': displayName,
    'name': name,
    'set_code': setCode,
    if (setName != null) 'set_name': setName,
    'number': number,
    'variant_key': variantKey,
    'printed_identity_modifier': printedIdentityModifier,
    'confidence': confidence,
    'rank': rank,
    'distance': distance,
    'score': score,
    'reason': reason,
  };
}

class ScannerV5IdentityException implements Exception {
  const ScannerV5IdentityException(this.message);

  final String message;

  @override
  String toString() => 'ScannerV5IdentityException($message)';
}

class ScannerV5SecureConnectionException extends ScannerV5IdentityException {
  const ScannerV5SecureConnectionException(this.endpoint, {this.cause})
    : super('scanner_v5_secure_connection');

  final String endpoint;
  final Object? cause;
}

class ScannerV5UnreachableException extends ScannerV5IdentityException {
  const ScannerV5UnreachableException(this.endpoint, {this.cause})
    : super('scanner_v5_unreachable');

  final String endpoint;
  final Object? cause;

  @override
  String toString() => 'ScannerV5UnreachableException($endpoint, $cause)';
}

class ScannerV5HttpException extends ScannerV5IdentityException {
  const ScannerV5HttpException({
    required this.endpoint,
    required this.statusCode,
    this.responseBody,
  }) : super('scanner_v5_http');

  final String endpoint;
  final int statusCode;
  final String? responseBody;

  @override
  String toString() => 'ScannerV5HttpException($statusCode, $endpoint)';
}

class ScannerV5ProtocolException extends ScannerV5IdentityException {
  const ScannerV5ProtocolException(this.endpoint, {this.cause})
    : super('scanner_v5_protocol');

  final String endpoint;
  final Object? cause;

  @override
  String toString() => 'ScannerV5ProtocolException($endpoint, $cause)';
}

String? _trimmedOrNull(dynamic value) {
  final text = (value ?? '').toString().trim();
  return text.isEmpty ? null : text;
}

double? _numToDouble(dynamic value) {
  if (value is num) return value.toDouble();
  return double.tryParse((value ?? '').toString());
}

int? _numToInt(dynamic value) {
  if (value is int) return value;
  if (value is num) return value.toInt();
  return int.tryParse((value ?? '').toString());
}
