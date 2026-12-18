$baseDir = (Get-Location).Path
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'

# 1. Render PDF to images using Edge headless
$pdf1 = Join-Path $baseDir 'preview_outputs\preview_dokumentasi_harian.pdf'
$pngPdf1 = Join-Path $baseDir 'preview_outputs\preview_pdf_daily_doc.png'
& $edge --headless --disable-gpu --screenshot=$pngPdf1 --window-size=1600,1130 ('file:///' + $pdf1.Replace('\', '/'))

$pdf2 = Join-Path $baseDir 'preview_outputs\preview_0_50_100.pdf'
$pngPdf2 = Join-Path $baseDir 'preview_outputs\preview_pdf_050100.png'
& $edge --headless --disable-gpu --screenshot=$pngPdf2 --window-size=1600,1130 ('file:///' + $pdf2.Replace('\', '/'))

Write-Host "PDF 1 screenshot: $(Test-Path $pngPdf1)"
Write-Host "PDF 2 screenshot: $(Test-Path $pngPdf2)"

# 2. Render Excel sheets to images using Excel COM
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$excel = New-Object -ComObject Excel.Application
$excel.DisplayAlerts = $false
try {
  $xlsx1 = Join-Path $baseDir 'preview_outputs\preview_dokumentasi_harian.xlsx'
  $wb1 = $excel.Workbooks.Open($xlsx1)
  $ws1 = $wb1.Sheets.Item(1)
  $range1 = $ws1.Range('A1:I34')
  $range1.CopyPicture(1, 2)
  Start-Sleep -Milliseconds 600
  $img1 = [System.Windows.Forms.Clipboard]::GetImage()
  if ($img1) {
    $pngXlsx1 = Join-Path $baseDir 'preview_outputs\preview_xlsx_daily_doc.png'
    $img1.Save($pngXlsx1, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "Excel 1 image: $(Test-Path $pngXlsx1)"
  } else {
    Write-Host "Clipboard empty for Excel 1"
  }

  $xlsx2 = Join-Path $baseDir 'preview_outputs\preview_0_50_100.xlsx'
  $wb2 = $excel.Workbooks.Open($xlsx2)
  $ws2 = $wb2.Sheets.Item(1)
  $range2 = $ws2.Range('A1:I33')
  $range2.CopyPicture(1, 2)
  Start-Sleep -Milliseconds 600
  $img2 = [System.Windows.Forms.Clipboard]::GetImage()
  if ($img2) {
    $pngXlsx2 = Join-Path $baseDir 'preview_outputs\preview_xlsx_050100.png'
    $img2.Save($pngXlsx2, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "Excel 2 image: $(Test-Path $pngXlsx2)"
  } else {
    Write-Host "Clipboard empty for Excel 2"
  }

  $wb1.Close($false)
  $wb2.Close($false)
} finally {
  $excel.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
}
