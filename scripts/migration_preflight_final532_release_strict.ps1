# Separately owner-approved exact532 PrePush-only read-only entry. Existing hooks/gates unchanged.
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidateSet("PrePush")][string]$Phase,
  [Parameter(Mandatory = $true)][string]$AuditOutDir,
  [Parameter(Mandatory = $true)][string]$ExpectedLocalOnlyIds
)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
if ($PSBoundParameters.Count -ne 3) { throw "Exact PrePush output and seven expected IDs required." }
$node = "C:/grookai_vault_operator_artifacts/square_onboarding_20261112/candidate-v2/verification-runtime/node-v22.23.5-win-x64/node.exe"
$verifier = Join-Path $PSScriptRoot "schema/verify_consolidation_final_source_532_release_v1.mjs"
Write-Host "REMOTE READ ONLY PrePush: canonical ycdxbpibncqcchqiihfz; no application, publication or deployment authorized."
& $node $verifier $Phase "--out-dir=$AuditOutDir" "--expected-ids=$ExpectedLocalOnlyIds"
if ($LASTEXITCODE -ne 0) { throw "Exact532 PrePush failed closed. Preserve evidence; no retry or substitute gate." }
