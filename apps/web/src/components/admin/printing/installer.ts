/**
 * Installation of the print service on a restaurant computer, prepared in the browser right after
 * the key is created (the key is shown once and never stored in clear on the server).
 */

/** Windows installer: asks for admin rights, checks Node.js, downloads and installs, deletes itself. */
export function windowsInstaller(origin: string, scriptPath: string, token: string): string {
  // ASCII only: cmd.exe reads batch files in the console code page.
  const lines = [
    "@echo off",
    "setlocal",
    "title DIMSUM Stampa - installazione",
    "net session >nul 2>&1",
    "if %errorlevel% neq 0 (",
    "  echo Servono i permessi di amministratore: conferma la richiesta di Windows.",
    `  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"`,
    "  exit /b",
    ")",
    "where node >nul 2>&1",
    "if %errorlevel% neq 0 (",
    "  echo.",
    "  echo Manca Node.js. Si apre la pagina per scaricarlo: installa la versione LTS,",
    "  echo poi apri di nuovo questo file.",
    '  start "" https://nodejs.org/it/download',
    "  pause",
    "  exit /b 1",
    ")",
    'set "DIR=%ProgramData%\\DIMSUM Stampa"',
    'if not exist "%DIR%" mkdir "%DIR%"',
    "echo Scarico DIMSUM Stampa...",
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri '${origin}${scriptPath}' -OutFile '%DIR%\\dimsum-stampa.mjs'"`,
    "if %errorlevel% neq 0 (",
    "  echo Download non riuscito: controlla la connessione a internet e riprova.",
    "  pause",
    "  exit /b 1",
    ")",
    `node "%DIR%\\dimsum-stampa.mjs" installa --server ${origin} --chiave ${token}`,
    "echo.",
    "echo Questo file contiene la chiave del computer: ora si cancella da solo.",
    "pause",
    '(goto) 2>nul & del "%~f0"',
  ];
  return lines.join("\r\n") + "\r\n";
}

export function windowsCommands(origin: string, scriptPath: string, token: string): string {
  return [
    `cd /d "%ProgramData%" && mkdir "DIMSUM Stampa" 2>nul & cd "DIMSUM Stampa"`,
    `curl -fsSL -o dimsum-stampa.mjs ${origin}${scriptPath}`,
    `node dimsum-stampa.mjs installa --server ${origin} --chiave ${token}`,
  ].join("\n");
}

export function linuxCommands(origin: string, scriptPath: string, token: string): string {
  return [
    `curl -fsSL -o dimsum-stampa.mjs ${origin}${scriptPath}`,
    `sudo node dimsum-stampa.mjs installa --server ${origin} --chiave ${token}`,
  ].join("\n");
}

export function downloadText(filename: string, text: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
