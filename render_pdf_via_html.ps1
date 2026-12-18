$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$base = (Get-Location).Path
$html = "$base\preview_outputs\render_pdf.html"

# Render Daily Doc PDF
$png1 = "$base\preview_outputs\preview_pdf_daily_doc.png"
$url1 = "file:///$($html.Replace('\', '/'))?file=preview_dokumentasi_harian.pdf"
& $edge --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=8000 --window-size=1684,1190 "--screenshot=$png1" $url1

# Render 050100 PDF
$png2 = "$base\preview_outputs\preview_pdf_050100.png"
$url2 = "file:///$($html.Replace('\', '/'))?file=preview_0_50_100.pdf"
& $edge --headless=new --disable-gpu --allow-file-access-from-files --virtual-time-budget=8000 --window-size=1684,1190 "--screenshot=$png2" $url2

Write-Host "PDF 1 PNG: $((Get-Item $png1).Length) bytes"
Write-Host "PDF 2 PNG: $((Get-Item $png2).Length) bytes"
