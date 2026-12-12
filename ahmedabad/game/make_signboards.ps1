# Renders bilingual (Gujarati + English) shop signboards as PNG textures with Windows' text shaping
# (TextRenderer uses Uniscribe, so Gujarati vowel signs and conjuncts are shaped correctly).
param([string]$OutDir = "E:\renders\ahmedabad\game\Unreal\Textures")
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
New-Item -ItemType Directory -Force $OutDir | Out-Null

$signs = @(
  @{ key = "ChaiNashta";   guj = "ચા નાસ્તો";         eng = "CHAI NASHTA";      bg = "#B5121B"; fg = "#FFF3C4" },
  @{ key = "Kariyana";     guj = "કરિયાણા સ્ટોર";     eng = "KARIYANA STORE";   bg = "#0B5D3B"; fg = "#FFFFFF" },
  @{ key = "Medical";      guj = "મેડિકલ સ્ટોર";      eng = "MEDICAL STORE";    bg = "#FFFFFF"; fg = "#0A6E31" },
  @{ key = "Kapad";        guj = "કાપડ ભંડાર";        eng = "KAPAD BHANDAR";    bg = "#5B1A6E"; fg = "#FFD54A" },
  @{ key = "Mithai";       guj = "મીઠાઈ";             eng = "MITHAI SWEETS";    bg = "#F2A900"; fg = "#5A1300" },
  @{ key = "Farsan";       guj = "ફરસાણ";             eng = "FARSAN";           bg = "#E25A00"; fg = "#FFFFFF" },
  @{ key = "MobileRepair"; guj = "મોબાઇલ રિપેરિંગ";   eng = "MOBILE REPAIRING"; bg = "#0D47A1"; fg = "#FFFFFF" },
  @{ key = "Hardware";     guj = "હાર્ડવેર";           eng = "HARDWARE";         bg = "#263238"; fg = "#FFC107" },
  @{ key = "PanParlour";   guj = "પાન પાર્લર";        eng = "PAN PARLOUR";      bg = "#1B5E20"; fg = "#FFEB3B" },
  @{ key = "Jewellers";    guj = "જ્વેલર્સ";           eng = "JEWELLERS";        bg = "#3E0F12"; fg = "#F5C542" }
)

foreach ($s in $signs) {
  $w = 1024; $h = 256
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $bg = [System.Drawing.ColorTranslator]::FromHtml($s.bg); $fg = [System.Drawing.ColorTranslator]::FromHtml($s.fg)
  $g.Clear($bg)
  $pen = New-Object System.Drawing.Pen $fg, 8
  $g.DrawRectangle($pen, 10, 10, $w - 20, $h - 20)
  $fGuj = New-Object System.Drawing.Font "Nirmala UI", 64, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fEng = New-Object System.Drawing.Font "Arial", 40, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $flags = [System.Windows.Forms.TextFormatFlags]::HorizontalCenter -bor [System.Windows.Forms.TextFormatFlags]::VerticalCenter -bor [System.Windows.Forms.TextFormatFlags]::NoPadding
  [System.Windows.Forms.TextRenderer]::DrawText($g, $s.guj, $fGuj, (New-Object System.Drawing.Rectangle 0, 18, $w, 140), $fg, $bg, $flags)
  [System.Windows.Forms.TextRenderer]::DrawText($g, $s.eng, $fEng, (New-Object System.Drawing.Rectangle 0, 160, $w, 70), $fg, $bg, $flags)
  $path = Join-Path $OutDir ("T_Signboard_" + $s.key + ".png")
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "saved $path"
}
