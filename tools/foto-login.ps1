# =========================================================
# Barber Spes - siapkan foto slide halaman login
# Membaca semua foto (jpg/png) di "assets\foto barber", membuat versi kecil
# (maks 1600 px, JPEG) di "assets\foto-login", lalu menulis daftar.json.
# Jalankan lewat PERBARUI-FOTO-LOGIN.bat (double-click).
# =========================================================
param([int]$Max = 1600, [int]$Quality = 82)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$src  = Join-Path $root 'assets\foto barber'
$dst  = Join-Path $root 'assets\foto-login'
if (-not (Test-Path $src)) { New-Item -ItemType Directory -Force $src | Out-Null }
New-Item -ItemType Directory -Force $dst | Out-Null

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters 1
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)

function Get-Slug([string]$name) {
  $s = ($name.ToLower() -replace '[^a-z0-9]+', '-').Trim('-')
  if (-not $s) { $s = 'foto' }
  return $s
}

$files = Get-ChildItem -LiteralPath $src -File | Where-Object { $_.Extension -match '^\.(jpe?g|png)$' } | Sort-Object Name
$made = @()
foreach ($f in $files) {
  $out = Join-Path $dst ((Get-Slug $f.BaseName) + '.jpg')
  $made += [IO.Path]::GetFileName($out)
  if ((Test-Path $out) -and (Get-Item $out).LastWriteTime -ge $f.LastWriteTime) { Write-Host "  sudah ada : $($f.Name)"; continue }
  $img = [System.Drawing.Image]::FromFile($f.FullName)
  try {
    # putar sesuai orientasi kamera (EXIF)
    if ($img.PropertyIdList -contains 0x0112) {
      switch ([int]$img.GetPropertyItem(0x0112).Value[0]) {
        3 { $img.RotateFlip('Rotate180FlipNone') }
        6 { $img.RotateFlip('Rotate90FlipNone') }
        8 { $img.RotateFlip('Rotate270FlipNone') }
      }
    }
    $scale = [Math]::Min(1.0, $Max / [Math]::Max($img.Width, $img.Height))
    $w = [int][Math]::Round($img.Width * $scale); $h = [int][Math]::Round($img.Height * $scale)
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'; $g.PixelOffsetMode = 'HighQuality'
    $g.DrawImage($img, 0, 0, $w, $h)
    $g.Dispose()
    $bmp.Save($out, $codec, $ep)
    $bmp.Dispose()
    Write-Host ("  dibuat    : {0} -> {1} ({2}x{3}, {4} KB)" -f $f.Name, [IO.Path]::GetFileName($out), $w, $h, [int]((Get-Item $out).Length / 1KB))
  } finally { $img.Dispose() }
}

# hapus foto lama yang aslinya sudah dihapus dari "foto barber"
Get-ChildItem -LiteralPath $dst -File -Filter '*.jpg' | Where-Object { $made -notcontains $_.Name } | ForEach-Object {
  Remove-Item -LiteralPath $_.FullName; Write-Host "  dihapus   : $($_.Name)"
}

$json = '{ "photos": [' + (($made | ForEach-Object { '"' + $_ + '"' }) -join ', ') + '] }'
[IO.File]::WriteAllText((Join-Path $dst 'daftar.json'), $json, (New-Object System.Text.UTF8Encoding $false))
Write-Host ""
Write-Host "Selesai: $($made.Count) foto untuk slide halaman login."
