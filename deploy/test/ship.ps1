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
    [switch]$AllowComposeChange,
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
# ServerAliveInterval: a quiet minute on the way must not end the connection
$login = @('-i', $key, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=15')

function Test-Address { # what somebody without a sign-in gets
    $url = "https://$($conf.SITE)"
    $answer = & "$env:SystemRoot\System32\curl.exe" -s -o NUL -m 10 -w '%{http_code} %{redirect_url}' "$url/health"
    if ($answer -match 'cloudflareaccess\.com') { return Write-Step "$url asks for the Cloudflare sign-in" }
    if ($answer -match '^200') {
        & ssh @login $conf.SERVER "sudo $remote/bin/stack.sh tunnel --off"
        if ($LASTEXITCODE -ne 0) {
            throw "$url opens WITHOUT A SIGN-IN and its tunnel is still on. Switch it off on the server: sudo $remote/bin/stack.sh tunnel --off"
        }
        throw "$url opened without a sign-in, so its tunnel is switched off. Add the Access application, then: ship.ps1 -Run tunnel"
    }
    Write-Step "running on the server; $url does not answer yet ($($answer.Trim())). See Setup in deploy\test\README.md"
}

if ($Run -eq 'tunnel') {
    # The token goes from the clipboard straight to the server: it never shows on the screen or in the command history.
    Write-Host 'Copy the token in Cloudflare: the tunnel > Overview > Tunnel token. Then click here and press Enter.' -ForegroundColor Cyan
    while ($true) {
        $null = Read-Host 'Enter'
        $token = [regex]::Match([string](Get-Clipboard -Raw), 'eyJ[A-Za-z0-9+/=_-]{60,}').Value
        if ($token) { break }
        Write-Warning 'No tunnel token in the clipboard. Click the Token field to reveal it, press Ctrl+A and Ctrl+C there, then Enter here.'
    }
    Write-Step 'token found, connecting'
    $token | & ssh @login -T $conf.SERVER "sudo $remote/bin/stack.sh tunnel"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Set-Clipboard ' ' # so that the token is not pasted somewhere by accident
    Test-Address
    exit 0
}
if ($Run) {
    & ssh @login -T $conf.SERVER "sudo $remote/bin/stack.sh $Run"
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
$head = git -C $repo rev-parse HEAD
if ($commit -eq $head -or (git -C $repo rev-parse --verify --quiet "$commit^1") -eq $head) { # HEAD, or a stash made from it
    $new = @(git -C $repo ls-files --others --exclude-standard -- backend frontend deploy/oracle)
    if ($new) { Write-Warning "New files are not included until you 'git add' them: $($new -join ', ')" }
}

$paths = @('Dockerfile', '.dockerignore', 'backend', 'deploy/oracle/compose.yml', 'deploy/oracle/Caddyfile')
$tracked = git -C $repo ls-tree -r --name-only $commit
if ($tracked -notcontains 'deploy/oracle/compose.yml') { throw "$Ref has no deploy/oracle: it is older than the server deployment." }
# this file decides what containers may do on the server production runs on, so a person looks at every change to it
git -C $repo diff --quiet "origin/main...$commit" -- deploy/oracle/compose.yml
if ($LASTEXITCODE -ne 0 -and -not $AllowComposeChange) {
    git -C $repo --no-pager diff "origin/main...$commit" -- deploy/oracle/compose.yml | Out-Host
    throw 'This version changes deploy/oracle/compose.yml (above). If you have read the change and trust it, add -AllowComposeChange'
}
# results for the assignments page: the JSON files only, the notebooks and their data stay here
foreach ($folder in 'Deep Learning/artifacts', 'Deep Learning/assignment2/artifacts') {
    if ($tracked -like "$folder/*.json") { $paths += "$folder/*.json" }
}

New-Item -ItemType Directory -Force $work | Out-Null
# two runs at once would build and send each other's files
try { $guard = [IO.File]::Open("$work\lock", 'OpenOrCreate', 'ReadWrite', 'None') } catch { throw 'Another ship.ps1 is running on this computer.' }
try {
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
            if (Test-Path $stamp) { Remove-Item $stamp } # an installation that breaks off must not pass for a complete one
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
        "-i `"$key`" -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 $($conf.SERVER) `"$command`"")
    if ($ssh.ExitCode -in 255, -1) { throw 'No connection to the server. If the release had begun, the server finishes it: ship.ps1 -Run status' }
    if ($ssh.ExitCode -ne 0) { throw 'The release did not go through; the reason is above.' }
} finally { $guard.Dispose() }

Test-Address
exit 0 # curl's exit code says only whether the address answers
