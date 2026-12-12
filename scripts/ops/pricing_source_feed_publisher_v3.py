"""Fixed root-owned source-feed publisher; no worker inputs or repository imports.

Invoke installed /usr/bin/python3 -I -B with this exact reviewed script, no args.
Only exact SHA256-pinned collector bytes are executed, after root-owned ancestry
checks. The collector owns its fixed credential/TLS/SQL boundary. Generations
are immutable; latest and status are independently atomic and directory-fsynced.
This artifact neither schedules itself nor applies database/catalog changes.
"""
import errno
import ssl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import sys
from datetime import datetime, timezone

OPERATOR_DIR = Path('/var/lib/grookai-pricing-completion-operator-v1')
COLLECTOR_FILE = OPERATOR_DIR / 'export_pricing_source_v2.py'
COLLECTOR_SHA256 = '91eeb5f032b150ec5c23eaa0b8880850de761952bb3e3aca0c1dc42c41bd8e5c'
SQL_SHA256 = '2b48b80cab4d9b1317bf7fdbafcaa5bbbbfee9fe6637cef3d28f6d8f67190155'
CA_SHA256 = '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7'
PROJECT = 'ycdxbpibncqcchqiihfz'
FEED_DIR = Path('/var/lib/grookai-pricing-completion-feed-v1')
GENERATIONS_DIR = FEED_DIR / 'generations'
MAX_CAPTURE_BYTES = 256 * 1024 * 1024
MAX_COLLECTOR_BYTES = 1024 * 1024
MAX_MANIFEST_BYTES = 16384
MAX_CAPTURE_DELAY_SECONDS = 300
MAX_FEED_BYTES = 2 * 1024 * 1024 * 1024
MIN_FREE_BYTES = 2 * 1024 * 1024 * 1024
MAX_GENERATIONS = 32
MAX_STAGING = 4
KEEP_SECONDS = 30 * 60
TOP_FIELDS = ['version','projectRef','verifiedTls','readOnly','rollbackAcknowledged','capturedAt',
    'sqlSha256','caSha256','sourceRunId','publicationSetId','scope','masterCoverage','databaseWrites','records']


def require(condition, code):
    if not condition:
        raise ValueError(code)


def sha(value):
    return hashlib.sha256(value).hexdigest()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')


def canonical_time(value):
    return datetime.fromisoformat(value.replace('Z','+00:00')).astimezone(timezone.utc).isoformat(
        timespec='milliseconds').replace('+00:00','Z')


def encode(value):
    return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode('utf-8')+b'\n'


def no_duplicate_keys(pairs):
    value = {}
    for key, item in pairs:
        require(key not in value, 'duplicate_json_key')
        value[key] = item
    return value


def reject_constant(value):
    raise ValueError('json_nonfinite_constant')


def parse_json(raw):
    return json.loads(raw.decode('utf-8',errors='strict'),object_pairs_hook=no_duplicate_keys,
                      parse_constant=reject_constant)


def trusted_directory(path):
    require(path.is_absolute(), 'absolute_directory_required')
    for current in list(reversed(path.parents))+[path]:
        info = current.lstat()
        require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0
                and not info.st_mode & 0o022, 'untrusted_directory')


def trusted_file_info(info):
    require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022
            and info.st_nlink == 1, 'untrusted_regular_file')


def read_verified_artifact_bytes(path, maximum):
    trusted_directory(path.parent)
    descriptor = os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
    try:
        info = os.fstat(descriptor)
        trusted_file_info(info)
        require(0 < info.st_size <= maximum, 'trusted_file_size')
        with os.fdopen(descriptor,'rb',closefd=False) as stream:
            raw = stream.read(maximum+1)
        after = os.fstat(descriptor)
        require(len(raw) == info.st_size and len(raw) <= maximum
                and info.st_size == after.st_size and info.st_mtime_ns == after.st_mtime_ns
                and info.st_ctime_ns == after.st_ctime_ns, 'trusted_file_changed')
        return raw
    finally:
        os.close(descriptor)


