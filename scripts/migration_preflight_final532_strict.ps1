# Distinct owner-approved AuditLinkedSchema entry; original strict gates are unchanged.
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("AuditLinkedSchema")]
  [string]$Phase,
  [Parameter(Mandatory = $true)]
  [string]$AuditOutDir
)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
if ($PSBoundParameters.Count -ne 2) { throw "Exact AuditLinkedSchema arguments required." }
$node = "C:/grookai_vault_operator_artifacts/square_onboarding_20261112/candidate-v2/verification-runtime/node-v22.23.5-win-x64/node.exe"
$verifier = Join-Path $PSScriptRoot "schema/verify_consolidation_final_source_schema_525_to532_v1.mjs"
Write-Host "REMOTE READ ONLY: https://ycdxbpibncqcchqiihfz.supabase.co — no production writes or application authorized."
& $node $verifier $Phase "--out-dir=$AuditOutDir"
if ($LASTEXITCODE -ne 0) { throw "Final source 532 continuity strict audit failed closed. Preserve evidence; no retry or substitute gate." }
