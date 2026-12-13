param(
    [string]$Workbook = 'C:\Users\hp\Downloads\nominatif sdgsgwgwgwegaadag.xlsx',
    [switch]$ExtractOnly
)

$ErrorActionPreference = 'Stop'
$php = 'C:\xampp\php\php.exe'
if (-not (Test-Path -LiteralPath $Workbook)) { throw 'Workbook nominatif PH tidak ditemukan.' }
if (-not (Test-Path -LiteralPath $php)) { throw 'PHP CLI XAMPP tidak ditemukan.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$csv = Join-Path $env:TEMP ('visitin-ph-nominative-' + [guid]::NewGuid().ToString('N') + '.csv')
$archive = [System.IO.Compression.ZipFile]::OpenRead($Workbook)
try {
    $shared = New-Object 'System.Collections.Generic.List[string]'
    $sharedEntry = $archive.GetEntry('xl/sharedStrings.xml')
    if ($sharedEntry) {
        $sharedXml = New-Object System.Xml.XmlDocument
        $stream = $sharedEntry.Open()
        try { $sharedXml.Load($stream) } finally { $stream.Dispose() }
        foreach ($item in $sharedXml.SelectNodes('//*[local-name()="si"]')) { $shared.Add($item.InnerText) }
    }

    $sheet = $archive.GetEntry('xl/worksheets/sheet1.xml')
    if (-not $sheet) { throw 'Sheet pertama workbook tidak ditemukan.' }
    $stream = $sheet.Open()
    $reader = [System.Xml.XmlReader]::Create($stream)
    $writer = New-Object System.IO.StreamWriter($csv, $false, (New-Object System.Text.UTF8Encoding($false)))
    $rowCount = 0
    $cells = $null
    $cellIndex = -1
    $cellType = ''
    try {
        while ($reader.Read()) {
            if ($reader.NodeType -eq [System.Xml.XmlNodeType]::Element -and $reader.LocalName -eq 'row') {
                $cells = New-Object 'string[]' 18
            } elseif ($reader.NodeType -eq [System.Xml.XmlNodeType]::Element -and $reader.LocalName -eq 'c') {
                $reference = [string]$reader.GetAttribute('r')
                $match = [regex]::Match($reference, '^([A-Z]+)')
                $cellIndex = -1
                if ($match.Success) {
                    $column = 0
                    foreach ($character in $match.Groups[1].Value.ToCharArray()) {
                        $column = $column * 26 + ([int][char]$character - [int][char]'A' + 1)
                    }
                    if ($column -ge 1 -and $column -le 18) { $cellIndex = $column - 1 }
                }
                $cellType = [string]$reader.GetAttribute('t')
            } elseif ($reader.NodeType -eq [System.Xml.XmlNodeType]::Element -and $reader.LocalName -in @('v', 't') -and $cellIndex -ge 0 -and $null -ne $cells) {
                $elementName = $reader.LocalName
                $value = $reader.ReadElementContentAsString()
                if ($cellType -eq 's' -and $elementName -eq 'v' -and $value -match '^\d+$') {
                    $value = $shared[[int]$value]
                }
                $cells[$cellIndex] = [string]$value
            } elseif ($reader.NodeType -eq [System.Xml.XmlNodeType]::EndElement -and $reader.LocalName -eq 'row' -and $null -ne $cells) {
                $escaped = foreach ($value in $cells) { '"' + ([string]$value).Replace('"', '""') + '"' }
                $writer.WriteLine(($escaped -join ','))
                $rowCount++
                $cells = $null
                $cellIndex = -1
                $cellType = ''
            }
        }
    } finally { $reader.Dispose(); $stream.Dispose(); $writer.Dispose() }
    if ($rowCount -lt 2) { throw 'Workbook tidak memiliki baris data yang cukup.' }
    Write-Output ('Workbook siap diimpor (' + ($rowCount - 1) + ' baris).')
    if ($ExtractOnly) {
        Write-Output ('CSV=' + $csv)
        return
    }
} finally {
    $archive.Dispose()
}

try {
    & $php (Join-Path $PSScriptRoot 'import_collection_ph_nominative.php') $csv $Workbook
    if ($LASTEXITCODE -ne 0) { throw 'Import PH ke database lokal gagal.' }
} finally {
    Remove-Item -LiteralPath $csv -Force -ErrorAction SilentlyContinue
}
