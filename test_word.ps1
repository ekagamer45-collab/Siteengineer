$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
    $base = (Get-Location).Path
    $pdf1 = "$base\preview_outputs\preview_dokumentasi_harian.pdf"
    $doc = $word.Documents.Open($pdf1, $false, $true)
    Write-Host "Word Opened PDF successfully!"
    $doc.Close($false)
} catch {
    Write-Host "Error: $_"
} finally {
    $word.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
