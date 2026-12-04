require 'json'
require 'digest'
source = File.expand_path('../ios_release_automation.rb', __dir__)
body = File.read(source)
raise 'CLI_BOUNDARY_MISSING' unless body.scan(/^def usage$/).length == 1
eval(body.split("\ndef usage\n", 2).first, TOPLEVEL_BINDING, source)

$requests = []
class OfflineAssetHttp
  attr_accessor :use_ssl, :read_timeout, :open_timeout
  def initialize(host, port)
    @host, @port = host, port
  end
  def put(path, body, headers)
    request = Net::HTTP::Put.new(path, headers)
    request.body = body
    self.request(request)
  end
  def post(path, body, headers)
    request = Net::HTTP::Post.new(path, headers)
    request.body = body
    self.request(request)
  end
  def request(request)
    $requests << {'host' => @host, 'port' => @port, 'ssl' => use_ssl,
      'authority' => request['Host'], 'method' => request.method, 'path' => request.path,
      'content_type' => request['Content-Type'], 'storage_header' => request['x-amz-meta-fixture'],
      'authorization' => request['Authorization'], 'body' => request.body}
    Net::HTTPOK.new('1.1', '200', 'OK')
  end
end
Net::HTTP.singleton_class.prepend(Module.new do
  def new(host, port, *)
    OfflineAssetHttp.new(host, port)
  end
end)
automation = IosReleaseAutomation.allocate
cases = []
base = {'method' => 'PUT', 'url' => 'https://owned-fixture.blobstore.apple.com/asset?signature=fixture-only',
  'offset' => 1, 'length' => 2, 'requestHeaders' => [
    {'name' => 'Content-Type', 'value' => 'image/png'},
    {'name' => 'x-amz-meta-fixture', 'value' => 'ordinary-storage-value'},
    {'name' => 'Authorization', 'value' => 'synthetic-storage-signature-not-ASC-auth'}]}
clone = -> { Marshal.load(Marshal.dump(base)) }
accept = lambda do |name, operation|
  before = $requests.length
  automation.send(:upload_asset_part, operation, 'DATA')
  raise name unless $requests.length == before + 1
  request = $requests.last
  uri = URI.parse(operation.fetch('url'))
  raise name unless request['host'] == uri.host && request['authority'] == uri.host && request['ssl'] && request['port'] == 443 && request['body'] == 'AT' && request['method'] == operation['method'] && request['path'] == uri.request_uri
  cases << name
end
deny = lambda do |name, operation|
  before = $requests.length
  rejected = false
  begin
    automation.send(:upload_asset_part, operation, 'DATA')
  rescue AppStoreConnectError
    rejected = true
  end
  raise name unless rejected && $requests.length == before
  cases << name
end
accept.call('ordinary PUT,signature query and byte slice preserved', clone.call)
raise 'ORDINARY_HEADERS_LOST' unless $requests.last['content_type'] == 'image/png' && $requests.last['storage_header'] == 'ordinary-storage-value' && $requests.last['authorization'] == 'synthetic-storage-signature-not-ASC-auth'
accept.call('ordinary POST preserved', clone.call.merge('method' => 'POST'))
accept.call('second existing Apple storage suffix preserved', clone.call.merge('url' => 'https://owned-fixture.object-storage.apple.com/asset'))
accept.call('no operation headers remains supported', clone.call.merge('requestHeaders' => []))
['owned-fixture.blobstore.apple.com', 'OWNED-FIXTURE.BLOBSTORE.APPLE.COM', 'owned-fixture.blobstore.apple.com:443'].each_with_index do |value, i|
  operation = clone.call
  operation['requestHeaders'] << {'name' => 'hOsT', 'value' => value}
  accept.call("matching Host normalized safely #{i}", operation)
end
['attacker.invalid', '127.0.0.1', '169.254.169.254', 'owned-fixture.blobstore.apple.com.attacker.invalid', 'owned-fixture.blobstore.apple.com:80', 'owned-fixture.blobstore.apple.com@attacker.invalid', "owned-fixture.blobstore.apple.com\r\nInjected: x"].each_with_index do |value, i|
  operation = clone.call
  operation['requestHeaders'] << {'name' => 'hOsT', 'value' => value}
  deny.call("foreign or malformed Host rejected before HTTP #{i}", operation)
end
['', ' Host', "X-Value\r\nHost", 'Bad:Name'].each_with_index do |name, i|
  operation = clone.call
  operation['requestHeaders'] << {'name' => name, 'value' => 'fixture'}
  deny.call("invalid HTTP field name rejected #{i}", operation)
end
[nil, 123, "value\r\nHost: attacker.invalid", "value\0suffix"].each_with_index do |value, i|
  operation = clone.call
  operation['requestHeaders'] << {'name' => 'x-amz-meta-fixture', 'value' => value}
  deny.call("invalid HTTP field value rejected #{i}", operation)
end
['http://owned-fixture.blobstore.apple.com/asset', 'https://attacker.invalid/asset', 'https://owned-fixture.blobstore.apple.com:444/asset', 'https://user@owned-fixture.blobstore.apple.com/asset', 'https://owned-fixture.blobstore.apple.com.attacker.invalid/asset'].each_with_index do |url, i|
  deny.call("original URL boundary preserved #{i}", clone.call.merge('url' => url))
end
operation = clone.call
operation['url'] = 'https://owned-fixture.blobstore.apple.com/a%2Fb%20c?x=one%2Ftwo&signature=keep%2Bexact'
accept.call('encoded path and signed query preserved exactly', operation)
operation = clone.call
operation['requestHeaders'] << {'name' => 'content-type', 'value' => 'image/jpeg'}
accept.call('case-insensitive duplicate header keeps last value', operation)
raise 'DUPLICATE_HEADER_REGRESSION' unless $requests.last['content_type'] == 'image/jpeg'
operation = clone.call
operation['requestHeaders'] << {'name' => 'x-amz-meta-fixture', 'value' => 'https://metadata.invalid/ordinary-text'}
accept.call('URL-shaped metadata stays header data only', operation)
raise 'HEADER_DATA_LOST' unless $requests.last['storage_header'] == 'https://metadata.invalid/ordinary-text'
deny.call('unsupported HTTP method still refused', clone.call.merge('method' => 'GET'))
puts JSON.generate({'pass' => true, 'cases' => cases, 'case_count' => cases.length,
  'source_sha256' => Digest::SHA256.file(source).hexdigest, 'Ruby' => RUBY_VERSION,
  'actual_network_requests' => 0, 'fake_transport_requests' => $requests.length,
  'credentials_loaded' => false, 'archive_upload_or_production_operation' => false})
