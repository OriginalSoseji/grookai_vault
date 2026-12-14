"""Offline synthetic tests; no collector, SQL, filesystem publisher or socket execution."""
import ast
import contextlib
import copy
import errno
import importlib.util
import io
import tokenize
import json
import pathlib
import ssl
import sys
import unittest
from unittest.mock import patch

ROOT=pathlib.Path(__file__).resolve().parents[2]
BASELINE=json.loads((ROOT/'tests/fixtures/pricing_source_feed_publisher_v2_baseline.json').read_text(encoding='utf-8'))
spec=importlib.util.spec_from_file_location('prepared_diagnostic_publisher',ROOT/'scripts/ops/pricing_source_feed_publisher_v3.py')
new=importlib.util.module_from_spec(spec)
spec.loader.exec_module(new)
normalized=lambda value:json.loads(json.dumps(value))
source_sha=lambda text:__import__('hashlib').sha256(text.encode()).hexdigest()
SECRET='SYNTHETIC_NEVER_LOG_ME_postgresql://private:password@private-host/private_db'


def original_integrity_identifier_view(text):
    """Historical assertion view only: reverse two exact NAME tokens,never strings or behavior.

    Actual runtime names/hashes remain distinct in the external token-equivalence proof.
    This cannot admit a source fingerprint,execute a producer or renew any old authority.
    """
    substitutions={'read_verified_artifact_bytes':'read_trusted','public_guard_code':'trusted_guard'}
    offsets=[]
    position=0
    for line in text.splitlines(keepends=True):
        offsets.append(position)
        position+=len(line)
    edits=[]
    for token in tokenize.generate_tokens(io.StringIO(text).readline):
        if token.type==tokenize.NAME and token.string in substitutions:
            edits.append((offsets[token.start[0]-1]+token.start[1],offsets[token.end[0]-1]+token.end[1],substitutions[token.string]))
    for start,end,value in reversed(edits):
        text=text[:start]+value+text[end:]
    return text


class DatabaseFailure(Exception):
    def __init__(self,code):
        super().__init__(SECRET)
        self.pgcode=code


def run_synthetic_main(module,failure=None,busy=False):
    """Invoke real control flow with every privileged/environment boundary stubbed."""
    writes=[]
    output=io.StringIO()
    manifest={'generationId':'a'*64,'captureSha256':'b'*64,'publishedAt':'2026-12-02T13:00:00.000Z'}
    def trusted_read(path,maximum):
        if path==module.FEED_DIR/'latest.json':
            raise FileNotFoundError('synthetic absent prior latest')
        return b'synthetic fixture only'
    def collect(namespace):
        if failure is not None:
            raise failure
        return b'synthetic capture only'
    with contextlib.ExitStack() as stack:
        stack.enter_context(patch.object(module.sys,'argv',['synthetic-test']))
        stack.enter_context(patch.object(module.os,'geteuid',return_value=0,create=True))
        stack.enter_context(patch.object(module,'read_verified_artifact_bytes',side_effect=trusted_read))
        for name in ('trusted_directory','ensure_directory','check_capacity','prune_after_success'):
            stack.enter_context(patch.object(module,name))
        stack.enter_context(patch.object(module,'acquire_lock',return_value=None if busy else 999))
        close=stack.enter_context(patch.object(module.os,'close'))
        stack.enter_context(patch.object(module,'load_collector',return_value={'synthetic':True}))
        stack.enter_context(patch.object(module,'collect',side_effect=collect))
        stack.enter_context(patch.object(module,'validate_capture',return_value=({},{})))
        stack.enter_context(patch.object(module,'publish_generation',return_value=(manifest,b'synthetic manifest')))
        stack.enter_context(patch.object(module,'utc_now',return_value=manifest['publishedAt']))
        stack.enter_context(patch.object(module,'atomic_json',side_effect=lambda path,value:writes.append((path.as_posix(),copy.deepcopy(value)))))
        stack.enter_context(contextlib.redirect_stdout(output))
        result=module.main()
        close_count=close.call_count
    return result,writes,json.loads(output.getvalue()),close_count


