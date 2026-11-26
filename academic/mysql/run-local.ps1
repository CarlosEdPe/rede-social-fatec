param([string]$XamppRoot = 'C:/xampp')
$ErrorActionPreference = 'Stop'
$runtime = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '.runtime'))
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if (-not $runtime.StartsWith($projectRoot+[IO.Path]::DirectorySeparatorChar)) { throw 'Pasta fora do projeto' }
$mysqlBin = Join-Path $XamppRoot 'mysql/bin'
$phpBin = Join-Path $XamppRoot 'php/php.exe'
$probe = [Net.Sockets.TcpClient]::new()
try { $probe.Connect('127.0.0.1',3308); throw 'A porta 3308 já está ocupada. Nenhum servidor existente será utilizado.' }
catch [Net.Sockets.SocketException] {} finally { $probe.Dispose() }
if (-not (Test-Path -LiteralPath (Join-Path $runtime 'mysql'))) {
  & (Join-Path $mysqlBin 'mysql_install_db.exe') "--datadir=$runtime" '--port=3308' '--skip-networking'
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao inicializar banco didático' }
}
$instance = Start-Process -FilePath (Join-Path $mysqlBin 'mysqld.exe') -ArgumentList @('--no-defaults',"--basedir=`"$(Join-Path $XamppRoot 'mysql')`"","--datadir=`"$runtime`"",'--bind-address=127.0.0.1','--port=3308','--skip-name-resolve','--innodb-buffer-pool-size=32M') -PassThru -WindowStyle Hidden
try {
  $ready=$false
  for ($attempt=0;$attempt -lt 50;$attempt++) {
    if ($instance.HasExited) { throw 'Servidor didático encerrou antes de iniciar' }
    & (Join-Path $mysqlBin 'mysqladmin.exe') --host=127.0.0.1 --port=3308 --user=root ping --silent 2>$null
    if ($LASTEXITCODE -eq 0) { $ready=$true;break }
    Start-Sleep -Milliseconds 200
  }
  if (-not $ready) { throw 'Servidor não ficou pronto' }
  & $phpBin (Join-Path $PSScriptRoot 'verify.php')
  if ($LASTEXITCODE -ne 0) { throw 'Demonstração PDO falhou' }
} finally {
  # Shut down only the isolated instance launched above, never the default MySQL.
  if (-not $instance.HasExited) {
    & (Join-Path $mysqlBin 'mysqladmin.exe') --host=127.0.0.1 --port=3308 --user=root shutdown
    $instance.WaitForExit(10000) | Out-Null
  }
}
