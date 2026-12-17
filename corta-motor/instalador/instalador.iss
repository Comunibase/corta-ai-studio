; Instalador do Motor Corta AI Studio — Inno Setup 6, pt-BR.
; Compilar (o workflow faz isso):  ISCC.exe instalador\instalador.iss
; Pré-requisito: dist\CortaMotor\ gerado pelo PyInstaller.
; Instala na pasta do usuário, SEM pedir administrador.; Passo 63: icone novo (C colorida, fundo roxo, igual ao celular) no instalador, atalhos e janela. Passo 64: motor 0.2.2 reporta progresso do download (porcentagem, velocidade e ETA).

#define NomeApp "Motor Corta AI Studio"
; Passo 67b: instalador 0.2.3 igual aos anteriores (icone colorido, atalhos, janela sem CMD).
#define VersaoApp "0.2.3"
#define ExeApp "CortaMotor.exe"

[Setup]
AppId={{0CB922B9-32B1-4873-B7EB-B0BFFCE82440}
AppName={#NomeApp}
AppVersion={#VersaoApp}
AppPublisher=Corta AI Studio
DefaultDirName={localappdata}\Programs\CortaMotor
DefaultGroupName={#NomeApp}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist-instalador
OutputBaseFilename=CortaMotor-Instalador-{#VersaoApp}
SetupIconFile=corta-motor.ico
UninstallDisplayIcon={app}\{#ExeApp}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
; Antes de vender: assinar instalador e exe (ver README-INSTALADOR.md).
; SignTool=assinatura

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na área de trabalho"; GroupDescription: "Atalhos:"
Name: "startup"; Description: "Iniciar o motor junto com o Windows"; GroupDescription: "Inicialização:"; Flags: unchecked

[Files]
Source: "..\dist\CortaMotor\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\{#NomeApp}"; Filename: "{app}\{#ExeApp}"; IconFilename: "{app}\{#ExeApp}"
Name: "{autodesktop}\{#NomeApp}"; Filename: "{app}\{#ExeApp}"; Tasks: desktopicon; IconFilename: "{app}\{#ExeApp}"
Name: "{userstartup}\{#NomeApp}"; Filename: "{app}\{#ExeApp}"; Tasks: startup; IconFilename: "{app}\{#ExeApp}"

[Run]
Filename: "{app}\{#ExeApp}"; Description: "Abrir o Motor Corta AI Studio agora"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Dados do usuário (token, saídas) ficam em %LOCALAPPDATA%\CortaMotor
; e NÃO são apagados na desinstalação de propósito: reinstalar mantém
; o pareamento. Apagar manualmente se quiser zerar.
Type: filesandordirs; Name: "{app}"
