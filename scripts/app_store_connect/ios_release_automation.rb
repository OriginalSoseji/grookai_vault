#!/usr/bin/env ruby
# frozen_string_literal: true

require "base64"
require "digest"
require "fileutils"
require "json"
require "net/http"
require "open3"
require "openssl"
require "optparse"
require "rexml/document"
require "tmpdir"
require "time"
require "uri"

API_BASE = "https://api.appstoreconnect.apple.com"
DEFAULT_CONFIG = "docs/release/app_store_connect_ios_1_0.json"
DEFAULT_ENV = ".env.appstoreconnect.local"
RELEASE_BUILD_ENV_KEYS = %w[
  ASC_BUILD_NUMBER
  ASC_ARCHIVE_PATH
  ASC_EXPORT_PATH
  APP_STORE_CONNECT_BUILD_NUMBER
  APP_STORE_CONNECT_ARCHIVE_PATH
  APP_STORE_CONNECT_EXPORT_PATH
].freeze
APP_STORE_CONNECT_AUTH_ENV_KEYS = %w[
  ASC_KEY_ID
  ASC_ISSUER_ID
  ASC_KEY_PATH
  APP_STORE_CONNECT_API_KEY_ID
  APP_STORE_CONNECT_API_ISSUER_ID
  APP_STORE_CONNECT_API_KEY_PATH
].freeze
APP_REVIEW_ENV_KEYS = %w[
  ASC_REVIEW_CONTACT_PHONE
  ASC_DEMO_USERNAME
  ASC_DEMO_PASSWORD
  APP_REVIEW_CONTACT_PHONE
  APP_REVIEW_DEMO_USERNAME
  APP_REVIEW_DEMO_PASSWORD
].freeze
RELEASE_BUILD_SENSITIVE_ENV_KEYS = (
  APP_STORE_CONNECT_AUTH_ENV_KEYS + APP_REVIEW_ENV_KEYS
).freeze

class AppStoreConnectError < StandardError; end

def load_env_file(path, only: nil)
  return unless File.exist?(path)

  File.readlines(path, chomp: true).each do |line|
    stripped = line.strip
    next if stripped.empty? || stripped.start_with?("#") || !stripped.include?("=")

    key, value = stripped.split("=", 2)
    key = key.strip
    next if only && !only.include?(key)
    next if key.empty? || ENV.key?(key)

    value = value.strip
    if (value.start_with?('"') && value.end_with?('"')) || (value.start_with?("'") && value.end_with?("'"))
      value = value[1...-1]
    end
    ENV[key] = value
  end
end

def blank?(value)
  value.nil? || value.to_s.strip.empty?
end

def base64url(value)
  Base64.urlsafe_encode64(value).delete("=")
end

def first_env(*names)
  names.each do |name|
    value = ENV[name]
    return value unless blank?(value)
  end
  nil
end

def int_to_fixed_bytes(value, length)
  hex = value.to_i.to_s(16)
  hex = "0#{hex}" if hex.length.odd?
  [hex].pack("H*").rjust(length, "\0")
end

def jwt_signature(private_key, signing_input)
  digest = OpenSSL::Digest::SHA256.digest(signing_input)
  der = private_key.dsa_sign_asn1(digest)
  sequence = OpenSSL::ASN1.decode(der)
  r = int_to_fixed_bytes(sequence.value[0].value, 32)
  s = int_to_fixed_bytes(sequence.value[1].value, 32)
  r + s
end

def build_jwt(key_id:, issuer_id:, key_path:)
  private_key = OpenSSL::PKey.read(File.read(key_path))
  now = Time.now.to_i
  header = { "alg" => "ES256", "kid" => key_id, "typ" => "JWT" }
  payload = {
    "iss" => issuer_id,
    "iat" => now,
    "exp" => now + (20 * 60),
    "aud" => "appstoreconnect-v1"
  }
  signing_input = "#{base64url(JSON.generate(header))}.#{base64url(JSON.generate(payload))}"
  "#{signing_input}.#{base64url(jwt_signature(private_key, signing_input))}"
end

class AppStoreConnectClient
  def initialize
    @key_id = first_env("ASC_KEY_ID", "APP_STORE_CONNECT_API_KEY_ID")
    @issuer_id = first_env("ASC_ISSUER_ID", "APP_STORE_CONNECT_API_ISSUER_ID")
    key_path = first_env("ASC_KEY_PATH", "APP_STORE_CONNECT_API_KEY_PATH")
    key_path ||= "~/.appstoreconnect/private_keys/AuthKey_#{@key_id}.p8" unless blank?(@key_id)
    @key_path = File.expand_path(key_path.to_s) unless blank?(key_path)

    missing = []
    missing << "ASC_KEY_ID" if blank?(@key_id)
    missing << "ASC_ISSUER_ID" if blank?(@issuer_id)
    missing << "ASC_KEY_PATH or ~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8" if blank?(@key_path) || !File.exist?(@key_path)
    raise AppStoreConnectError, "Missing App Store Connect API auth: #{missing.join(", ")}" unless missing.empty?

    @jwt = build_jwt(key_id: @key_id, issuer_id: @issuer_id, key_path: @key_path)
  end

  def get(path, query = {})
    request(Net::HTTP::Get, path, query)
  end

  def post(path, body)
    request(Net::HTTP::Post, path, {}, body)
  end

  def patch(path, body)
    request(Net::HTTP::Patch, path, {}, body)
  end

  def delete(path)
    request(Net::HTTP::Delete, path)
  end

  private

  def request(klass, path, query = {}, body = nil)
    uri = URI("#{API_BASE}#{path}")
    uri.query = URI.encode_www_form(query) unless query.empty?
    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = true
    http.read_timeout = 60
    http.open_timeout = 30

    req = klass.new(uri)
    req["Authorization"] = "Bearer #{@jwt}"
    req["Content-Type"] = "application/json"
    req["Accept"] = "application/json"
    req.body = JSON.generate(body) unless body.nil?

    response = http.request(req)
    parsed = blank?(response.body) ? {} : JSON.parse(response.body)
    return parsed if response.is_a?(Net::HTTPSuccess)

    message = parsed["errors"] ? JSON.generate(parsed["errors"]) : response.body
    raise AppStoreConnectError, "#{klass::METHOD} #{uri.path} failed: HTTP #{response.code} #{message}"
  end