def fsync_directory(path):
    trusted_directory(path)
    descriptor = os.open(path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def ensure_directory(path):
    trusted_directory(path.parent)
    try:
        os.mkdir(path,0o755)
        os.chmod(path,0o755,follow_symlinks=False)
        fsync_directory(path.parent)
    except FileExistsError:
        pass
    trusted_directory(path)


def existing_safe_destination(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return
    trusted_file_info(info)


def write_exclusive(path, raw, mode):
    trusted_directory(path.parent)
    descriptor = os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600)
    try:
        with os.fdopen(descriptor,'wb',closefd=False) as stream:
            stream.write(raw)
            stream.flush()
        os.fchmod(descriptor,mode)
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def atomic_json(path, value):
    trusted_directory(path.parent)
    existing_safe_destination(path)
    temporary = path.parent / ('.'+path.name+'.'+secrets.token_hex(16)+'.tmp')
    try:
        write_exclusive(temporary,encode(value),0o644)
        existing_safe_destination(path)
        os.replace(temporary,path)
        fsync_directory(path.parent)
    finally:
        # Only this invocation's exact unpredictable temporary leaf is removed.
        # Never traverse/delete a subtree or remove last-good published data.
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def acquire_lock():
    import fcntl  # Installed Unix stdlib only; no worker-supplied module paths.
    trusted_directory(FEED_DIR)
    path = FEED_DIR / '.publisher.lock'
    descriptor = os.open(path,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW|os.O_CLOEXEC,0o600)
    try:
        trusted_file_info(os.fstat(descriptor))
        try:
            fcntl.flock(descriptor,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            os.close(descriptor)
            return None
        fsync_directory(FEED_DIR)
        # Keep the permanent inode: unlinking lockfiles permits split locks.
        # Kernel lock release on process exit is not stale-lock stealing.
        return descriptor
    except BaseException:
        os.close(descriptor)
        raise


class BoundedStdout:
    def __init__(self):
        self.data = bytearray()
        self.buffer = self

    def write(self, value):
        require(isinstance(value,bytes) and len(self.data)+len(value) <= MAX_CAPTURE_BYTES, 'collector_output_bound')
        self.data.extend(value)
        return len(value)

    def flush(self):
        pass


def load_collector():
    raw = read_verified_artifact_bytes(COLLECTOR_FILE,MAX_COLLECTOR_BYTES)
    require(sha(raw) == COLLECTOR_SHA256, 'collector_hash_mismatch')
    # Execute exactly the hashed bytes. Reopening by import path would create
    # an unnecessary file replacement window. This code is operator authority,
    # never a plan, receipt, repository module, or worker-writable script.
    namespace = {'__name__':'fixed_operator_source_collector','__file__':str(COLLECTOR_FILE)}
    exec(compile(raw,str(COLLECTOR_FILE),'exec'),namespace)
    require(sha(namespace['SQL'].encode('utf-8')) == SQL_SHA256, 'collector_sql_hash_mismatch')
    require(namespace['PROJECT'] == PROJECT and namespace['CA_SHA256'] == CA_SHA256, 'collector_boundary_mismatch')
    return namespace


def collect(namespace):
    sink = BoundedStdout()
    previous = sys.stdout
    try:
        sys.stdout = sink
        namespace['main']()
    finally:
        sys.stdout = previous
    raw = bytes(sink.data)
    require(0 < len(raw) <= MAX_CAPTURE_BYTES, 'capture_size')
    return raw


def validate_capture(raw, namespace, now):
    capture = parse_json(raw)
    require(type(capture) is dict and set(capture) == set(TOP_FIELDS), 'capture_fields')
    require(capture['version'] == 'FIXED_OPERATOR_PRICING_SOURCE_EXPORT_V2'
            and capture['projectRef'] == PROJECT and capture['sqlSha256'] == SQL_SHA256
            and capture['caSha256'] == CA_SHA256 and capture['scope'] == namespace['SCOPE'], 'capture_boundary')
    require(capture['verifiedTls'] is True and capture['readOnly'] is True
            and capture['rollbackAcknowledged'] is True and type(capture['databaseWrites']) is int
            and capture['databaseWrites'] == 0 and capture['masterCoverage'] == 'unknown', 'capture_claims')
    require(canonical_time(capture['capturedAt']) == capture['capturedAt'], 'capture_time_format')
    run = namespace['validate'](capture['records'],capture['capturedAt'])
    require(capture['sourceRunId'] == run['id'] and capture['publicationSetId'] == run['publication_set_id'], 'capture_identity')
    instant = namespace['instant']
    require(0 <= (instant(now)-instant(capture['capturedAt'])).total_seconds() <= MAX_CAPTURE_DELAY_SECONDS,
            'capture_stale_or_future')
    require(0 <= (instant(now)-instant(run['source_finished_at'])).total_seconds() <= 86400, 'source_stale')
    return capture,run


def manifest_for(raw, capture, run, published_at):
    require(canonical_time(published_at) == published_at and capture['capturedAt'] <= published_at,
            'publication_time_before_capture')
    digest = sha(raw)
    return {'version':'PRICING_SOURCE_FEED_GENERATION_V1','generationId':digest,
        'captureFile':'capture.json','captureSha256':digest,'captureBytes':len(raw),
        'collectorSha256':COLLECTOR_SHA256,'sqlSha256':SQL_SHA256,'projectRef':PROJECT,
        'sourceRunId':capture['sourceRunId'],'publicationSetId':capture['publicationSetId'],
        'sourceSyncRunId':run['source_sync_run_id'],'capturedAt':capture['capturedAt'],
        'publishedAt':published_at,'sourceFinishedAt':canonical_time(run['source_finished_at'])}


def publish_generation(raw, capture, run, published_at):
    expected = manifest_for(raw,capture,run,published_at)
    destination = GENERATIONS_DIR / expected['generationId']
    try:
        info = destination.lstat()
    except FileNotFoundError:
        info = None
    if info is not None:
        trusted_directory(destination)
        require(stat.S_IMODE(info.st_mode) == 0o555, 'generation_directory_not_immutable')
        require(set(os.listdir(destination)) == {'capture.json','manifest.json'}, 'generation_extra_files')
        existing_capture = read_verified_artifact_bytes(destination/'capture.json',MAX_CAPTURE_BYTES)
        manifest_bytes = read_verified_artifact_bytes(destination/'manifest.json',MAX_MANIFEST_BYTES)
        manifest = parse_json(manifest_bytes)
        require(existing_capture == raw and type(manifest) is dict and set(manifest) == set(expected), 'generation_collision')
        require(canonical_time(manifest['publishedAt']) == manifest['publishedAt']
                and capture['capturedAt'] <= manifest['publishedAt'] <= published_at, 'generation_publication_time')
        expected['publishedAt'] = manifest['publishedAt']
        require(manifest == expected and manifest_bytes == encode(manifest), 'generation_manifest_mismatch')
        for name in ['capture.json','manifest.json']:
            require(stat.S_IMODE((destination/name).lstat().st_mode) == 0o444, 'generation_file_not_immutable')
        return manifest,manifest_bytes
    staging = GENERATIONS_DIR / ('.stage-'+secrets.token_hex(16))
    os.mkdir(staging,0o700)
    # A crashed staging directory is intentionally retained for diagnosis. It is
    # never a generation and is never referenced by latest.json.
    write_exclusive(staging/'capture.json',raw,0o444)
    manifest_bytes = encode(expected)
    write_exclusive(staging/'manifest.json',manifest_bytes,0o444)
    os.chmod(staging,0o555,follow_symlinks=False)
    fsync_directory(staging)
    require(not os.path.lexists(destination), 'generation_appeared')
    os.rename(staging,destination)
    fsync_directory(GENERATIONS_DIR)
    return expected,manifest_bytes


def hash_trusted_stream(path, maximum):
    trusted_directory(path.parent)
    descriptor = os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
    try:
        before = os.fstat(descriptor)
        trusted_file_info(before)
        require(stat.S_IMODE(before.st_mode) == 0o444 and 0 < before.st_size <= maximum, 'immutable_file_bound')
        digest = hashlib.sha256()
        size = 0
        while True:
            chunk = os.read(descriptor,1024*1024)
            if not chunk:
                break
            size += len(chunk)
            require(size <= maximum, 'immutable_file_growth')
            digest.update(chunk)
        after = os.fstat(descriptor)
        require(size == before.st_size == after.st_size and before.st_mtime_ns == after.st_mtime_ns
                and before.st_ctime_ns == after.st_ctime_ns, 'immutable_file_changed')
        return digest.hexdigest(),size
    finally:
        os.close(descriptor)


def generation_metadata(path):
    require(re.fullmatch(r'[0-9a-f]{64}',path.name) is not None, 'generation_name')
    trusted_directory(path)
    require(stat.S_IMODE(path.lstat().st_mode) == 0o555
            and set(os.listdir(path)) == {'capture.json','manifest.json'}, 'generation_layout')
    raw = read_verified_artifact_bytes(path/'manifest.json',MAX_MANIFEST_BYTES)
    require(stat.S_IMODE((path/'manifest.json').lstat().st_mode) == 0o444, 'manifest_not_immutable')
    manifest = parse_json(raw)
    fields = {'version','generationId','captureFile','captureSha256','captureBytes','collectorSha256',
        'sqlSha256','projectRef','sourceRunId','publicationSetId','sourceSyncRunId','capturedAt','publishedAt','sourceFinishedAt'}
    require(type(manifest) is dict and set(manifest) == fields and raw == encode(manifest), 'manifest_fields')
    require(manifest['version'] == 'PRICING_SOURCE_FEED_GENERATION_V1' and manifest['generationId'] == path.name
            and manifest['captureSha256'] == path.name and manifest['captureFile'] == 'capture.json'
            and manifest['collectorSha256'] == COLLECTOR_SHA256 and manifest['sqlSha256'] == SQL_SHA256
            and manifest['projectRef'] == PROJECT, 'manifest_pins')
    require(all(isinstance(manifest[key],str) and re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}',manifest[key])
                for key in ['sourceRunId','publicationSetId','sourceSyncRunId']), 'manifest_identity')
    require(all(canonical_time(manifest[key]) == manifest[key]
                for key in ['capturedAt','publishedAt','sourceFinishedAt'])
            and manifest['sourceFinishedAt'] <= manifest['capturedAt'] <= manifest['publishedAt'], 'manifest_time')
    digest,size = hash_trusted_stream(path/'capture.json',MAX_CAPTURE_BYTES)
    require(digest == path.name and type(manifest['captureBytes']) is int and manifest['captureBytes'] == size, 'capture_hash_or_size')
    return {'path':path,'manifest':manifest,'manifestSha256':sha(raw),'bytes':size+len(raw)}


def partial_directory_bytes(path):
    # Staging and interrupted-prune leaves are accounted for, never traversed.
    trusted_directory(path)
    require(stat.S_IMODE(path.lstat().st_mode) in (0o700,0o555), 'partial_directory_mode')
    names = set(os.listdir(path))
    require(names <= {'capture.json','manifest.json'}, 'partial_directory_extra_files')
    total = 0
    for name in names:
        info = (path/name).lstat()
        trusted_file_info(info)
        maximum = MAX_CAPTURE_BYTES if name == 'capture.json' else MAX_MANIFEST_BYTES
        require(0 <= info.st_size <= maximum and stat.S_IMODE(info.st_mode) in (0o600,0o444), 'partial_file_bound')
        total += info.st_size
    return total


def inventory_feed():
    trusted_directory(FEED_DIR)
    trusted_directory(GENERATIONS_DIR)
    require(len(os.listdir(FEED_DIR)) <= 32, 'feed_metadata_count_budget')
    require(set(os.listdir(FEED_DIR)) <= {'generations','.publisher.lock','latest.json','status.json'}
            | {name for name in os.listdir(FEED_DIR) if re.fullmatch(r'\.(?:latest|status)\.json\.[0-9a-f]{32}\.tmp',name)}, 'feed_extra_files')
    total,staging = 0,0
    complete,tombstones = [],[]
    for leaf in FEED_DIR.iterdir():
        if leaf.name == 'generations':
            continue
        info = leaf.lstat()
        trusted_file_info(info)
        require(info.st_size <= MAX_MANIFEST_BYTES, 'feed_metadata_size')
        total += info.st_size
    for path in GENERATIONS_DIR.iterdir():
        if re.fullmatch(r'[0-9a-f]{64}',path.name):
            entry = generation_metadata(path)
            complete.append(entry)
            total += entry['bytes']
        elif re.fullmatch(r'\.stage-[0-9a-f]{32}',path.name):
            staging += 1
            total += partial_directory_bytes(path)
        elif re.fullmatch(r'\.prune-[0-9a-f]{64}',path.name):
            tombstones.append(path)
            total += partial_directory_bytes(path)
        else:
            raise ValueError('unexpected_generation_leaf')
    return {'bytes':total,'staging':staging,'complete':complete,'tombstones':tombstones}


def free_bytes():
    status = os.statvfs(FEED_DIR)
    return status.f_bavail*status.f_frsize


def check_capacity():
    inventory = inventory_feed()
    require(inventory['staging'] < MAX_STAGING and len(inventory['complete'])+len(inventory['tombstones']) < MAX_GENERATIONS,
            'feed_generation_or_staging_budget')
    require(inventory['bytes']+MAX_CAPTURE_BYTES+2*MAX_MANIFEST_BYTES <= MAX_FEED_BYTES, 'feed_byte_budget')
    require(free_bytes() >= MIN_FREE_BYTES+MAX_CAPTURE_BYTES, 'feed_free_space_budget')
    return inventory


def pointer_pair():
    latest_raw = read_verified_artifact_bytes(FEED_DIR/'latest.json',MAX_MANIFEST_BYTES)
    status_raw = read_verified_artifact_bytes(FEED_DIR/'status.json',MAX_MANIFEST_BYTES)
    latest,status = parse_json(latest_raw),parse_json(status_raw)
    require(type(latest) is dict and set(latest) == {'version','generationId','generationPath','captureSha256','manifestSha256','publishedAt'}
            and latest['version'] == 'PRICING_SOURCE_FEED_LATEST_V1'
            and re.fullmatch(r'[0-9a-f]{64}',latest['generationId'])
            and latest['generationPath'] == 'generations/'+latest['generationId']
            and latest['captureSha256'] == latest['generationId'], 'prune_latest')
    require(type(status) is dict and set(status) == {'version','state','attemptedAt','generationId','errorCode'}
            and status['version'] == 'PRICING_SOURCE_FEED_STATUS_V1' and status['state'] == 'published'
            and status['generationId'] == latest['generationId'] and status['errorCode'] is None,
            'prune_requires_successful_status')
    return latest,status,(latest_raw,status_raw)


def remove_tombstone(path):
    require(path.parent == GENERATIONS_DIR and re.fullmatch(r'\.prune-[0-9a-f]{64}',path.name), 'prune_path')
    partial_directory_bytes(path)
    descriptor = os.open(path,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC)
    try:
        os.fchmod(descriptor,0o700)
        for name in ['capture.json','manifest.json']:
            try:
                info = os.stat(name,dir_fd=descriptor,follow_symlinks=False)
            except FileNotFoundError:
                continue
            trusted_file_info(info)
            os.unlink(name,dir_fd=descriptor)
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
    os.rmdir(path)
    fsync_directory(GENERATIONS_DIR)


def prune_after_success(previous_generation, now):
    latest,status,pins = pointer_pair()
    inventory = inventory_feed()
    entries = {entry['manifest']['generationId']:entry for entry in inventory['complete']}
    require(latest['generationId'] in entries
            and entries[latest['generationId']]['manifestSha256'] == latest['manifestSha256']
            and entries[latest['generationId']]['manifest']['publishedAt'] == latest['publishedAt'], 'prune_latest_generation')
    keep = {latest['generationId']}
    if previous_generation is not None:
        require(previous_generation in entries, 'previous_generation_missing')
        keep.add(previous_generation)
    newest = sorted(entries.values(),key=lambda entry:(entry['manifest']['publishedAt'],entry['manifest']['generationId']),reverse=True)
    keep.update(entry['manifest']['generationId'] for entry in newest[:2])
    now_at = datetime.fromisoformat(now.replace('Z','+00:00'))
    for entry in entries.values():
        age = (now_at-datetime.fromisoformat(entry['manifest']['publishedAt'].replace('Z','+00:00'))).total_seconds()
        require(age >= 0, 'generation_future_time')
        if age <= KEEP_SECONDS:
            keep.add(entry['manifest']['generationId'])
    for tombstone in inventory['tombstones']:
        require(tombstone.name[7:] not in keep, 'retained_generation_tombstone')
        require(pointer_pair()[2] == pins, 'pointer_changed_during_prune')
        remove_tombstone(tombstone)
    for digest,entry in entries.items():
        if digest in keep:
            continue
        require(pointer_pair()[2] == pins, 'pointer_changed_during_prune')
        # Only complete SHA-named immutable directories verified above reach
        # this atomic retirement step. Interrupted deletions have a distinct
        # tombstone namespace and can safely finish after the next success.
        tombstone = GENERATIONS_DIR/('.prune-'+digest)
        require(not os.path.lexists(tombstone), 'prune_tombstone_collision')
        os.rename(entry['path'],tombstone)
        fsync_directory(GENERATIONS_DIR)
        remove_tombstone(tombstone)
    require(pointer_pair()[2] == pins, 'pointer_changed_after_prune')



# Journal-only diagnostic vocabulary. No message, repr, traceback, class/module
# name, database object, hostname, URL, SQL or arbitrary SQLSTATE is emitted.
FAILURE_DIAGNOSTIC_VERSION = 'PRICING_SOURCE_FAILURE_DIAGNOSTIC_V1'
SAFE_DATABASE_FAILURES = {
    '08001': 'database_connection_unavailable',
    '08006': 'database_connection_failed',
    '28P01': 'database_authentication_failed',
    '40001': 'database_serialization_failure',
    '40P01': 'database_deadlock',
    '42501': 'database_permission_denied',
    '42601': 'database_syntax_error',
    '42703': 'database_column_missing',
    '42883': 'database_function_missing',
    '42P01': 'database_relation_missing',
    '53300': 'database_connection_limit',
    '53400': 'database_configuration_limit',
    '55P03': 'database_lock_unavailable',
    '57014': 'database_query_canceled',
}
SAFE_OPERATOR_GUARDS = frozenset(['absolute_directory_required', 'api_project_mismatch', 'arguments_forbidden', 'capture_boundary', 'capture_claims', 'capture_fields', 'capture_hash_or_size', 'capture_identity', 'capture_size', 'capture_stale_or_future', 'capture_time_format', 'capture_transaction_age', 'collector_boundary_mismatch', 'collector_hash_mismatch', 'collector_output_bound', 'collector_sql_hash_mismatch', 'connection_options_forbidden', 'count_bounds', 'count_fields', 'decision_partition', 'duplicate_connection_key', 'duplicate_json_key', 'duplicate_or_invalid_row_identity', 'envelope_bound', 'environment_fields', 'environment_metadata', 'exact_session_endpoint', 'excess_records', 'feed_byte_budget', 'feed_extra_files', 'feed_free_space_budget', 'feed_generation_or_staging_budget', 'feed_metadata_count_budget', 'feed_metadata_size', 'generation_appeared', 'generation_collision', 'generation_directory_not_immutable', 'generation_extra_files', 'generation_file_not_immutable', 'generation_future_time', 'generation_layout', 'generation_manifest_mismatch', 'generation_name', 'generation_publication_time', 'immutable_file_bound', 'immutable_file_changed', 'immutable_file_growth', 'isolated_root_invocation_required', 'json_nonfinite_constant', 'manifest_fields', 'manifest_identity', 'manifest_not_immutable', 'manifest_pins', 'manifest_time', 'market_price_format', 'maturity', 'missing_observation_projection', 'observation_identity_mismatch', 'operator_directory_ownership', 'operator_file_ownership', 'partial_directory_extra_files', 'partial_directory_mode', 'partial_file_bound', 'pinned_ca_mismatch', 'pointer_changed_after_prune', 'pointer_changed_during_prune', 'pointer_fields', 'pointer_identity', 'pointer_state', 'presence_types', 'previous_generation_identity', 'previous_generation_missing', 'prune_latest', 'prune_latest_generation', 'prune_path', 'prune_requires_successful_status', 'prune_tombstone_collision', 'psql_failed', 'psql_timeout', 'publication_count_mismatch', 'publication_time_before_capture', 'record_rows_type', 'record_sequence', 'retained_generation_tombstone', 'rollback_terminal', 'row_decision', 'row_provenance', 'row_record_fields', 'run_count_mismatch', 'run_fields', 'run_identity', 'run_readiness', 'selected_partition', 'singleton_required', 'source_dimensions', 'source_hash_format', 'source_quote_dimensions', 'source_row_fields', 'source_stale', 'source_text_format', 'source_time_order', 'status_time_before_publication', 'stdout_bound', 'stdout_size', 'target_uuid', 'terminal_fields', 'timestamp_format', 'timestamp_not_utc', 'transaction_guard', 'trusted_file_changed', 'trusted_file_size', 'unexpected_generation_leaf', 'unresolved_bound_or_count', 'unresolved_partition', 'untrusted_directory', 'untrusted_regular_file'])


def failure_diagnostic(error):
    """Finite safe codes only; a diagnostic failure cannot mask the real stop."""
    result = {'version': FAILURE_DIAGNOSTIC_VERSION, 'failureClass': 'unknown_failure'}
    try:
        if isinstance(error, ssl.SSLCertVerificationError):
            result['failureClass'] = 'tls_certificate_verification_failed'
        elif isinstance(error, ssl.SSLError):
            result['failureClass'] = 'tls_error'
        elif isinstance(error, TimeoutError):
            result['failureClass'] = 'timeout'
        elif isinstance(error, ConnectionError):
            result['failureClass'] = 'connection_failed'
        elif isinstance(error, FileNotFoundError):
            result['failureClass'] = 'input_missing'
        elif isinstance(error, PermissionError):
            result['failureClass'] = 'permission_denied'
        elif isinstance(error, OSError) and error.errno == errno.ENOSPC:
            result['failureClass'] = 'storage_full'
        elif isinstance(error, OSError) and error.errno in (errno.EMFILE, errno.ENFILE):
            result['failureClass'] = 'file_descriptor_limit'
        elif isinstance(error, json.JSONDecodeError):
            result['failureClass'] = 'invalid_json'
        elif isinstance(error, ValueError):
            result['failureClass'] = 'validation_failed'
            # Snapshot untrusted exception arguments once. Emit the matching
            # trusted enum object, never a second read of exception-owned data.
            args = error.args
            if type(args) is tuple and len(args) == 1 and type(args[0]) is str:
                for public_guard_code in SAFE_OPERATOR_GUARDS:
                    if public_guard_code == args[0]:
                        result['guardCode'] = public_guard_code
                        break
        else:
            # psycopg2 exposes pgcode; newer adapters expose sqlstate. Only
            # explicitly mapped codes are accepted, never the raw attribute.
            code = getattr(error, 'pgcode', None)
            if code is None:
                code = getattr(error, 'sqlstate', None)
            if type(code) is str and code in SAFE_DATABASE_FAILURES:
                result['failureClass'] = SAFE_DATABASE_FAILURES[code]
    except Exception:
        return {'version': FAILURE_DIAGNOSTIC_VERSION, 'failureClass': 'unknown_failure'}
    return result


def main():
    require(len(sys.argv) == 1 and sys.flags.isolated == 1 and os.geteuid() == 0, 'isolated_root_invocation_required')
    read_verified_artifact_bytes(Path(__file__).absolute(),MAX_COLLECTOR_BYTES)
    trusted_directory(OPERATOR_DIR)
    ensure_directory(FEED_DIR)
    ensure_directory(GENERATIONS_DIR)
    lock = acquire_lock()
    if lock is None:
        print(json.dumps({'status':'busy','published':False}))
        return 2
    phase = 'collector_load_failed'
    try:
        phase = 'attempt_fence_failed'
        atomic_json(FEED_DIR/'status.json',{'version':'PRICING_SOURCE_FEED_STATUS_V1','state':'failed',
            'attemptedAt':utc_now(),'generationId':None,'errorCode':'publisher_attempt_in_progress'})
        phase = 'feed_capacity_failed'
        check_capacity()
        previous_generation = None
        try:
            previous = parse_json(read_verified_artifact_bytes(FEED_DIR/'latest.json',MAX_MANIFEST_BYTES))
            previous_generation = previous['generationId']
            require(isinstance(previous_generation,str) and re.fullmatch(r'[0-9a-f]{64}',previous_generation), 'previous_generation_identity')
        except FileNotFoundError:
            pass
        phase = 'collector_load_failed'
        namespace = load_collector()
        phase = 'collector_capture_failed'
        raw = collect(namespace)
        phase = 'capture_validation_failed'
        capture,run = validate_capture(raw,namespace,utc_now())
        phase = 'generation_publish_failed'
        published_at = utc_now()
        validate_capture(raw,namespace,published_at)
        manifest,manifest_bytes = publish_generation(raw,capture,run,published_at)
        phase = 'latest_publish_failed'
        latest = {'version':'PRICING_SOURCE_FEED_LATEST_V1','generationId':manifest['generationId'],
            'generationPath':'generations/'+manifest['generationId'],'captureSha256':manifest['captureSha256'],
            'manifestSha256':sha(manifest_bytes),'publishedAt':manifest['publishedAt']}
        atomic_json(FEED_DIR/'latest.json',latest)
        phase = 'status_publish_failed'
        attempted_at = utc_now()
        require(attempted_at >= manifest['publishedAt'], 'status_time_before_publication')
        atomic_json(FEED_DIR/'status.json',{'version':'PRICING_SOURCE_FEED_STATUS_V1','state':'published',
            'attemptedAt':attempted_at,'generationId':manifest['generationId'],'errorCode':None})
        phase = 'feed_retention_failed'
        prune_after_success(previous_generation,attempted_at)
        print(json.dumps({'status':'published','generationId':manifest['generationId'],
                          'captureSha256':manifest['captureSha256'],'manifestSha256':sha(manifest_bytes)}))
        return 0
    except Exception as error:
        # Retain every completed generation and the last complete latest file.
        # Status is separate: consumers must reject failed or mismatched status,
        # including a failure after latest advanced but before success status.
        try:
            atomic_json(FEED_DIR/'status.json',{'version':'PRICING_SOURCE_FEED_STATUS_V1','state':'failed',
                'attemptedAt':utc_now(),'generationId':None,'errorCode':phase})
        except Exception:
            pass
        print(json.dumps({'status':'failed','published':False,'errorCode':phase,
                          'diagnostic':failure_diagnostic(error)}))
        return 1
    finally:
        os.close(lock)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        print(json.dumps({'status':'failed','published':False,'errorCode':'publisher_setup_failed'}))
        sys.exit(1)
