Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
Function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}
Function AwaitAction($WinRtAction) {
    $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
    $netTask = $asTask.Invoke($null, @($WinRtAction))
    $netTask.Wait(-1) | Out-Null
}

[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null

$baseDir = (Get-Location).Path

function Render-Pdf([string]$pdfPath, [string]$outPngPath) {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($pdfPath)) ([Windows.Storage.StorageFile])
    $pdfDoc = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
    if ($pdfDoc.PageCount -gt 0) {
        $page = $pdfDoc.GetPage(0)
        $outFile = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($outPngPath)) ([Windows.Storage.StorageFile])
        $stream = Await ($outFile.OpenAsync([Windows.Storage.FileAccessMode]::ReadWrite)) ([Windows.Storage.Streams.IRandomAccessStream])
        
        $renderOptions = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $renderOptions.DestinationWidth = 2400
        
        AwaitAction ($page.RenderToStreamAsync($stream, $renderOptions))
        AwaitAction ($stream.FlushAsync())
        $stream.Dispose()
        $page.Dispose()
        Write-Host "Rendered PDF page 0 to $outPngPath"
    }
}

# Create empty files first for StorageFile
$p1 = Join-Path $baseDir 'preview_outputs\preview_pdf_daily_doc.png'
$p2 = Join-Path $baseDir 'preview_outputs\preview_pdf_050100.png'
New-Item -ItemType File -Path $p1 -Force | Out-Null
New-Item -ItemType File -Path $p2 -Force | Out-Null

Render-Pdf (Join-Path $baseDir 'preview_outputs\preview_dokumentasi_harian.pdf') $p1
Render-Pdf (Join-Path $baseDir 'preview_outputs\preview_0_50_100.pdf') $p2