end

class IosReleaseAutomation
  APPLE_UPLOAD_HOST_SUFFIXES = [".blobstore.apple.com", ".object-storage.apple.com"].freeze

  def initialize(config, client = nil)
    @config = config
    @client = client
  end

  def preflight(check_build_number: true)
    require_client!
    verify_app_store_connect_access!
    verify_signing_identity!
    verify_build_number_available! if check_build_number
    puts "iOS TestFlight preflight passed for #{version_string}+#{build_number}."
  end

  def archive
    preflight

    puts "Generating ignored iOS secret xcconfig files..."
    run(
      ["ruby", "scripts/write_ios_xcode_secrets.rb"],
      unset_env: RELEASE_BUILD_SENSITIVE_ENV_KEYS
    )

    puts "Building Flutter release app..."
    run(
      [
        "flutter", "build", "ios", "--release", "--no-pub",
        "--build-name=#{build_marketing_version}",
        "--build-number=#{build_number}"
      ],
      unset_env: RELEASE_BUILD_SENSITIVE_ENV_KEYS
    )

    FileUtils.mkdir_p(File.dirname(archive_path))
    puts "Archiving #{version_string}+#{build_number} to #{archive_path}..."
    run(
      [
        "xcodebuild",
        "-workspace", "ios/Runner.xcworkspace",
        "-scheme", "Runner",
        "-configuration", "Release",
        "-destination", "generic/platform=iOS",
        "-archivePath", archive_path,
        "-allowProvisioningUpdates",
        "archive"
      ],
      unset_env: RELEASE_BUILD_SENSITIVE_ENV_KEYS
    )
  end

  def upload_archive
    raise AppStoreConnectError, "Archive does not exist: #{archive_path}" unless File.exist?(archive_path)

    preflight(check_build_number: false)

    FileUtils.rm_rf(export_path)
    FileUtils.mkdir_p(export_path)
    puts "Uploading archive to App Store Connect..."
    command = [
      "xcodebuild",
      "-exportArchive",
      "-archivePath", archive_path,
      "-exportPath", export_path,
      "-exportOptionsPlist", export_options_plist,
      "-allowProvisioningUpdates"
    ]
    command.concat(xcodebuild_authentication_args)
    run(command, unset_env: APP_REVIEW_ENV_KEYS)
  end

  def apply_metadata(wait_build: false, wait_seconds: 1800, skip_review: false, skip_attach_build: false, skip_beta: false)
    require_client!
    version = app_store_version

    update_app_store_version(version)
    update_version_localization(version)
    update_app_info_localization
    update_age_rating_declaration
    ensure_price_schedule
    update_review_detail(version) unless skip_review
    update_beta_app_localization unless skip_beta

    unless skip_attach_build
      build = find_build(wait: wait_build, wait_seconds: wait_seconds)
      if build
        attach_build(version, build)
        update_beta_build_localization(build) unless skip_beta
      else
        puts "No processed build #{version_string}+#{build_number} was available to attach yet."
      end
    end

    puts "App Store Connect metadata automation completed."
  end

  def upload_screenshots(replace: true)
    require_client!
    version = app_store_version
    localization = find_or_create_version_localization(version)
    sets = @config.fetch("screenshot_sets", [])
    raise AppStoreConnectError, "No screenshot_sets configured." if sets.empty?

    sets.each do |set_config|
      display_type = set_config.fetch("display_type")
      paths = set_config.fetch("paths")
      raise AppStoreConnectError, "No screenshot paths configured for #{display_type}" if paths.empty?

      screenshot_set = find_or_create_screenshot_set(localization, display_type)
      delete_existing_screenshots(screenshot_set) if replace
      paths.each do |path|
        upload_screenshot_file(screenshot_set, path)
      end
    end

    puts "Screenshot upload automation completed."
  end

  def status
    require_client!
    version = app_store_version
    attrs = version.fetch("attributes", {})
    puts "App Store version: #{attrs["versionString"]} (#{attrs["appStoreState"] || attrs["appVersionState"]})"

    build = latest_matching_build
    if build
      build_attrs = build.fetch("attributes", {})
      puts "Matching build: #{build_attrs["version"]} processingState=#{build_attrs["processingState"]}"
      groups = @client.get(
        "/v1/apps/#{app_id}/betaGroups",
        "fields[betaGroups]" => "name,isInternalGroup",
        "limit" => "200"
      ).fetch("data", []).select do |group|
        group_builds = @client.get(
          "/v1/betaGroups/#{group.fetch("id")}/builds",
          "limit" => "200"
        ).fetch("data", [])
        group_builds.any? { |group_build| group_build.fetch("id") == build.fetch("id") }
      end
      if groups.empty?
        puts "TestFlight groups: none"
        if build_attrs["processingState"] == "VALID"
          raise AppStoreConnectError,
                "Build #{build_attrs["version"]} is VALID but is not assigned to a TestFlight group."
        end
      else
        puts "TestFlight groups:"
        groups.each do |group|
          attributes = group.fetch("attributes", {})
          kind = attributes["isInternalGroup"] ? "internal" : "external"
          puts "  #{attributes["name"]} (#{kind})"
        end
      end
      unless build_attrs["processingState"] == "VALID"
        raise AppStoreConnectError,
              "Build #{build_attrs["version"]} is still processing; wait for processingState=VALID before treating the beta as ready."
      end
    else
      puts "Matching build: not found"
      raise AppStoreConnectError,
            "Build #{version_string}+#{build_number} is not visible in App Store Connect yet; upload or processing is incomplete."
    end

    info = find_app_info(required: false)
    if info
      info_attrs = info.fetch("attributes", {})
      puts "Age rating: #{info_attrs["appStoreAgeRating"] || "not set"}"
    end

    price = current_base_price
    if price
      puts "Base price: #{price.fetch(:territory)} #{price.fetch(:customer_price)}"
    else
      puts "Base price: not set"
    end
  end

  def update_age_rating_declaration
    attributes = compact_hash(@config.fetch("age_rating_declaration", {}))
    return if attributes.empty?

    app_info = find_app_info
    puts "Updating age rating declaration..."
    @client.patch(
      "/v1/ageRatingDeclarations/#{app_info.fetch("id")}",
      json_api("ageRatingDeclarations", app_info.fetch("id"), attributes)
    )
  end

  def ensure_price_schedule
    config = @config.fetch("price_schedule", {})
    return if config.empty?

    territory = config.fetch("baseTerritory", "USA")
    customer_price = config.fetch("customerPrice", "0.0").to_s

    if price_configured?(territory, customer_price)
      puts "App price already configured: #{territory} #{customer_price}"
      return
    end

    price_point = find_app_price_point(territory, customer_price)
    local_price_id = "${grookai-price-#{territory.downcase}}"

    puts "Configuring app price: #{territory} #{customer_price}..."
    @client.post(
      "/v1/appPriceSchedules",
      {
        "data" => {
          "type" => "appPriceSchedules",
          "attributes" => {},
          "relationships" => {
            "app" => {
              "data" => { "type" => "apps", "id" => app_id }
            },
            "baseTerritory" => {
              "data" => { "type" => "territories", "id" => territory }
            },
            "manualPrices" => {
              "data" => [{ "type" => "appPrices", "id" => local_price_id }]
            }
          }
        },
        "included" => [
          {
            "type" => "appPrices",
            "id" => local_price_id,
            "attributes" => {
              "startDate" => nil,
              "endDate" => nil
            },
            "relationships" => {
              "appPricePoint" => {
                "data" => {
                  "type" => "appPricePoints",
                  "id" => price_point.fetch("id")
                }
              }
            }
          }
        ]
      }
    )
  end

  private

  def verify_app_store_connect_access!
    app = @client.get(
      "/v1/apps/#{app_id}",
      "fields[apps]" => "bundleId,name"
    ).fetch("data")
    actual_bundle_id = app.dig("attributes", "bundleId")
    expected_bundle_id = @config.fetch("bundle_id")
    unless actual_bundle_id == expected_bundle_id
      raise AppStoreConnectError,
            "App Store Connect app bundle ID mismatch: expected #{expected_bundle_id}, received #{actual_bundle_id || "missing"}."
    end

    puts "App Store Connect access verified for #{expected_bundle_id}."
  end

  def verify_signing_identity!
    team_id = export_team_id
    output, status = Open3.capture2e("security", "find-identity", "-v", "-p", "codesigning")
    identity_line = output.lines.find do |line|
      line.match?(/(?:Apple|iPhone) Distribution:[^\n]*\(#{Regexp.escape(team_id)}\)/)
    end
    identity_hash = identity_line&.match(/^\s*\d+\)\s+([A-F0-9]{40})\s+"/i)&.captures&.first
    unless status.success? && identity_hash
      detail = output.lines.grep(/valid identities found|keychain|CSSMERR|errSec/i).last&.strip
      detail = "no valid Apple Distribution identity for team #{team_id}" if blank?(detail)
      raise AppStoreConnectError,
            "Signing preflight failed: #{detail}. Unlock the Mac login keychain in the logged-in GUI session, then rerun preflight."
    end

    Dir.mktmpdir("grookai-codesign-preflight-") do |directory|
      probe_path = File.join(directory, "SigningProbe")
      FileUtils.cp("/usr/bin/true", probe_path)
      signed_output, signed_status = Open3.capture2e(
        "codesign", "--force", "--sign", identity_hash, "--timestamp=none", probe_path
      )
      unless signed_status.success?
        detail = signed_output.lines.last&.strip || "codesign could not use the signing identity"
        raise AppStoreConnectError,
              "Signing preflight failed: #{detail}. Unlock the Mac login keychain in the logged-in GUI session, then rerun preflight."
      end

      verify_output, verify_status = Open3.capture2e("codesign", "--verify", "--strict", probe_path)
      unless verify_status.success?
        detail = verify_output.lines.last&.strip || "temporary signature verification failed"
        raise AppStoreConnectError, "Signing preflight failed: #{detail}."
      end
    end

    puts "Apple Distribution signing identity and private key are usable."
  rescue Errno::ENOENT
    raise AppStoreConnectError, "Signing preflight requires macOS security/codesign; run this command from the Mac release checkout."
  end

  def export_team_id
    unless File.file?(export_options_plist)
      raise AppStoreConnectError, "Export options not found: #{export_options_plist}"
    end

    document = REXML::Document.new(File.read(export_options_plist))
    elements = document.elements["plist/dict"]&.elements
    team_id = nil
    if elements
      elements.each do |element|
        next unless element.name == "key" && element.text == "teamID"

        team_id = element.next_element&.text
        break
      end
    end
    raise AppStoreConnectError, "Export options must define teamID." if blank?(team_id)

    team_id
  rescue REXML::ParseException => error
    raise AppStoreConnectError, "Could not parse #{export_options_plist}: #{error.message}"
  end

  def verify_build_number_available!
    unless build_number.match?(/\A[0-9]+\z/)
      raise AppStoreConnectError, "ASC_BUILD_NUMBER must be a positive integer for this app's monotonic build sequence."
    end
    proposed = Integer(build_number, 10)
    raise AppStoreConnectError, "ASC_BUILD_NUMBER must be positive." unless proposed.positive?

    path = "/v1/builds"
    query = { "filter[app]" => app_id, "fields[builds]" => "version,processingState", "limit" => "200" }
    highest = 0
    seen = {}
    20.times do
      request_key = [path, query.sort].inspect
      raise AppStoreConnectError, "Repeated App Store Connect build page; monotonicity is unproven." if seen[request_key]
      seen[request_key] = true
      response = @client.get(path, query)
      response.fetch("data").each do |build|
        value = build.dig("attributes", "version").to_s
        unless value.match?(/\A[0-9]+\z/)
          raise AppStoreConnectError, "Existing App Store Connect build number is not comparable with the app's integer sequence."
        end
        current = Integer(value, 10)
        if current == proposed
          raise AppStoreConnectError, "Build number #{build_number} already exists in App Store Connect. Choose a new monotonically increasing ASC_BUILD_NUMBER before archiving."
        end
        highest = [highest, current].max
      end
      next_link = response.dig("links", "next")
      if blank?(next_link)
        unless proposed > highest
          raise AppStoreConnectError, "Build number #{build_number} must exceed the current highest App Store Connect build #{highest}."
        end
        return
      end
      uri = URI.parse(next_link.to_s)
      unless uri.is_a?(URI::HTTPS) && uri.host == "api.appstoreconnect.apple.com" && uri.port == 443 &&
             uri.userinfo.nil? && uri.fragment.nil? && uri.path == "/v1/builds"
        raise AppStoreConnectError, "Untrusted App Store Connect build pagination URL."
      end
      pairs = URI.decode_www_form(uri.query.to_s)
      unless pairs.map(&:first).uniq.length == pairs.length && pairs.to_h["filter[app]"] == app_id &&
             (pairs.map(&:first) - ["filter[app]", "fields[builds]", "limit", "cursor"]).empty?
        raise AppStoreConnectError, "Build pagination changed or duplicated the configured app filter."
      end
      path = uri.path
      query = pairs.to_h
    end
    raise AppStoreConnectError, "Build pagination exceeded the bounded preflight; monotonicity is unproven."
  rescue URI::InvalidURIError, ArgumentError => error
    raise AppStoreConnectError, "Invalid build-number preflight input: #{error.message}"
  end

  def app_id
    @config.fetch("app_id")
  end

  def platform
    @config.fetch("platform", "IOS")
  end

  def locale
    @config.fetch("locale", "en-US")
  end

  def version_string
    @config.fetch("version_string")
  end

  def build_number
    first_env("ASC_BUILD_NUMBER", "APP_STORE_CONNECT_BUILD_NUMBER") || @config.fetch("build_number").to_s
  end

  def build_marketing_version
    @config.fetch("build_marketing_version", version_string)
  end

  def archive_path
    first_env("ASC_ARCHIVE_PATH", "APP_STORE_CONNECT_ARCHIVE_PATH") ||
      derived_build_path("archive", ".xcarchive") ||
      @config.fetch("archive_path")
  end

  def export_path
    first_env("ASC_EXPORT_PATH", "APP_STORE_CONNECT_EXPORT_PATH") ||
      derived_build_path("export") ||
      @config.fetch("export_path")
  end

  def export_options_plist
    @config.fetch("export_options_plist", "ios/ExportOptionsAppStore.plist")
  end

  def xcodebuild_authentication_args
    key_id = first_env("ASC_KEY_ID", "APP_STORE_CONNECT_API_KEY_ID")
    issuer_id = first_env("ASC_ISSUER_ID", "APP_STORE_CONNECT_API_ISSUER_ID")
    key_path = first_env("ASC_KEY_PATH", "APP_STORE_CONNECT_API_KEY_PATH")
    return [] if [key_id, issuer_id, key_path].all? { |value| blank?(value) }

    key_path ||= "~/.appstoreconnect/private_keys/AuthKey_#{key_id}.p8" unless blank?(key_id)
    expanded_key_path = File.expand_path(key_path.to_s)
    missing = []
    missing << "ASC_KEY_ID" if blank?(key_id)
    missing << "ASC_ISSUER_ID" if blank?(issuer_id)
    missing << "ASC_KEY_PATH or default private key" unless File.exist?(expanded_key_path)
    unless missing.empty?
      raise AppStoreConnectError,
            "Missing Xcode App Store Connect authentication: #{missing.join(", ")}"
    end

    [
      "-authenticationKeyPath", expanded_key_path,
      "-authenticationKeyID", key_id,
      "-authenticationKeyIssuerID", issuer_id
    ]
  end

  def derived_build_path(kind, suffix = "")
    return nil unless first_env("ASC_BUILD_NUMBER", "APP_STORE_CONNECT_BUILD_NUMBER")

    File.join(
      "build", "ios", kind,
      "GrookaiVault-#{build_marketing_version}-#{build_number}#{suffix}"
    )
  end

  def require_client!
    @client ||= AppStoreConnectClient.new
  end

  def find_app_info(required: true)
    response = @client.get(
      "/v1/apps/#{app_id}/appInfos",
      "fields[appInfos]" => "appStoreAgeRating,state,ageRatingDeclaration,appInfoLocalizations",
      "limit" => "10"
    )
    app_info = response.fetch("data", []).first
    raise AppStoreConnectError, "No appInfo record found for app #{app_id}" if required && !app_info

    app_info
  end

  def run(command, unset_env: [])
    printable = redact_command(command)
    puts "$ #{printable.join(" ")}"
    environment = unset_env.each_with_object({}) { |key, values| values[key] = nil }
    ok = system(environment, *command)
    raise AppStoreConnectError, "Command failed: #{printable.join(" ")}" unless ok
  end

  def redact_command(command)
    sensitive_options = [
      "-authenticationKeyPath",
      "-authenticationKeyID",
      "-authenticationKeyIssuerID"
    ]
    redact_next = false
    command.map do |argument|
      if redact_next
        redact_next = false
        "[REDACTED]"
      elsif sensitive_options.include?(argument)
        redact_next = true
        argument
      else
        argument
      end
    end
  end

  def app_store_version
    response = @client.get(
      "/v1/apps/#{app_id}/appStoreVersions",
      "filter[platform]" => platform,
      "filter[versionString]" => version_string,
      "fields[appStoreVersions]" => "versionString,appStoreState,appVersionState,copyright,releaseType",
      "limit" => "10"
    )
    version = response.fetch("data", []).find do |row|
      row.dig("attributes", "versionString") == version_string
    end
    raise AppStoreConnectError, "Could not find #{platform} App Store version #{version_string} for app #{app_id}" unless version

    version
  end

  def update_app_store_version(version)
    attributes = compact_hash(@config.fetch("app_store_version", {}))
    return if attributes.empty?

    puts "Updating App Store version settings..."
    @client.patch(
      "/v1/appStoreVersions/#{version.fetch("id")}",
      json_api("appStoreVersions", version.fetch("id"), attributes)
    )
  end

  def update_version_localization(version)
    attributes = compact_hash(@config.fetch("version_localization", {}))
    return if attributes.empty?

    localization = find_or_create_version_localization(version)
    puts "Updating App Store version localization #{locale}..."
    @client.patch(
      "/v1/appStoreVersionLocalizations/#{localization.fetch("id")}",
      json_api("appStoreVersionLocalizations", localization.fetch("id"), attributes)
    )
  end

  def find_or_create_version_localization(version)
    response = @client.get(
      "/v1/appStoreVersions/#{version.fetch("id")}/appStoreVersionLocalizations",
      "fields[appStoreVersionLocalizations]" => "locale,description,keywords,marketingUrl,promotionalText,supportUrl,whatsNew",
      "limit" => "200"
    )
    found = response.fetch("data", []).find { |row| row.dig("attributes", "locale") == locale }
    return found if found

    puts "Creating App Store version localization #{locale}..."
    @client.post(
      "/v1/appStoreVersionLocalizations",
      {
        "data" => {
          "type" => "appStoreVersionLocalizations",
          "attributes" => { "locale" => locale },
          "relationships" => {
            "appStoreVersion" => {
              "data" => { "type" => "appStoreVersions", "id" => version.fetch("id") }
            }
          }
        }
      }
    ).fetch("data")
  end

  def update_app_info_localization
    attributes = compact_hash(@config.fetch("app_info_localization", {}))
    return if attributes.empty?

    app_info = find_app_info(required: false)
    unless app_info
      puts "No appInfo record found; skipping app info localization."
      return
    end

    localization_response = @client.get(
      "/v1/appInfos/#{app_info.fetch("id")}/appInfoLocalizations",
      "fields[appInfoLocalizations]" => "locale,name,privacyPolicyUrl,privacyChoicesUrl,subtitle",
      "limit" => "200"
    )
    localization = localization_response.fetch("data", []).find { |row| row.dig("attributes", "locale") == locale }
    unless localization
      puts "No app info localization #{locale} found; skipping subtitle/privacy policy update."
      return
    end

    puts "Updating app info localization #{locale}..."
    @client.patch(
      "/v1/appInfoLocalizations/#{localization.fetch("id")}",
      json_api("appInfoLocalizations", localization.fetch("id"), attributes)
    )
  end

  def update_review_detail(version)
    attributes = review_detail_attributes
    response = @client.get("/v1/appStoreVersions/#{version.fetch("id")}/appStoreReviewDetail")
    detail = response["data"]

    if detail
      puts "Updating App Review details..."
      @client.patch(
        "/v1/appStoreReviewDetails/#{detail.fetch("id")}",
        json_api("appStoreReviewDetails", detail.fetch("id"), attributes)
      )
    else
      puts "Creating App Review details..."
      @client.post(
        "/v1/appStoreReviewDetails",
        {
          "data" => {
            "type" => "appStoreReviewDetails",
            "attributes" => attributes,
            "relationships" => {
              "appStoreVersion" => {
                "data" => { "type" => "appStoreVersions", "id" => version.fetch("id") }
              }
            }
          }
        }
      )
    end
  end

  def review_detail_attributes
    attributes = @config.fetch("review_detail", {}).dup
    attributes["contactPhone"] = first_env("ASC_REVIEW_CONTACT_PHONE", "APP_REVIEW_CONTACT_PHONE") unless blank?(first_env("ASC_REVIEW_CONTACT_PHONE", "APP_REVIEW_CONTACT_PHONE"))
    attributes["demoAccountName"] = first_env("ASC_DEMO_USERNAME", "APP_REVIEW_DEMO_USERNAME") unless blank?(first_env("ASC_DEMO_USERNAME", "APP_REVIEW_DEMO_USERNAME"))
    attributes["demoAccountPassword"] = first_env("ASC_DEMO_PASSWORD", "APP_REVIEW_DEMO_PASSWORD") unless blank?(first_env("ASC_DEMO_PASSWORD", "APP_REVIEW_DEMO_PASSWORD"))
    attributes = compact_hash(attributes)

    required = %w[contactFirstName contactLastName contactEmail contactPhone]
    if attributes["demoAccountRequired"] == true
      required += %w[demoAccountName demoAccountPassword]
    end
    missing = required.select { |key| blank?(attributes[key]) }
    unless missing.empty?
      raise AppStoreConnectError, "Missing App Review values: #{missing.join(", ")}. Set ASC_REVIEW_CONTACT_PHONE, ASC_DEMO_USERNAME, and ASC_DEMO_PASSWORD as needed."
    end

    attributes
  end

  def update_beta_app_localization
    attributes = compact_hash(@config.fetch("beta_app_localization", {}))
    return if attributes.empty?

    response = @client.get(
      "/v1/apps/#{app_id}/betaAppLocalizations",
      "fields[betaAppLocalizations]" => "locale,description,feedbackEmail,marketingUrl,privacyPolicyUrl",
      "limit" => "200"
    )
    localization = response.fetch("data", []).find { |row| row.dig("attributes", "locale") == locale }

    if localization
      puts "Updating TestFlight beta app localization #{locale}..."
      @client.patch(
        "/v1/betaAppLocalizations/#{localization.fetch("id")}",
        json_api("betaAppLocalizations", localization.fetch("id"), attributes)
      )
    else
      puts "Creating TestFlight beta app localization #{locale}..."
      @client.post(
        "/v1/betaAppLocalizations",
        {
          "data" => {
            "type" => "betaAppLocalizations",
            "attributes" => attributes.merge("locale" => locale),
            "relationships" => {
              "app" => {
                "data" => { "type" => "apps", "id" => app_id }
              }
            }
          }
        }
      )
    end
  end

  def find_build(wait:, wait_seconds:)
    deadline = Time.now + wait_seconds.to_i
    loop do
      build = latest_matching_build
      state = build ? build.dig("attributes", "processingState") : "not found"
      return build if build && state == "VALID"
      return nil unless wait

      if Time.now >= deadline
        puts "Timed out waiting for build #{version_string}+#{build_number}; latest state was #{state}."
        return nil
      end

      puts "Waiting for build #{version_string}+#{build_number} to finish processing; current state: #{state}."
      sleep 30
    end
  end

  def latest_matching_build
    response = @client.get(
      "/v1/builds",
      "filter[app]" => app_id,
      "filter[version]" => build_number,
      "include" => "preReleaseVersion",
      "fields[builds]" => "version,processingState,uploadedDate,expired,preReleaseVersion",
      "fields[preReleaseVersions]" => "version,platform",
      "limit" => "200",
      "sort" => "-uploadedDate"
    )

    pre_release_versions = {}
    response.fetch("included", []).each do |row|
      next unless row["type"] == "preReleaseVersions"

      pre_release_versions[row.fetch("id")] = row
    end

    response.fetch("data", []).find do |build|
      relation = build.dig("relationships", "preReleaseVersion", "data")
      pre_release = relation && pre_release_versions[relation["id"]]
      pre_release && [version_string, build_marketing_version].include?(pre_release.dig("attributes", "version"))
    end
  end

  def attach_build(version, build)
    puts "Attaching build #{version_string}+#{build_number} to App Store version #{version_string}..."
    @client.patch(
      "/v1/appStoreVersions/#{version.fetch("id")}/relationships/build",
      {
        "data" => {
          "type" => "builds",
          "id" => build.fetch("id")
        }
      }
    )
  end

  def update_beta_build_localization(build)
    attributes = compact_hash(@config.fetch("beta_build_localization", {}))
    return if attributes.empty?

    response = @client.get(
      "/v1/builds/#{build.fetch("id")}/betaBuildLocalizations",
      "fields[betaBuildLocalizations]" => "locale,whatsNew",
      "limit" => "200"
    )
    localization = response.fetch("data", []).find { |row| row.dig("attributes", "locale") == locale }

    if localization
      puts "Updating TestFlight build localization #{locale}..."
      @client.patch(
        "/v1/betaBuildLocalizations/#{localization.fetch("id")}",
        json_api("betaBuildLocalizations", localization.fetch("id"), attributes)
      )
    else
      puts "Creating TestFlight build localization #{locale}..."
      @client.post(
        "/v1/betaBuildLocalizations",
        {
          "data" => {
            "type" => "betaBuildLocalizations",
            "attributes" => attributes.merge("locale" => locale),
            "relationships" => {
              "build" => {
                "data" => { "type" => "builds", "id" => build.fetch("id") }
              }
            }
          }
        }
      )
    end
  end

  def manual_price_response
    @client.get(
      "/v1/appPriceSchedules/#{app_id}/manualPrices",
      "include" => "appPricePoint,territory",
      "fields[appPrices]" => "manual,startDate,endDate,appPricePoint,territory",
      "fields[appPricePoints]" => "customerPrice,proceeds,territory",
      "fields[territories]" => "currency",
      "limit" => "200"
    )
  rescue AppStoreConnectError => e
    raise unless e.message.include?("HTTP 404")

    { "data" => [], "included" => [] }
  end

  def current_base_price
    response = manual_price_response
    included = response.fetch("included", [])
    price_points = included.select { |row| row["type"] == "appPricePoints" }.to_h { |row| [row.fetch("id"), row] }

    current = response.fetch("data", []).find do |price|
      attrs = price.fetch("attributes", {})
      attrs["manual"] == true && attrs["startDate"].nil? && attrs["endDate"].nil?
    end
    return nil unless current

    price_point_id = current.dig("relationships", "appPricePoint", "data", "id")
    territory = current.dig("relationships", "territory", "data", "id")
    price_point = price_points[price_point_id]
    return nil unless price_point

    {
      territory: territory,
      customer_price: price_point.dig("attributes", "customerPrice")
    }
  end

  def price_configured?(territory, customer_price)
    price = current_base_price
    return false unless price

    price.fetch(:territory) == territory && numeric_equal?(price.fetch(:customer_price), customer_price)
  end

  def find_app_price_point(territory, customer_price)
    response = @client.get(
      "/v1/apps/#{app_id}/appPricePoints",
      "filter[territory]" => territory,
      "fields[appPricePoints]" => "customerPrice,proceeds,territory",
      "limit" => "200"
    )
    price_point = response.fetch("data", []).find do |row|
      numeric_equal?(row.dig("attributes", "customerPrice"), customer_price)
    end
    raise AppStoreConnectError, "No #{territory} app price point found for customerPrice=#{customer_price}" unless price_point

    price_point
  end

  def numeric_equal?(left, right)
    left.to_s.to_f == right.to_s.to_f
  end

  def find_or_create_screenshot_set(localization, display_type)
    response = @client.get(
      "/v1/appStoreVersionLocalizations/#{localization.fetch("id")}/appScreenshotSets",
      "filter[screenshotDisplayType]" => display_type,
      "fields[appScreenshotSets]" => "screenshotDisplayType,appScreenshots",
      "limit" => "10"
    )
    found = response.fetch("data", []).find { |row| row.dig("attributes", "screenshotDisplayType") == display_type }
    return found if found

    puts "Creating screenshot set #{display_type}..."
    @client.post(
      "/v1/appScreenshotSets",
      {
        "data" => {
          "type" => "appScreenshotSets",
          "attributes" => {
            "screenshotDisplayType" => display_type
          },
          "relationships" => {
            "appStoreVersionLocalization" => {
              "data" => {
                "type" => "appStoreVersionLocalizations",
                "id" => localization.fetch("id")
              }
            }
          }
        }
      }
    ).fetch("data")
  end

  def delete_existing_screenshots(screenshot_set)
    response = @client.get(
      "/v1/appScreenshotSets/#{screenshot_set.fetch("id")}/appScreenshots",
      "fields[appScreenshots]" => "fileName,assetDeliveryState",
      "limit" => "50"
    )
    screenshots = response.fetch("data", [])
    return if screenshots.empty?

    puts "Deleting #{screenshots.length} existing screenshot(s) from #{screenshot_set.dig("attributes", "screenshotDisplayType")}..."
    screenshots.each do |screenshot|
      @client.delete("/v1/appScreenshots/#{screenshot.fetch("id")}")
    end
  end

  def upload_screenshot_file(screenshot_set, path)
    raise AppStoreConnectError, "Screenshot does not exist: #{path}" unless File.exist?(path)

    file_name = File.basename(path)
    file_size = File.size(path)
    checksum = Digest::MD5.file(path).hexdigest
    display_type = screenshot_set.dig("attributes", "screenshotDisplayType")

    puts "Reserving screenshot #{file_name} for #{display_type}..."
    reservation = @client.post(
      "/v1/appScreenshots",
      {
        "data" => {
          "type" => "appScreenshots",
          "attributes" => {
            "fileName" => file_name,
            "fileSize" => file_size
          },
          "relationships" => {
            "appScreenshotSet" => {
              "data" => {
                "type" => "appScreenshotSets",
                "id" => screenshot_set.fetch("id")
              }
            }
          }
        }
      }
    ).fetch("data")

    upload_operations = reservation.dig("attributes", "uploadOperations") || []
    raise AppStoreConnectError, "Apple returned no upload operations for #{file_name}" if upload_operations.empty?

    bytes = File.binread(path)
    upload_operations.each_with_index do |operation, index|
      upload_asset_part(operation, bytes)
      puts "Uploaded part #{index + 1}/#{upload_operations.length} for #{file_name}."
    end

    puts "Committing screenshot #{file_name}..."
    @client.patch(
      "/v1/appScreenshots/#{reservation.fetch("id")}",
      json_api(
        "appScreenshots",
        reservation.fetch("id"),
        {
          "sourceFileChecksum" => checksum,
          "uploaded" => true
        }
      )
    )
  end

  def upload_asset_part(operation, bytes)
    method_name = operation.fetch("method")
    uri = validated_asset_upload_uri(operation.fetch("url"))
    offset = operation.fetch("offset").to_i
    length = operation.fetch("length").to_i
    body = bytes.byteslice(offset, length)

    unless ["PUT", "POST"].include?(method_name)
      raise AppStoreConnectError, "Unsupported asset upload method: #{method_name}"
    end

    headers = {}
    (operation["requestHeaders"] || []).each do |header|
      name = header.fetch("name")
      value = header.fetch("value")
      unless name.is_a?(String) && name.match?(/\A[!#$%&'*+\-.^_`|~0-9A-Za-z]+\z/) &&
             value.is_a?(String) && !value.match?(/[\r\n\0]/)
        raise AppStoreConnectError, "Apple returned an invalid asset upload header"
      end
      if name.casecmp?("Host")
        unless [uri.host.downcase, "#{uri.host.downcase}:443"].include?(value.downcase)
          raise AppStoreConnectError, "Apple returned an asset upload Host inconsistent with its trusted URL"
        end
        next
      end
      headers[name.downcase] = value
    end
    # Transport authority comes from the validated URL, never response headers.
    headers["host"] = uri.host

    http = Net::HTTP.new(uri.host, uri.port)
    http.use_ssl = uri.scheme == "https"
    http.read_timeout = 120
    # Keep the request target separate from body/header data. Both standard
    # Net::HTTP entry points retain CodeQL's URL and transport modeling.
    response = if method_name == "PUT"
                 http.put(uri.request_uri, body, headers)
               else
                 http.post(uri.request_uri, body, headers)
               end
    return if response.is_a?(Net::HTTPSuccess)

    raise AppStoreConnectError, "Asset upload failed: HTTP #{response.code} #{response.body}"
  end

  def validated_asset_upload_uri(value)
    uri = URI.parse(value.to_s)
    host = uri.host.to_s.downcase
    trusted_host = APPLE_UPLOAD_HOST_SUFFIXES.any? do |suffix|
      host.end_with?(suffix) && host.length > suffix.length
    end
    unless uri.is_a?(URI::HTTPS) && uri.scheme == "https" && uri.userinfo.nil? && uri.port == 443 && trusted_host
      raise AppStoreConnectError, "Apple returned an untrusted asset upload URL"
    end

    uri
  rescue URI::InvalidURIError
    raise AppStoreConnectError, "Apple returned an invalid asset upload URL"
  end

  def json_api(type, id, attributes)
    {
      "data" => {
        "type" => type,
        "id" => id,
        "attributes" => attributes
      }
    }
  end

  def compact_hash(hash)
    hash.each_with_object({}) do |(key, value), memo|
      memo[key] = value unless value.nil?
    end
  end
end

def usage
  <<~TEXT
    Usage:
      ruby scripts/app_store_connect/ios_release_automation.rb preflight [options]
      ruby scripts/app_store_connect/ios_release_automation.rb archive [options]
      ruby scripts/app_store_connect/ios_release_automation.rb upload [options]
      ruby scripts/app_store_connect/ios_release_automation.rb apply [options]
      ruby scripts/app_store_connect/ios_release_automation.rb screenshots [options]
      ruby scripts/app_store_connect/ios_release_automation.rb release [options]
      ruby scripts/app_store_connect/ios_release_automation.rb status [options]

    Commands:
      preflight Run fail-closed App Store Connect, build-number, and signing checks before a release build.
      archive   Generate iOS config, build Flutter release, and create an .xcarchive.
      upload    Upload the configured archive to App Store Connect via xcodebuild.
      apply     Update App Store metadata/review/TestFlight info and attach the build.
      screenshots Upload configured App Store screenshots through Apple's asset API.
      release   Run archive, upload, then apply.
      status    Print the App Store version and matching build processing state.

    Required for API commands:
      ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_PATH
      If ASC_KEY_PATH is omitted, the script looks for:
      ~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8
      Values in .env.appstoreconnect.local are loaded automatically.

    Required unless --skip-review:
      ASC_REVIEW_CONTACT_PHONE
      ASC_DEMO_USERNAME
      ASC_DEMO_PASSWORD
  TEXT
end

options = {
  config: DEFAULT_CONFIG,
  wait_build: false,
  wait_seconds: 1800,
  skip_review: false,
  skip_attach_build: false,
  skip_beta: false
}

command = ARGV.first && !ARGV.first.start_with?("-") ? ARGV.shift : "status"

parser = OptionParser.new do |opts|
  opts.banner = usage
  opts.on("--config PATH", "Release metadata JSON path") { |value| options[:config] = value }
  opts.on("--wait-build", "Wait for App Store Connect build processing before attaching") { options[:wait_build] = true }
  opts.on("--wait-seconds SECONDS", Integer, "Build processing wait timeout") { |value| options[:wait_seconds] = value }
  opts.on("--skip-review", "Do not update App Review contact/demo details") { options[:skip_review] = true }
  opts.on("--skip-attach-build", "Do not attach the processed build") { options[:skip_attach_build] = true }
  opts.on("--skip-beta", "Do not update TestFlight beta localization fields") { options[:skip_beta] = true }
  opts.on("--keep-existing-screenshots", "Upload screenshots without deleting existing configured display sets") { options[:replace_screenshots] = false }
  opts.on("-h", "--help", "Show this help") do
    puts opts
    exit 0
  end
end

begin
  parser.parse!(ARGV)
  config = JSON.parse(File.read(options.fetch(:config)))
  automation = IosReleaseAutomation.new(config)

  case command
  when "preflight"
    load_env_file(DEFAULT_ENV, only: RELEASE_BUILD_ENV_KEYS)
    load_env_file(DEFAULT_ENV, only: APP_STORE_CONNECT_AUTH_ENV_KEYS)
    automation.preflight
  when "archive"
    load_env_file(DEFAULT_ENV, only: RELEASE_BUILD_ENV_KEYS)
    load_env_file(DEFAULT_ENV, only: APP_STORE_CONNECT_AUTH_ENV_KEYS)
    automation.archive
  when "upload"
    load_env_file(DEFAULT_ENV)
    automation.upload_archive
  when "apply"
    load_env_file(DEFAULT_ENV)
    automation.apply_metadata(
      wait_build: options.fetch(:wait_build),
      wait_seconds: options.fetch(:wait_seconds),
      skip_review: options.fetch(:skip_review),
      skip_attach_build: options.fetch(:skip_attach_build),
      skip_beta: options.fetch(:skip_beta)
    )
  when "screenshots"
    load_env_file(DEFAULT_ENV)
    automation.upload_screenshots(replace: options.fetch(:replace_screenshots, true))
  when "release"
    load_env_file(DEFAULT_ENV, only: RELEASE_BUILD_ENV_KEYS)
    load_env_file(DEFAULT_ENV, only: APP_STORE_CONNECT_AUTH_ENV_KEYS)
    automation.preflight
    automation.archive
    load_env_file(DEFAULT_ENV)
    automation.upload_archive
    automation.apply_metadata(
      wait_build: true,
      wait_seconds: options.fetch(:wait_seconds),
      skip_review: options.fetch(:skip_review),
      skip_attach_build: options.fetch(:skip_attach_build),
      skip_beta: options.fetch(:skip_beta)
    )
  when "status"
    load_env_file(DEFAULT_ENV)
    automation.status
  else
    warn usage
    raise AppStoreConnectError, "Unknown command: #{command}"
  end
rescue AppStoreConnectError => e
  warn "ERROR: #{e.message}"
  exit 1
end