class SafeFailureDiagnostics(unittest.TestCase):
    def test_success_control_flow_and_all_outputs_unchanged(self):
        self.assertEqual(BASELINE['synthetic_success_result'],normalized(run_synthetic_main(new)))
        self.assertEqual(run_synthetic_main(new)[0],0)

    def test_expected_lock_refusal_unchanged_without_capture(self):
        original=BASELINE['synthetic_busy_result']
        self.assertEqual(original,normalized(run_synthetic_main(new,busy=True)))
        self.assertEqual(original,[2,[],{'status':'busy','published':False},0])

    def test_actual_failure_path_preserves_failed_status_and_adds_only_safe_journal_diagnostic(self):
        before=BASELINE['synthetic_capture_failure']
        after=normalized(run_synthetic_main(new,DatabaseFailure('57014')))
        self.assertEqual(before[:2],after[:2])
        self.assertEqual(before[3],after[3])
        journal=after[2].copy()
        diagnostic=journal.pop('diagnostic')
        self.assertEqual(journal,before[2])
        self.assertEqual(diagnostic,{'version':'PRICING_SOURCE_FAILURE_DIAGNOSTIC_V1','failureClass':'database_query_canceled'})
        self.assertEqual(after[0],1)
        self.assertEqual(after[1][-1][1]['errorCode'],'collector_capture_failed')
        self.assertFalse(any(path.endswith('latest.json')for path,value in after[1]))

    def test_actual_pinned_collector_guard_codes_survive_as_safe_diagnostics(self):
        self.assertEqual(BASELINE['collector_source_sha256'],new.COLLECTOR_SHA256)
        self.assertEqual(BASELINE['collector_SQL_sha256'],new.SQL_SHA256)
        self.assertIn('psql_failed',BASELINE['trusted_collector_guard_codes'])
        self.assertIn('psql_timeout',BASELINE['trusted_collector_guard_codes'])
        for code in BASELINE['trusted_collector_guard_codes']:
            with self.subTest(guard=code):
                result=new.failure_diagnostic(ValueError(code))
                self.assertEqual(result.get('guardCode'),code)
                self.assertNotIn(SECRET,json.dumps(result))
        for code in ['psql_failed '+SECRET,SECRET+'source_stale','unknown_collector_code']:
            self.assertNotIn('guardCode',new.failure_diagnostic(ValueError(code)))

    def test_database_whitelist_codes_have_fixed_meanings(self):
        expected={'08001':'database_connection_unavailable','08006':'database_connection_failed',
          '28P01':'database_authentication_failed','40001':'database_serialization_failure',
          '40P01':'database_deadlock','42501':'database_permission_denied','42601':'database_syntax_error',
          '42703':'database_column_missing','42883':'database_function_missing','42P01':'database_relation_missing',
          '53300':'database_connection_limit','53400':'database_configuration_limit',
          '55P03':'database_lock_unavailable','57014':'database_query_canceled'}
        self.assertEqual(new.SAFE_DATABASE_FAILURES,expected)
        for code,meaning in expected.items():
            with self.subTest(code=code):
                self.assertEqual(new.failure_diagnostic(DatabaseFailure(code))['failureClass'],meaning)

    def test_unknown_and_malformed_database_codes_never_echo(self):
        for code in [SECRET,'99999','57014 '+SECRET,'password',None,[],{'57014':SECRET}]:
            with self.subTest(code_type=type(code).__name__):
                result=new.failure_diagnostic(DatabaseFailure(code))
                self.assertEqual(result['failureClass'],'unknown_failure')
                self.assertNotIn(SECRET,json.dumps(result))

    def test_tls_transport_and_resource_categories_have_no_messages(self):
        cases=[(ssl.SSLCertVerificationError(1,SECRET),'tls_certificate_verification_failed'),
          (ssl.SSLError(1,SECRET),'tls_error'),(TimeoutError(SECRET),'timeout'),
          (ConnectionResetError(SECRET),'connection_failed'),(FileNotFoundError(SECRET),'input_missing'),
          (PermissionError(SECRET),'permission_denied'),(OSError(errno.ENOSPC,SECRET),'storage_full'),
          (OSError(errno.EMFILE,SECRET),'file_descriptor_limit'),
          (OSError(errno.ENFILE,SECRET),'file_descriptor_limit'),
          (json.JSONDecodeError(SECRET,SECRET,0),'invalid_json')]
        for error,expected in cases:
            with self.subTest(expected=expected):
                result=new.failure_diagnostic(error)
                self.assertEqual(result['failureClass'],expected)
                self.assertNotIn(SECRET,json.dumps(result))

    def test_fixed_guard_enums_survive_without_arbitrary_valueerror_text(self):
        for code in new.SAFE_OPERATOR_GUARDS:
            self.assertEqual(new.failure_diagnostic(ValueError(code))['guardCode'],code)
        for error in [ValueError(SECRET),ValueError('capture_boundary '+SECRET),ValueError(['capture_boundary'])]:
            result=new.failure_diagnostic(error)
            self.assertEqual(result,{'version':'PRICING_SOURCE_FAILURE_DIAGNOSTIC_V1','failureClass':'validation_failed'})

    def test_classifier_never_stringifies_exception_or_reads_diagnostic_details(self):
        class NoString(DatabaseFailure):
            def __str__(self):
                raise AssertionError('Must not stringify exception')
            @property
            def diag(self):
                raise AssertionError('Must not inspect database detail')
        self.assertEqual(new.failure_diagnostic(NoString('42P01'))['failureClass'],'database_relation_missing')

    def test_classifier_attribute_failure_cannot_mask_original_stop(self):
        class BadAttribute(Exception):
            @property
            def pgcode(self):
                raise RuntimeError(SECRET)
        self.assertEqual(new.failure_diagnostic(BadAttribute()),{'version':'PRICING_SOURCE_FAILURE_DIAGNOSTIC_V1','failureClass':'unknown_failure'})
        self.assertEqual(run_synthetic_main(new,BadAttribute())[0],1)

    def test_alternate_database_adapter_attribute_supported_without_import(self):
        class AlternateAdapter(Exception):
            sqlstate='42501'
        self.assertEqual(new.failure_diagnostic(AlternateAdapter(SECRET))['failureClass'],'database_permission_denied')

    def test_all_existing_helpers_and_trust_boundary_constants_unchanged(self):
        text=(ROOT/'scripts/ops/pricing_source_feed_publisher_v3.py').read_text(encoding='utf-8')
        text=original_integrity_identifier_view(text)
        candidate=ast.parse(text)
        definitions={n.name:n for n in candidate.body if isinstance(n,(ast.FunctionDef,ast.ClassDef))}
        self.assertEqual(set(definitions)-set(BASELINE['function_source_sha256']),{'failure_diagnostic'})
        for name,digest in BASELINE['function_source_sha256'].items():
            if name!='main':
                self.assertEqual(source_sha(ast.get_source_segment(text,definitions[name])),digest,name)
        values={n.targets[0].id:source_sha(ast.get_source_segment(text,n.value))for n in candidate.body if isinstance(n,ast.Assign)and isinstance(n.targets[0],ast.Name)}
        for name,digest in BASELINE['assignment_source_sha256'].items():
            self.assertEqual(values[name],digest,name)
        self.assertEqual(new.COLLECTOR_SHA256,'91eeb5f032b150ec5c23eaa0b8880850de761952bb3e3aca0c1dc42c41bd8e5c')
        self.assertEqual(new.SQL_SHA256,'2b48b80cab4d9b1317bf7fdbafcaa5bbbbfee9fe6637cef3d28f6d8f67190155')

    def test_main_AST_diff_is_only_exception_binding_and_journal_field(self):
        text=(ROOT/'scripts/ops/pricing_source_feed_publisher_v3.py').read_text(encoding='utf-8')
        text=original_integrity_identifier_view(text)
        candidate=ast.parse(text)
        cm=next(n for n in candidate.body if isinstance(n,ast.FunctionDef)and n.name=='main')
        source=ast.get_source_segment(text,cm)
        changed="print(json.dumps({'status':'failed','published':False,'errorCode':phase,\n                          'diagnostic':failure_diagnostic(error)}))"
        original="print(json.dumps({'status':'failed','published':False,'errorCode':phase}))"
        self.assertEqual(source.count('except Exception as error:'),1)
        self.assertEqual(source.count(changed),1)
        source=source.replace('except Exception as error:','except Exception:').replace(changed,original)
        self.assertEqual(source_sha(source),BASELINE['function_source_sha256']['main'])


    def test_mutating_exception_args_cannot_turn_an_allowed_guard_into_secret_output(self):
        class ChangingArgs(ValueError):
            def __init__(self):
                super().__init__('capture_boundary')
                self.reads = 0
            @property
            def args(self):
                self.reads += 1
                return ('capture_boundary' if self.reads <= 3 else SECRET,)
        result, writes, journal, closed = run_synthetic_main(new, ChangingArgs())
        self.assertEqual(result, 1)
        self.assertEqual(journal['errorCode'], 'collector_capture_failed')
        self.assertNotIn(SECRET, json.dumps(journal))
        self.assertEqual(journal['diagnostic']['guardCode'], 'capture_boundary')
        self.assertFalse(any(path.endswith('latest.json') for path, value in writes))
        self.assertEqual(closed, 1)


    def test_historical_identifier_view_never_changes_literals_comments_or_other_names(self):
        source="read_verified_artifact_bytes('read_verified_artifact_bytes') # public_guard_code\npublic_guard_code = 'trusted_guard'\nother_read_verified_artifact_bytes = 1\n"
        expected="read_trusted('read_verified_artifact_bytes') # public_guard_code\ntrusted_guard = 'trusted_guard'\nother_read_verified_artifact_bytes = 1\n"
        self.assertEqual(original_integrity_identifier_view(source),expected)


if __name__=='__main__':
    assert sys.flags.isolated==1,'Run tests with Python -I -B'
    unittest.main(verbosity=2)
