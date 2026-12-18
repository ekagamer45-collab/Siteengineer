$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$base = (Get-Location).Path
$pdf1 = "$base\preview_outputs\preview_dokumentasi_harian.pdf"
$png1 = "$base\preview_outputs\preview_pdf_daily_doc.png"
$pdf2 = "$base\preview_outputs\preview_0_50_100.pdf"
$png2 = "$base\preview_outputs\preview_pdf_050100.png"

# Edge flag --virtual-time-budget allows internal PDF plugin to render before screenshot
& $edge --headless=new --disable-gpu --virtual-time-budget=6000 --window-size=1600,1130 "--screenshot=$png1" "file:///$($pdf1.Replace('\', '/'))"
Start-Sleep -Seconds 1
& $edge --headless=new --disable-gpu --virtual-time-budget=6000 --window-size=1600,1130 "--screenshot=$png2" "file:///$($pdf2.Replace('\', '/'))"
Start-Sleep -Seconds 1

Write-Host "PDF 1 PNG Size: $((Get-Item $png1).Length) bytes"
Write-Host "PDF 2 PNG Size: $((Get-Item $png2).Length) bytes"
