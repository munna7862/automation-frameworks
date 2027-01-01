# The pinned Android baseline requires the prerequisites in mobile-automation/README.md.
# Legacy flags and specs are quarantined; no staging contact is made.
if ($args.Count -ne 0) {
    Write-Error 'Legacy spec selection is quarantined. Run only the pinned Android baseline.'
    exit 1
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    npm run test:smoke
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
