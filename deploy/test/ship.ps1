<#
.SYNOPSIS
  Ships a commit to the test environment of Qazaq CRM with one command.
.DESCRIPTION
  Builds the frontend here, sends it with the backend of the same commit over SSH and restarts the test stack.
  If the new version does not start, the server puts the old one back. Production is not touched.
.EXAMPLE
  .\deploy\test\ship.ps1                         # the commit checked out here
  .\deploy\test\ship.ps1 feat/schedule           # any branch, tag or commit, pushed or not
  .\deploy\test\ship.ps1 (git stash create)      # changes to tracked files that are not committed yet
  .\deploy\test\ship.ps1 -ResetDb                # with a fresh demo database
  .\deploy\test\ship.ps1 -Run status             # or: logs, rollback, tunnel
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][string]$Ref = 'HEAD',
    [switch]$ResetDb,
    [ValidateSet('status', 'logs', 'rollback', 'tunnel')][string]$Run
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
$work = Join-Path $repo '.local-data\ship'
$tar = Join-Path $env:SystemRoot 'System32\tar.exe'
$remote = '/opt/qazaq-crm-test'
$clock = [Diagnostics.Stopwatch]::StartNew()

function Write-Step([string]$Text) { Write-Host ('[{0,3:n0} s] {1}' -f $clock.Elapsed.TotalSeconds, $Text) }
function Assert-Exit([string]$What) { if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" } }
function Reset-Folder([string]$Path) {
    if (Test-Path $Path) { Remove-Item $Path -Recurse -Force }
    New-Item -ItemType Directory $Path | Out-Null
}

$confFile = Join-Path $PSScriptRoot 'ship.conf'
if (-not (Test-Path $confFile)) { throw 'Copy deploy\test\ship.conf.example to ship.conf and fill in the server.' }
$conf = Get-Content $confFile -Raw | ConvertFrom-StringData
$key = $conf.SSH_KEY -replace '^~', $env:USERPROFILE.Replace('\', '/')

if ($Run) {
    $options = @('-i', $key, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15')
    if ($Run -eq 'tunnel') { $options += '-t' }
    & ssh @options $conf.SERVER "sudo $remote/bin/stack.sh $Run"
    exit $LASTEXITCODE
}

# --- what to ship
if (-not $Ref) { $Ref = 'HEAD' } # "git stash create" prints nothing when there is nothing to add to the commit
$commit = git -C $repo rev-parse --verify --quiet "$Ref^{commit}"
if (-not $commit) { throw "No such branch, tag or commit: $Ref" }
$short = $commit.Substring(0, 10)
$label = $Ref
if ($Ref -eq 'HEAD') { $label = git -C $repo rev-parse --abbrev-ref HEAD }
if ((git -C $repo for-each-ref --format='%(upstream:track)' "refs/heads/$label") -match 'behind (\d+)') {
    Write-Warning "$label on this computer is $($Matches[1]) commits behind GitHub. To ship what is there: ship.ps1 origin/$label"
}
if ($commit.StartsWith($label)) { $label = 'commit' }
$label = $label -replace '[^A-Za-z0-9.-]', '-'
Write-Step "$label at ${short}: $(git -C $repo log -1 --format=%s $commit)"
if ($Ref -eq 'HEAD' -and (git -C $repo status --porcelain --untracked-files=no)) {
    Write-Warning 'Uncommitted changes are not included. To ship them too: ship.ps1 (git stash create)'
}

$paths = @('Dockerfile', '.dockerignore', 'backend', 'deploy/oracle/compose.yml', 'deploy/oracle/Caddyfile')
$tracked = git -C $repo ls-tree -r --name-only $commit
if ($tracked -notcontains 'deploy/oracle/compose.yml') { throw "$Ref has no deploy/oracle: it is older than the server deployment." }
# results for the assignments page: the JSON files only, the notebooks and their data stay here
foreach ($folder in 'Deep Learning/artifacts', 'Deep Learning/assignment2/artifacts') {
    if ($tracked -like "$folder/*.json") { $paths += "$folder/*.json" }
}

New-Item -ItemType Directory -Force $work | Out-Null
$pack = Join-Path $work 'pack'
Reset-Folder $pack
New-Item -ItemType Directory "$pack\bin" | Out-Null
git -C $repo -c core.autocrlf=false archive --format=tar -o "$pack\app.tar" $commit -- $paths
Assert-Exit 'git archive'
foreach ($name in 'stack.sh', 'compose.test.yml') {
    $text = [IO.File]::ReadAllText((Join-Path $PSScriptRoot $name)).Replace("`r`n", "`n")
    [IO.File]::WriteAllText("$pack\bin\$name", $text)
}

# --- frontend: built from the commit in a folder of its own, which keeps the installed packages between runs
$ui = Join-Path $work 'src\frontend'
New-Item -ItemType Directory -Force $ui | Out-Null
Get-ChildItem $ui -Force | Where-Object { $_.Name -ne 'node_modules' } | Remove-Item -Recurse -Force
git -C $repo -c core.autocrlf=false archive --format=tar -o "$work\ui.tar" $commit -- frontend
Assert-Exit 'git archive'
& $tar -xmf "$work\ui.tar" -C "$work\src"
Assert-Exit 'unpacking the frontend'

$lock = (Get-FileHash "$ui\package-lock.json").Hash
$stamp = Join-Path $work 'packages.sha256'
Push-Location $ui
try {
    if (-not (Test-Path node_modules) -or -not (Test-Path $stamp) -or (Get-Content $stamp) -ne $lock) {
        Write-Step 'installing frontend packages'
        npm.cmd ci --no-audit --no-fund --loglevel=error
        Assert-Exit 'npm ci'
        Set-Content $stamp $lock
    }
    Write-Step 'building the frontend'
    npm.cmd run build --silent -- --logLevel warn
    Assert-Exit 'the frontend build'
} finally { Pop-Location }
New-Item -ItemType Directory "$pack\ui" | Out-Null
Move-Item "$ui\dist" "$pack\ui\dist"

# --- send and restart: one SSH connection carries the archive and runs the release
& $tar -czf "$work\ship.tgz" -C $pack .
Assert-Exit 'packing'
Write-Step ('sending {0:n1} MB' -f ((Get-Item "$work\ship.tgz").Length / 1MB))
$incoming = "$remote/incoming/$short-$(Get-Random)"
$command = "sudo mkdir -p $incoming && sudo tar --no-same-owner -xzf - -C $incoming && " +
    "sudo bash $incoming/bin/stack.sh release --commit $short --branch $label --site $($conf.SITE)"
if ($ResetDb) { $command += ' --reset-db' }
$ssh = Start-Process ssh -NoNewWindow -Wait -PassThru -RedirectStandardInput "$work\ship.tgz" -ArgumentList (
    "-i `"$key`" -o BatchMode=yes -o ConnectTimeout=15 $($conf.SERVER) `"$command`"")
if ($ssh.ExitCode -in 255, -1) { throw 'No connection to the server. If the release had begun, the server finishes it: ship.ps1 -Run status' }
if ($ssh.ExitCode -ne 0) { throw 'The release did not go through; the reason is above.' }

# --- what a visitor sees
$answer = & "$env:SystemRoot\System32\curl.exe" -s -o NUL -m 10 -w '%{http_code} %{redirect_url}' "https://$($conf.SITE)/health"
switch -Regex ($answer) {
    'cloudflareaccess\.com' { Write-Step "ready: https://$($conf.SITE) (sign-in through Cloudflare)"; break }
    '^200' { Write-Warning "https://$($conf.SITE) is open to everyone: add a Cloudflare Access application for it."; break }
    default { Write-Step "running on the server; https://$($conf.SITE) does not answer yet ($($answer.Trim())). See deploy\test\README.md, step 3." }
}
exit 0 # the release went through; curl's exit code says only whether the address answers
