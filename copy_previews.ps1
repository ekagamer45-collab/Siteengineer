$artDir = 'C:\Users\LENOVO\.gemini\antigravity\brain\29c6a657-7a27-4aca-8dfb-f6092b23db8e'
Copy-Item 'preview_outputs\preview_dokumentasi_harian.xlsx' -Destination $artDir -Force
Copy-Item 'preview_outputs\preview_dokumentasi_harian.pdf' -Destination $artDir -Force
Copy-Item 'preview_outputs\preview_0_50_100.xlsx' -Destination $artDir -Force
Copy-Item 'preview_outputs\preview_0_50_100.pdf' -Destination $artDir -Force
Copy-Item 'preview_outputs\preview_xlsx_daily_doc.png' -Destination $artDir -Force
Copy-Item 'preview_outputs\preview_xlsx_050100.png' -Destination $artDir -Force
Write-Host "All files copied successfully to $artDir"
