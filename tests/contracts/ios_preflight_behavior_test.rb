require 'minitest/autorun'
require 'uri'

class IosPreflightBehaviorTest < Minitest::Test
  class FakeClient
    attr_reader :calls
    def initialize(pages, bundle: 'com.grookai.vault')
      @pages, @bundle, @calls = pages, bundle, []
    end
    def get(path, query = {})
      @calls << [path, query]
      return { 'data' => { 'attributes' => { 'bundleId' => @bundle } } } if path.start_with?('/v1/apps/')
      raise 'Unexpected test request' if @pages.empty?
      @pages.shift
    end
  end
  def page(numbers, next_link = nil)
    { 'data' => numbers.map { |n| { 'attributes' => { 'version' => n.to_s } } }, 'links' => { 'next' => next_link } }
  end
  def automation(pages, number: '624', bundle: 'com.grookai.vault')
    client = FakeClient.new(pages, bundle: bundle)
    object = IosReleaseAutomation.new({ 'app_id' => 'synthetic-app', 'bundle_id' => 'com.grookai.vault', 'version_string' => '1.0.0', 'build_number' => number, 'archive_path' => 'synthetic/GrookaiVault.xcarchive' }, client)
    object.define_singleton_method(:verify_signing_identity!) { true }
    [object, client]
  end
  def setup
    @saved = %w[ASC_BUILD_NUMBER APP_STORE_CONNECT_BUILD_NUMBER].to_h { |k| [k, ENV.delete(k)] }
  end
  def teardown
    @saved.each { |k, v| v.nil? ? ENV.delete(k) : ENV[k] = v }
  end
  def test_greater_unused_number_passes
    a, c = automation([page([623, 619])]); a.send(:verify_build_number_available!); assert_equal 'synthetic-app', c.calls.first[1]['filter[app]']
  end
  def test_duplicate_rejected
    a, = automation([page([624])]); assert_match(/already exists/, assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }.message)
  end
  def test_unused_lower_number_rejected
    a, = automation([page([625])]); assert_match(/must exceed/, assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }.message)
  end
  def test_later_page_cannot_hide_higher_build
    link = 'https://api.appstoreconnect.apple.com/v1/builds?filter%5Bapp%5D=synthetic-app&cursor=next'
    a, c = automation([page([620], link), page([625])]); assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }; assert_equal 2, c.calls.length
  end
  def test_all_pages_complete_then_pass
    link = 'https://api.appstoreconnect.apple.com/v1/builds?filter%5Bapp%5D=synthetic-app&cursor=next'
    a, c = automation([page([620], link), page([623])]); a.send(:verify_build_number_available!); assert_equal 2, c.calls.length
  end
  def test_bad_pagination_hosts_and_app_filters_rejected
    ['https://evil.test/v1/builds?filter%5Bapp%5D=synthetic-app', 'https://api.appstoreconnect.apple.com/v1/builds?filter%5Bapp%5D=other', 'https://api.appstoreconnect.apple.com/v1/builds?filter%5Bapp%5D=synthetic-app&filter%5Bapp%5D=synthetic-app'].each do |url|
      a, c = automation([page([620], url)]); assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }; assert_equal 1, c.calls.length
    end
  end
  def test_repeated_page_rejected
    link = 'https://api.appstoreconnect.apple.com/v1/builds?filter%5Bapp%5D=synthetic-app&cursor=repeat'
    a, c = automation([page([620], link), page([621], link)]); assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }; assert_equal 2, c.calls.length
  end
  def test_unparseable_existing_number_rejected
    a, = automation([page(['1.2'])]); assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }
  end
  def test_invalid_proposed_numbers_rejected_before_request
    ['0', '-1', '1.2', 'abc'].each do |n|
      a, c = automation([], number: n); assert_raises(AppStoreConnectError) { a.send(:verify_build_number_available!) }; assert_empty c.calls
    end
  end
  def test_wrong_bundle_stops_before_signing
    a, = automation([], bundle: 'other'); signed = false; a.define_singleton_method(:verify_signing_identity!) { signed = true }; assert_raises(AppStoreConnectError) { a.preflight }; refute signed
  end
  def test_bad_build_stops_archive_before_any_child
    a, = automation([page([625])]); children = []; a.define_singleton_method(:run) { |*args| children << args }; assert_raises(AppStoreConnectError) { a.archive }; assert_empty children
  end
  def test_private_key_refusal_stops_before_build_lookup
    a, c = automation([]); a.define_singleton_method(:verify_signing_identity!) { raise AppStoreConnectError, 'synthetic locked key' }; assert_raises(AppStoreConnectError) { a.preflight }; assert_equal 1, c.calls.length
  end
  def test_archive_children_always_scrub_auth_and_review_credentials
    a, = automation([]); a.define_singleton_method(:preflight) { true }; children = []
    a.define_singleton_method(:run) { |command, unset_env: []| children << [command, unset_env] }
    FileUtils.stub(:mkdir_p, nil) { a.archive }
    assert_equal 3, children.length
    children.each do |command, removed|
      APP_STORE_CONNECT_AUTH_ENV_KEYS.each { |key| assert_includes removed, key }
      APP_REVIEW_ENV_KEYS.each { |key| assert_includes removed, key }
    end
  end
  def test_run_removes_sensitive_child_environment_without_mutating_parent
    a, = automation([]); captured = nil; key = 'ASC_KEY_ID'; previous = ENV[key]; ENV[key] = 'synthetic-private-marker'
    a.define_singleton_method(:system) { |environment, *command| captured = environment; true }
    a.send(:run, ['synthetic-no-execution'], unset_env: [key]); assert captured.key?(key); assert_nil captured[key]; assert_equal 'synthetic-private-marker', ENV[key]
  ensure
    previous.nil? ? ENV.delete(key) : ENV[key] = previous
  end
end
