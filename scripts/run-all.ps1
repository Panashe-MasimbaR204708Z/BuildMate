# Runs every automated check against a running server and prints a one-line summary for each.
# Usage: ./scripts/run-all.ps1 -Base http://localhost:4321
# Resets the local database before each suite, and again at the end.
param([string]$Base = 'http://localhost:4321')

function Invoke-Suite([string]$Label, [string]$Script) {
  npm run db:reset 2>&1 | Out-Null
  $out = (& node $Script $Base 2>&1 | Out-String)
  $pass = ([regex]::Matches($out, '(?m)^PASS')).Count
  $fail = ([regex]::Matches($out, '(?m)^FAIL')).Count
  $exit = $LASTEXITCODE
  Write-Output ('{0,-22} pass={1} fail={2}' -f $Label, $pass, $fail)
  # A script that stops early with an error has no FAIL lines, so check its exit code too.
  if ($exit -ne 0 -and $fail -eq 0) { Write-Output ('  STOPPED EARLY (exit {0}): {1}' -f $exit, (($out -split "`n" | Where-Object { $_.Trim() } | Select-Object -Last 3) -join ' | ')) }
  foreach ($line in ($out -split "`n" | Where-Object { $_ -match '^FAIL' })) { Write-Output "  $line" }
}

Write-Output ('unit tests             ' + ((npm test 2>&1 | Out-String) -split "`n" | Where-Object { $_ -match 'pass |fail ' } | ForEach-Object { $_.Trim() }) -join ' ')
Invoke-Suite 'storefront (phase 1)' 'scripts/e2e.mjs'
Invoke-Suite 'admin+checkout (ph 2)' 'scripts/e2e-admin.mjs'
Invoke-Suite 'sales+invoice (ph 3)' 'scripts/e2e-sales.mjs'
# Assistant, drafts and emails in basic mode. Needs a server started without AI_MOCK in .dev.vars.
Invoke-Suite 'assistant+email (ph 4)' 'scripts/e2e-ai.mjs'
# Admin accounts. LOCAL ONLY: wipes every admin account first, and needs OWNER_SETUP_CODE and AUTH_SECRET in .dev.vars.
Invoke-Suite 'admin accounts' 'scripts/e2e-auth.mjs'

npm run db:reset 2>&1 | Out-Null
$a = (node scripts/a11y.mjs $Base 2>&1 | Out-String)
$clean = ([regex]::Matches($a, ': 0 violation')).Count
$dirty = ([regex]::Matches($a, ': [1-9]\d* violation')).Count
Write-Output ('{0,-22} clean pages={1} pages with violations={2}' -f 'accessibility (axe)', $clean, $dirty)
if ($dirty) { Write-Output $a }
npm run db:reset 2>&1 | Out-Null
